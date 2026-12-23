import crypto from 'node:crypto';
import type {
  CalendarDaySlot,
  DailyLogRecord,
  ExerciseProgressSummary,
  FatigueAssessment,
  FatigueTrafficLight,
  PlannedTrainingDay,
  ReviewReportPayload,
  ReviewReportRecord,
  TrainingPlanRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from '@apexcoach/shared';
import type { TrainingRepository, UserRepository } from '@apexcoach/db';
import { calculateSessionVolume, estimateOneRepMax } from '../calculators/strength.js';

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function subtractDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Assess objective fatigue using morning heart rate drift (+6~12 bpm warning),
 * grip strength drop, sleep duration, and recent RPE ([2026-04-10 14:43]).
 */
export function assessFatigue(logsDesc: DailyLogRecord[]): FatigueAssessment {
  const reasons: string[] = [];
  let riskScore = 0;

  const hrValues = logsDesc
    .map((l) => l.morning_hr)
    .filter((v): v is number => v != null && v > 30);
  const morning_hr_latest = hrValues[0] ?? null;
  const baselineHrs = hrValues.length > 1 ? hrValues.slice(1) : hrValues;
  const hrAvgRaw = avg(baselineHrs);
  const morning_hr_avg = hrAvgRaw != null ? round1(hrAvgRaw) : null;
  const morning_hr_delta =
    morning_hr_latest != null && morning_hr_avg != null
      ? round1(morning_hr_latest - morning_hr_avg)
      : null;

  if (morning_hr_delta != null && morning_hr_delta >= 9) {
    riskScore += 3;
    reasons.push(
      `今日晨脉 ${morning_hr_latest} bpm，高于近期均值（${morning_hr_avg}）达 +${morning_hr_delta} 次（显著疲劳红线）`,
    );
  } else if (morning_hr_delta != null && morning_hr_delta >= 6) {
    riskScore += 2;
    reasons.push(
      `今日晨脉 ${morning_hr_latest} bpm，高于近期均值（${morning_hr_avg}）+${morning_hr_delta} 次（提示交感神经疲劳）`,
    );
  }

  const gripValues = logsDesc
    .map((l) => l.grip_strength_kg)
    .filter((v): v is number => v != null && v > 0);
  let grip_drop_pct: number | null = null;
  if (gripValues.length >= 2) {
    const latestGrip = gripValues[0]!;
    const bestRecentGrip = Math.max(...gripValues.slice(1));
    if (bestRecentGrip > 0) {
      grip_drop_pct = round1(((bestRecentGrip - latestGrip) / bestRecentGrip) * 100);
      if (grip_drop_pct >= 10) {
        riskScore += 2;
        reasons.push(`晨起握力较近期高点下降 ${grip_drop_pct}%（中枢神经募集下降信号）`);
      } else if (grip_drop_pct >= 6) {
        riskScore += 1;
        reasons.push(`晨起握力小幅下滑 ${grip_drop_pct}%`);
      }
    }
  }

  const sleepValues = logsDesc
    .slice(0, 5)
    .map((l) => l.sleep_hours)
    .filter((v): v is number => v != null && v > 0);
  const sleepAvgRaw = avg(sleepValues);
  const avg_sleep_hours = sleepAvgRaw != null ? round1(sleepAvgRaw) : null;
  if (sleepValues[0] != null && sleepValues[0] < 5.5) {
    riskScore += 2;
    reasons.push(`昨晚睡眠仅 ${sleepValues[0]} 小时，恢复不足`);
  } else if (avg_sleep_hours != null && avg_sleep_hours < 6.5) {
    riskScore += 1;
    reasons.push(`近 5 日平均睡眠 ${avg_sleep_hours} 小时偏短`);
  }

  const rpeValues = logsDesc
    .slice(0, 4)
    .map((l) => l.rpe)
    .filter((v): v is number => v != null && v > 0);
  const rpeAvgRaw = avg(rpeValues);
  const avg_rpe = rpeAvgRaw != null ? round1(rpeAvgRaw) : null;
  if (avg_rpe != null && avg_rpe >= 9.0) {
    riskScore += 1;
    reasons.push(`连续训练主观疲劳偏高（平均 RPE ${avg_rpe}）`);
  }

  let light: FatigueTrafficLight = 'green';
  let headline = '状态良好，可按计划正常推进';
  let recommendation = '可按课表正常执行，主项保持 RPE 8 稳定递进，孤立项打满高质量张力。';

  if (riskScore >= 3) {
    light = 'red';
    headline = '疲劳红灯：建议今日主动插休';
    recommendation =
      '果断插休 1 天或仅做 30 分钟轻度有氧/散步与拉伸，保证碳水与睡眠（进步发生在恢复中而非硬顶训练中）。';
  } else if (riskScore >= 1) {
    light = 'yellow';
    headline = '轻度疲劳黄灯：建议控量稳强度';
    recommendation =
      '可正常训练，但建议每个动作减 1 组容量、复合主项严守 RPE ≤ 8 不冲极限，并提前在 20:00 前喝完水保障深睡。';
  }

  return {
    light,
    headline,
    morning_hr_avg,
    morning_hr_latest,
    morning_hr_delta,
    avg_sleep_hours,
    avg_rpe,
    grip_drop_pct,
    reasons,
    recommendation,
  };
}

export interface LogWorkoutInput {
  user_id: string;
  plan_id?: string | null;
  day_index?: number | null;
  day_label: string;
  session_date?: string;
  duration_min?: number | null;
  overall_rpe?: number | null;
  notes?: string;
  sets: Array<{
    exercise_key: string;
    exercise_name: string;
    set_number: number;
    weight_kg: number;
    reps: number;
    rpe?: number | null;
    is_warmup?: boolean;
    pain_flag?: boolean;
    notes?: string;
  }>;
}

export interface PostWorkoutFeedback {
  session: WorkoutSessionRecord;
  working_sets: number;
  total_tonnage_kg: number;
  new_prs: Array<{
    exercise_key: string;
    exercise_name: string;
    new_est_1rm_kg: number;
    previous_best_1rm_kg: number;
  }>;
  pain_alerts: string[];
  summary_message: string;
}

export interface NextWorkoutPreview {
  fatigue: FatigueAssessment;
  has_active_plan: boolean;
  plan_id: string | null;
  plan_title: string | null;
  today_date: string;
  today_weekday_label: string;
  is_today_rest_day: boolean;
  today_completed: boolean;
  weekly_calendar: CalendarDaySlot[];
  available_days: Array<{
    day_index: number;
    day_label: string;
    focus: string;
  }>;
  next_day: PlannedTrainingDay | null;
  exercise_targets: Record<
    string,
    {
      last_best_set: string | null;
      last_est_1rm_kg: number | null;
      today_suggestion: string;
    }
  >;
}

const WEEKDAY_LABELS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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

function buildWeeklyCalendar(
  plan: TrainingPlanRecord,
  recentSessions: WorkoutSessionRecord[],
  now: Date = new Date(),
): {
  todayDate: string;
  todayWeekdayLabel: string;
  isTodayRestDay: boolean;
  todayCompleted: boolean;
  todayAssignedDayIndex: number | null;
  calendar: CalendarDaySlot[];
} {
  const todayDate = toLocalIsoDate(now);
  const jsDay = now.getDay();
  const todayIsoWeekday = jsDay === 0 ? 7 : jsDay;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (todayIsoWeekday - 1));

  const trainingWeekdays = new Set(inferTrainingWeekdays(plan));
  const completedDates = new Set(recentSessions.map((s) => s.session_date));
  const days = plan.payload.days;

  let slotCounter = 0;
  let isTodayRestDay = false;
  let todayAssignedDayIndex: number | null = null;
  const calendar: CalendarDaySlot[] = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const isoDate = toLocalIsoDate(d);
    const weekday = i + 1;
    const isToday = isoDate === todayDate;
    const isTrain = trainingWeekdays.has(weekday);
    const completed = completedDates.has(isoDate);

    if (isTrain && days.length > 0) {
      const assigned = days[slotCounter % days.length]!;
      slotCounter++;
      if (isToday) {
        isTodayRestDay = false;
        todayAssignedDayIndex = assigned.day_index;
      }
      calendar.push({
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
      if (isToday) {
        isTodayRestDay = true;
      }
      calendar.push({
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

  return {
    todayDate,
    todayWeekdayLabel: WEEKDAY_LABELS[todayIsoWeekday]!,
    isTodayRestDay,
    todayCompleted: completedDates.has(todayDate),
    todayAssignedDayIndex,
    calendar,
  };
}

export class ProgressVerificationService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly trainingRepo: TrainingRepository,
  ) {}

  getNextWorkoutPreview(userId: string, preferredDayIndex?: number): NextWorkoutPreview {
    const recentLogs = this.userRepo.getRecentDailyLogs(userId, 10);
    const fatigue = assessFatigue(recentLogs);
    const activePlan = this.trainingRepo.getActiveTrainingPlan(userId);
    const recentSessions = this.trainingRepo.listWorkoutSessions(userId, { limit: 20 });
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
        weekly_calendar: [],
        available_days: [],
        next_day: null,
        exercise_targets: {},
      };
    }

    const weekInfo = buildWeeklyCalendar(activePlan, recentSessions, now);
    const days = activePlan.payload.days;
    const available_days = days.map((d) => ({
      day_index: d.day_index,
      day_label: d.day_label,
      focus: d.focus,
    }));
    const lastPlannedSession = recentSessions.find((s) => s.day_index != null);
    let nextDayIndex = days[0]!.day_index;
    if (preferredDayIndex != null && days.some((d) => d.day_index === preferredDayIndex)) {
      nextDayIndex = preferredDayIndex;
    } else if (weekInfo.todayAssignedDayIndex != null) {
      nextDayIndex = weekInfo.todayAssignedDayIndex;
    } else if (lastPlannedSession?.day_index != null) {
      const idx = days.findIndex((d) => d.day_index === lastPlannedSession.day_index);
      nextDayIndex = idx >= 0 ? days[(idx + 1) % days.length]!.day_index : days[0]!.day_index;
    }
    const nextDay = days.find((d) => d.day_index === nextDayIndex) ?? days[0]!;

    const exercise_targets: NextWorkoutPreview['exercise_targets'] = {};
    for (const ex of nextDay.exercises) {
      let lastBestSet: WorkoutSetRecord | null = null;
      let lastEst1Rm = 0;
      let hadPainLastTime = false;

      for (const s of recentSessions) {
        const matchingSets = s.sets.filter(
          (set) => !set.is_warmup && set.exercise_key === ex.exercise_key,
        );
        if (matchingSets.length > 0) {
          for (const ms of matchingSets) {
            if (ms.pain_flag) hadPainLastTime = true;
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
        if (hadPainLastTime) {
          todaySuggestion = `上次 ${lastBestSet.weight_kg}kg×${lastBestSet.reps} 曾报告关节不适：今日先降重 10-15% 检查轨迹，若仍痛直接切替代动作。`;
        } else if (fatigue.light === 'red') {
          todaySuggestion = `疲劳红灯建议插休；若坚持练，保持 ${lastBestSet.weight_kg}kg 减容控强度。`;
        } else if (lastBestSet.rpe != null && lastBestSet.rpe <= 8.5) {
          todaySuggestion = `上次最佳 ${lastBestSet.weight_kg}kg×${lastBestSet.reps}（RPE ${lastBestSet.rpe}）：今日尝试同重 +1 次，或稳妥微加 2.5kg。`;
        } else {
          todaySuggestion = `上次最佳 ${lastBestSet.weight_kg}kg×${lastBestSet.reps}：今日维持原重量打磨动作质量与控制。`;
        }
      }

      exercise_targets[ex.exercise_key] = {
        last_best_set: lastBestSet
          ? `${lastBestSet.weight_kg}kg × ${lastBestSet.reps}${lastBestSet.rpe ? ` @RPE ${lastBestSet.rpe}` : ''}`
          : null,
        last_est_1rm_kg: lastEst1Rm > 0 ? round1(lastEst1Rm) : null,
        today_suggestion: todaySuggestion,
      };
    }

    return {
      fatigue,
      has_active_plan: true,
      plan_id: activePlan.plan_id,
      plan_title: activePlan.title,
      today_date: weekInfo.todayDate,
      today_weekday_label: weekInfo.todayWeekdayLabel,
      is_today_rest_day: weekInfo.isTodayRestDay,
      today_completed: weekInfo.todayCompleted,
      weekly_calendar: weekInfo.calendar,
      available_days,
      next_day: nextDay,
      exercise_targets,
    };
  }

  logWorkoutSession(input: LogWorkoutInput): PostWorkoutFeedback {
    const sessionId = `ws_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const sessionDate = input.session_date ?? now.slice(0, 10);

    // Fetch prior sessions BEFORE saving to detect PR breakthroughs
    const priorSessions = this.trainingRepo.listWorkoutSessions(input.user_id, { limit: 100 });
    const priorBestByExercise = new Map<string, number>();
    for (const s of priorSessions) {
      for (const set of s.sets) {
        if (set.is_warmup) continue;
        const est = estimateOneRepMax(set.weight_kg, set.reps, set.rpe).estimated_1rm_kg;
        const prev = priorBestByExercise.get(set.exercise_key) ?? 0;
        if (est > prev) priorBestByExercise.set(set.exercise_key, est);
      }
    }

    const sets: WorkoutSetRecord[] = input.sets.map((s, idx) => ({
      set_id: `${sessionId}_s${idx + 1}`,
      session_id: sessionId,
      exercise_key: s.exercise_key,
      exercise_name: s.exercise_name,
      set_number: s.set_number,
      weight_kg: s.weight_kg,
      reps: s.reps,
      rpe: s.rpe ?? null,
      is_warmup: Boolean(s.is_warmup),
      pain_flag: Boolean(s.pain_flag),
      notes: s.notes ?? '',
    }));

    const vol = calculateSessionVolume(sets);
    const painReported = sets.some((s) => s.pain_flag);

    const session: WorkoutSessionRecord = {
      session_id: sessionId,
      user_id: input.user_id,
      plan_id: input.plan_id ?? null,
      day_index: input.day_index ?? null,
      day_label: input.day_label,
      session_date: sessionDate,
      duration_min: input.duration_min ?? null,
      overall_rpe: input.overall_rpe ?? null,
      total_tonnage_kg: vol.total_tonnage_kg,
      pain_reported: painReported,
      notes: input.notes ?? '',
      created_at: now,
      sets,
    };

    this.trainingRepo.saveWorkoutSession(session);

    const new_prs: PostWorkoutFeedback['new_prs'] = [];
    const pain_alerts: string[] = [];

    for (const [key, info] of Object.entries(vol.by_exercise)) {
      const prevBest = priorBestByExercise.get(key) ?? 0;
      if (prevBest > 0 && info.best_est_1rm_kg > prevBest + 0.5) {
        new_prs.push({
          exercise_key: key,
          exercise_name: info.exercise_name,
          new_est_1rm_kg: info.best_est_1rm_kg,
          previous_best_1rm_kg: round1(prevBest),
        });
      }
      if (info.pain_sets > 0) {
        pain_alerts.push(
          `动作「${info.exercise_name}」有 ${info.pain_sets} 组标记关节不适，建议下次开练前优先排查诊断卡或切换替代动作。`,
        );
      }
    }

    const prText =
      new_prs.length > 0
        ? `恭喜达成 ${new_prs.length} 项估算 1RM 突破（${new_prs.map((p) => `${p.exercise_name} → ${p.new_est_1rm_kg}kg`).join('、')}）！`
        : '本次训练容量扎实完成。';

    return {
      session,
      working_sets: vol.working_sets,
      total_tonnage_kg: vol.total_tonnage_kg,
      new_prs,
      pain_alerts,
      summary_message: `共完成 ${vol.working_sets} 组正式组，总容量 ${vol.total_tonnage_kg} kg。${prText}`,
    };
  }

  /**
   * Generate a deterministic 10-day microcycle or 4-week mesocycle progress verification report.
   */
  generateProgressReview(
    userId: string,
    periodType: '10_day' | '4_week',
    endDateIso = new Date().toISOString().slice(0, 10),
  ): ReviewReportRecord {
    const windowDays = periodType === '10_day' ? 10 : 28;
    const startDate = subtractDaysIso(endDateIso, windowDays - 1);

    const profile = this.userRepo.getUserProfile(userId);
    const logs = this.userRepo
      .getRecentDailyLogs(userId, windowDays)
      .filter((l) => l.log_date >= startDate && l.log_date <= endDateIso);
    const sessions = this.trainingRepo
      .listWorkoutSessions(userId, { sinceDate: startDate, limit: 100 })
      .filter((s) => s.session_date <= endDateIso);

    const fatigue = assessFatigue(logs);

    // Weight trend (split chronologically into first half vs second half to filter daily noise)
    const weightEntries = [...logs]
      .filter((l) => l.weight_kg != null && l.weight_kg > 20)
      .sort((a, b) => a.log_date.localeCompare(b.log_date));

    let startAvg: number | null = null;
    let endAvg: number | null = null;
    let deltaKg: number | null = null;
    let weeklyRatePct: number | null = null;
    let weightVerdict = '体重打卡数据不足（建议连续记录至少 4 天空腹体重以过滤水分波动）。';

    if (weightEntries.length >= 2) {
      const mid = Math.max(1, Math.floor(weightEntries.length / 2));
      const firstHalf = weightEntries.slice(0, mid).map((x) => x.weight_kg!);
      const secondHalf = weightEntries.slice(mid).map((x) => x.weight_kg!);
      startAvg = round1(avg(firstHalf)!);
      endAvg = round1(avg(secondHalf)!);
      deltaKg = round1(endAvg - startAvg);
      const weeks = Math.max(1, windowDays / 7);
      weeklyRatePct = round1(((deltaKg / startAvg) * 100) / weeks);

      const goal = profile?.goal ?? 'fat_loss';
      if (goal === 'fat_loss') {
        if (weeklyRatePct < -1.3) {
          weightVerdict = `掉秤偏快（约 ${weeklyRatePct}%/周，累计 ${deltaKg}kg），存在掉肌与代谢承压风险，建议碳水上调 +0.5 g/kg 观察。`;
        } else if (weeklyRatePct <= -0.3) {
          weightVerdict = `减脂节奏理想（约 ${weeklyRatePct}%/周，累计 ${deltaKg}kg），落于健康掉脂区间。`;
        } else {
          weightVerdict = `体重趋于平台（变化 ${deltaKg}kg），若执行率良好且不饥饿，可下调碳水 0.2-0.5 g/kg 或安排一次高碳日重启代谢。`;
        }
      } else if (goal === 'bulking') {
        if (weeklyRatePct > 0.6) {
          weightVerdict = `增重偏快（约 +${weeklyRatePct}%/周），注意控制盈余在 200-300 大卡防脂肪堆积过快。`;
        } else if (weeklyRatePct >= 0.1) {
          weightVerdict = `控脂增肌节奏极佳（约 +${weeklyRatePct}%/周，累计 +${deltaKg}kg）。`;
        } else {
          weightVerdict = `体重未明显上涨（变化 ${deltaKg}kg），若训练状态好且渴望干净碳水，可小幅上调碳水 +0.5 g/kg。`;
        }
      } else {
        weightVerdict = `周期体重变化 ${deltaKg >= 0 ? '+' : ''}${deltaKg}kg（约 ${weeklyRatePct}%/周）。`;
      }
    }

    // Per-exercise strength progression
    const chronoSessions = [...sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
    const exHistory = new Map<
      string,
      { name: string; points: number[]; painCount: number }
    >();

    let totalTonnage = 0;
    for (const s of chronoSessions) {
      totalTonnage += s.total_tonnage_kg;
      const vol = calculateSessionVolume(s.sets);
      for (const [key, info] of Object.entries(vol.by_exercise)) {
        const entry = exHistory.get(key) ?? { name: info.exercise_name, points: [], painCount: 0 };
        entry.points.push(info.best_est_1rm_kg);
        entry.painCount += info.pain_sets;
        exHistory.set(key, entry);
      }
    }

    const exercise_progress: ExerciseProgressSummary[] = [];
    const pain_alerts: string[] = [];

    for (const [key, hist] of exHistory.entries()) {
      const first1Rm = hist.points[0]!;
      const latest1Rm = hist.points[hist.points.length - 1]!;
      const best1Rm = Math.max(...hist.points);
      const delta1Rm = round1(latest1Rm - first1Rm);
      const deltaPct = first1Rm > 0 ? round1((delta1Rm / first1Rm) * 100) : 0;

      let status: ExerciseProgressSummary['progression_status'] = 'plateau';
      if (hist.painCount > 0) {
        status = 'pain_flag';
        pain_alerts.push(`「${hist.name}」周期内出现 ${hist.painCount} 次疼痛标记，需优先安全排查或替换。`);
      } else if (delta1Rm >= 1.5 || deltaPct >= 2.0) {
        status = 'progressing';
      } else if (delta1Rm <= -2.0) {
        status = 'regressing';
      }

      exercise_progress.push({
        exercise_key: key,
        exercise_name: hist.name,
        sessions_count: hist.points.length,
        first_est_1rm: round1(first1Rm),
        latest_est_1rm: round1(latest1Rm),
        best_est_1rm: round1(best1Rm),
        delta_1rm_kg: delta1Rm,
        delta_1rm_pct: deltaPct,
        pain_occurrences: hist.painCount,
        progression_status: status,
      });
    }

    // Build prioritized coach prescriptions (Rehab > Recovery/Nutrition > Progression)
    const prescriptions: string[] = [];
    if (pain_alerts.length > 0) {
      prescriptions.push(
        `【康复安全优先】优先处理带痛感动作（${pain_alerts.length}项），开练前加入对应热身激活或切换退阶替代动作。`,
      );
    }
    if (fatigue.light === 'red') {
      prescriptions.push('【恢复底线】检测到明显疲劳红灯，未来 2-3 天内安排 1-2 天主动休息并补足睡眠与水分。');
    } else if (fatigue.light === 'yellow') {
      prescriptions.push('【恢复提醒】轻度疲劳黄灯，下周保持重量但将辅助动作减 1 组，严禁盲目冲力竭。');
    }

    if (profile?.goal === 'fat_loss' && periodType === '10_day' && endAvg != null) {
      prescriptions.push(
        `【10天饮食锚点更新】按最新均值体重 ${endAvg}kg 重算碳蛋脂基准；若连续低碳 10 天状态偏干，可安排 1 次高碳日（5.5倍碳水 / 1.1倍蛋白）。`,
      );
    }

    const progressingCount = exercise_progress.filter((e) => e.progression_status === 'progressing').length;
    if (progressingCount > 0) {
      prescriptions.push(
        `【负荷渐进】共有 ${progressingCount} 个动作实现估算 1RM 进步，下周期继续按线性递进规则稳步推进。`,
      );
    } else if (sessions.length >= 3 && fatigue.light === 'green') {
      prescriptions.push(
        '【突破平台】恢复状态良好但主项 1RM 暂无明显突破，建议下周期主项由 3×8 递进至 4×8 后减容切 3×6 尝试加重 2.5kg。',
      );
    }

    const payload: ReviewReportPayload = {
      period_type: periodType,
      start_date: startDate,
      end_date: endDateIso,
      sessions_completed: sessions.length,
      total_tonnage_kg: round1(totalTonnage),
      weight_trend: {
        start_avg_kg: startAvg,
        end_avg_kg: endAvg,
        delta_kg: deltaKg,
        weekly_rate_pct: weeklyRatePct,
        verdict: weightVerdict,
      },
      fatigue,
      exercise_progress,
      pain_alerts,
      prescriptions,
    };

    const report: ReviewReportRecord = {
      report_id: `rr_${crypto.randomUUID().slice(0, 12)}`,
      user_id: userId,
      period_type: periodType,
      start_date: startDate,
      end_date: endDateIso,
      payload,
      created_at: new Date().toISOString(),
    };

    this.trainingRepo.saveReviewReport(report);
    return report;
  }
}
