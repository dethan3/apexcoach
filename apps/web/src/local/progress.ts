import type {
  CalendarDaySlot,
  DailyLogRecord,
  ExerciseProgressSummary,
  ReviewReportRecord,
  TrainingPlanRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from '@apexcoach/shared';
import { assessFatigue, calculateSessionVolume, estimateOneRepMax } from './calculators';

const WEEKDAY_LABELS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shortDayLabel(dayLabel: string): string {
  if (/推/.test(dayLabel)) return '推日';
  if (/拉/.test(dayLabel)) return '拉日';
  if (/下肢|腿/.test(dayLabel)) return '腿日';
  if (/上肢/.test(dayLabel)) return '上肢';
  return dayLabel.split('：')[0] ?? dayLabel.slice(0, 4);
}

function inferTrainingWeekdays(plan: TrainingPlanRecord): number[] {
  const raw = plan.payload.training_weekdays;
  if (Array.isArray(raw) && raw.length > 0) {
    return Array.from(new Set(raw))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
      .sort((a, b) => a - b);
  }
  const rec = plan.payload.assessment_summary?.recommended_days_per_week ?? plan.payload.days.length;
  if (rec <= 2) return [1, 4];
  if (rec === 3) return [1, 3, 5];
  if (rec === 4) return [1, 2, 4, 5];
  if (rec === 5) return [1, 2, 3, 5, 6];
  return [1, 2, 3, 4, 5, 6];
}

export function buildLocalTodayPreview(
  activePlan: TrainingPlanRecord | null,
  recentLogs: DailyLogRecord[],
  recentSessions: WorkoutSessionRecord[],
  preferredDayIndex?: number,
) {
  const fatigue = assessFatigue(recentLogs);
  const now = new Date();
  const todayDate = toLocalIsoDate(now);
  const todayIsoWeekday = now.getDay() === 0 ? 7 : now.getDay();

  if (!activePlan || activePlan.payload.days.length === 0) {
    return {
      fatigue,
      has_active_plan: false,
      plan_id: null,
      plan_title: null,
      today_date: todayDate,
      today_weekday_label: WEEKDAY_LABELS[todayIsoWeekday]!,
      is_today_rest_day: false,
      today_completed: false,
      weekly_calendar: [] as CalendarDaySlot[],
      available_days: [] as Array<{ day_index: number; day_label: string; focus: string }>,
      next_day: null,
      exercise_targets: {} as Record<
        string,
        { last_best_set: string | null; last_est_1rm_kg: number | null; today_suggestion: string }
      >,
    };
  }

  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (todayIsoWeekday - 1));
  const trainingWeekdays = new Set(inferTrainingWeekdays(activePlan));
  const completedDates = new Set(recentSessions.map((s) => s.session_date));
  const days = activePlan.payload.days;

  let slotCounter = 0;
  let isTodayRestDay = false;
  let todayAssignedDayIndex: number | null = null;
  const weekly_calendar: CalendarDaySlot[] = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const isoDate = toLocalIsoDate(d);
    const weekday = i + 1;
    const isToday = isoDate === todayDate;
    const isTrain = trainingWeekdays.has(weekday);
    const completed = completedDates.has(isoDate);

    if (isTrain) {
      const assigned = days[slotCounter % days.length]!;
      slotCounter++;
      if (isToday) {
        isTodayRestDay = false;
        todayAssignedDayIndex = assigned.day_index;
      }
      weekly_calendar.push({
        date: isoDate,
        weekday,
        weekday_label: WEEKDAY_LABELS[weekday]!,
        is_today: isToday,
        is_rest_day: false,
        completed,
        day_index: assigned.day_index,
        day_label: assigned.day_label,
        short_label: shortDayLabel(assigned.day_label),
      });
    } else {
      if (isToday) isTodayRestDay = true;
      weekly_calendar.push({
        date: isoDate,
        weekday,
        weekday_label: WEEKDAY_LABELS[weekday]!,
        is_today: isToday,
        is_rest_day: true,
        completed,
        day_index: null,
        day_label: null,
        short_label: '休息',
      });
    }
  }

  const available_days = days.map((d) => ({
    day_index: d.day_index,
    day_label: d.day_label,
    focus: d.focus,
  }));

  const lastPlanned = recentSessions.find((s) => s.day_index != null);
  let nextDayIndex = days[0]!.day_index;
  if (preferredDayIndex != null && days.some((d) => d.day_index === preferredDayIndex)) {
    nextDayIndex = preferredDayIndex;
  } else if (todayAssignedDayIndex != null) {
    nextDayIndex = todayAssignedDayIndex;
  } else if (lastPlanned?.day_index != null) {
    const idx = days.findIndex((d) => d.day_index === lastPlanned.day_index);
    nextDayIndex = idx >= 0 ? days[(idx + 1) % days.length]!.day_index : days[0]!.day_index;
  }
  const nextDay = days.find((d) => d.day_index === nextDayIndex) ?? days[0]!;

  const exercise_targets: Record<
    string,
    { last_best_set: string | null; last_est_1rm_kg: number | null; today_suggestion: string }
  > = {};

  for (const ex of nextDay.exercises) {
    let lastBestSet: WorkoutSetRecord | null = null;
    let lastEst1Rm = 0;
    let hadPain = false;

    for (const s of recentSessions) {
      const matching = s.sets.filter((st) => !st.is_warmup && st.exercise_key === ex.exercise_key);
      if (matching.length > 0) {
        for (const ms of matching) {
          if (ms.pain_flag) hadPain = true;
          const est = estimateOneRepMax(ms.weight_kg, ms.reps, ms.rpe).estimated_1rm_kg;
          if (est > lastEst1Rm) {
            lastEst1Rm = est;
            lastBestSet = ms;
          }
        }
        break;
      }
    }

    let todaySuggestion = '首次执行该动作：选轻中重量摸清轨迹，主项留 2 次余量（RPE 8）。';
    if (lastBestSet) {
      if (hadPain) {
        todaySuggestion = `上次 ${lastBestSet.weight_kg}kg×${lastBestSet.reps} 曾标记不适：今日降重 10–15% 检查轨迹，若仍痛直接换平替。`;
      } else if (fatigue.light === 'red') {
        todaySuggestion = `疲劳偏高建议插休；若坚持练，保持 ${lastBestSet.weight_kg}kg 控量完成。`;
      } else if (lastBestSet.rpe != null && lastBestSet.rpe <= 8.5) {
        todaySuggestion = `上次最佳 ${lastBestSet.weight_kg}kg×${lastBestSet.reps}：今日尝试同重 +1 次，或稳妥微加 2.5kg。`;
      } else {
        todaySuggestion = `上次最佳 ${lastBestSet.weight_kg}kg×${lastBestSet.reps}：今日维持原重量打磨动作质量。`;
      }
    }

    exercise_targets[ex.exercise_key] = {
      last_best_set: lastBestSet ? `${lastBestSet.weight_kg}kg × ${lastBestSet.reps}` : null,
      last_est_1rm_kg: lastEst1Rm > 0 ? round1(lastEst1Rm) : null,
      today_suggestion: todaySuggestion,
    };
  }

  return {
    fatigue,
    has_active_plan: true,
    plan_id: activePlan.plan_id,
    plan_title: activePlan.title,
    today_date: todayDate,
    today_weekday_label: WEEKDAY_LABELS[todayIsoWeekday]!,
    is_today_rest_day: isTodayRestDay,
    today_completed: completedDates.has(todayDate),
    weekly_calendar,
    available_days,
    next_day: nextDay,
    exercise_targets,
  };
}

export function buildLocalReviewReport(
  userId: string,
  periodType: '10_day' | '4_week',
  sessions: WorkoutSessionRecord[],
  logs: DailyLogRecord[],
): ReviewReportRecord {
  const now = new Date();
  const daysSpan = periodType === '10_day' ? 10 : 28;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSpan);
  const startDate = toLocalIsoDate(start);
  const endDate = toLocalIsoDate(now);

  const periodSessions = sessions.filter((s) => s.session_date >= startDate);
  const totalTonnage = round1(periodSessions.reduce((acc, s) => acc + s.total_tonnage_kg, 0));
  const totalWorkingSets = periodSessions.reduce(
    (acc, s) => acc + s.sets.filter((st) => !st.is_warmup).length,
    0,
  );
  const fatigue = assessFatigue(logs);

  const weightLogs = logs
    .filter((l) => l.log_date >= startDate && l.weight_kg != null)
    .sort((a, b) => a.log_date.localeCompare(b.log_date));
  const startKg = weightLogs[0]?.weight_kg ?? null;
  const endKg = weightLogs[weightLogs.length - 1]?.weight_kg ?? null;
  const deltaKg = startKg != null && endKg != null ? round1(endKg - startKg) : null;

  let verdict = '本周期体重记录较少，建议每周至少记录 3 次空腹体重。';
  if (deltaKg != null) {
    if (Math.abs(deltaKg) <= 0.3) verdict = `体重基本持平（${deltaKg >= 0 ? '+' : ''}${deltaKg} kg），体成分处于稳态调整期。`;
    else if (deltaKg < 0) verdict = `体重下降 ${Math.abs(deltaKg)} kg，若力量维持或上涨则说明减脂保肌效果理想。`;
    else verdict = `体重上升 +${deltaKg} kg，结合训练容量观察肌肉增长节奏。`;
  }

  const byEx = new Map<string, { name: string; points: number[]; pain: boolean }>();
  for (const s of [...periodSessions].reverse()) {
    const vol = calculateSessionVolume(s.sets);
    for (const [key, info] of Object.entries(vol.by_exercise)) {
      const cur = byEx.get(key) ?? { name: info.exercise_name, points: [], pain: false };
      if (info.best_est_1rm_kg > 0) cur.points.push(info.best_est_1rm_kg);
      if (info.pain_sets > 0) cur.pain = true;
      byEx.set(key, cur);
    }
  }

  const exercise_progress: ExerciseProgressSummary[] = Array.from(byEx.entries()).map(([key, v]) => {
    const first = v.points[0] ?? 0;
    const latest = v.points[v.points.length - 1] ?? 0;
    const delta = round1(latest - first);
    const pct = first > 0 ? round1((delta / first) * 100) : 0;
    const status: ExerciseProgressSummary['progression_status'] = v.pain
      ? 'pain_flag'
      : delta > 0.5
        ? 'progressing'
        : delta < -1
          ? 'regressing'
          : 'plateau';
    return {
      exercise_key: key,
      exercise_name: v.name,
      sessions_count: v.points.length,
      first_est_1rm: first,
      latest_est_1rm: latest,
      best_est_1rm: v.points.length > 0 ? Math.max(...v.points) : 0,
      delta_1rm_kg: delta,
      delta_1rm_pct: pct,
      pain_occurrences: v.pain ? 1 : 0,
      progression_status: status,
    };
  });

  const prescriptions: string[] = [];
  if (fatigue.light === 'red') {
    prescriptions.push('近期疲劳信号偏高，下周先安排 2–3 天主动恢复，再恢复正式训练。');
  } else {
    prescriptions.push('恢复状态可控，下阶段在已达目标次数的动作上稳妥微加 2.5kg 或 +1 次。');
  }
  const painEx = exercise_progress.filter((e) => e.progression_status === 'pain_flag');
  const pain_alerts = painEx.map((e) => `「${e.exercise_name}」在周期内出现过关节不适记录`);
  if (painEx.length > 0) {
    prescriptions.push(
      `注意排查关节不适动作：${painEx.map((e) => e.exercise_name).join('、')}，建议先降重检查轨迹或换平替。`,
    );
  }
  prescriptions.push('保持每周 3–4 次空腹体重与睡眠打卡，数据越连续，下周期调整越精准。');

  const idRaw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);

  return {
    report_id: `rev_${idRaw}`,
    user_id: userId,
    period_type: periodType,
    start_date: startDate,
    end_date: endDate,
    payload: {
      period_type: periodType,
      start_date: startDate,
      end_date: endDate,
      sessions_completed: periodSessions.length,
      total_tonnage_kg: totalTonnage,
      weight_trend: {
        start_avg_kg: startKg,
        end_avg_kg: endKg,
        delta_kg: deltaKg,
        weekly_rate_pct:
          startKg && deltaKg != null ? round1((deltaKg / startKg) * (7 / daysSpan) * 100) : null,
        verdict,
      },
      fatigue,
      exercise_progress,
      pain_alerts,
      prescriptions,
    },
    created_at: now.toISOString(),
  };
}
