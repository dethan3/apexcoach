import type {
  BodyMetricRecord,
  CalendarDaySlot,
  DailyLogRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  VideoDemoLink,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from '@apexcoach/shared';
import {
  calculateSessionVolume,
  convertRiceCarbs,
  convertSodiumAndSalt,
  estimateOneRepMax,
} from './local/calculators';
import { idbDelete, idbGet, idbGetAll, idbPut } from './local/idb';
import {
  getStaticBook,
  listStaticBooks,
  searchStaticKnowledge,
  troubleshootStaticExercise,
} from './local/knowledge';
import { buildLocalNutritionPlan, buildLocalTrainingPlan } from './local/planner';
import { buildLocalReviewReport, buildLocalTodayPreview } from './local/progress';

export interface AuthUser {
  user_id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'member';
  created_at: string;
  last_login_at: string | null;
}

const LOCAL_USER_ID = 'local_user';
const LOCAL_USER_META_KEY = 'local_account';

export function setUnauthorizedHandler(_fn: (() => void) | null) {
  // No-op in local-first PWA mode
}

function uid(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${raw}`;
}

async function getOrInitLocalUser(): Promise<AuthUser> {
  const row = await idbGet<{ key: string; value: AuthUser }>('meta', LOCAL_USER_META_KEY);
  if (row?.value) return row.value;
  const now = new Date().toISOString();
  const user: AuthUser = {
    user_id: LOCAL_USER_ID,
    username: 'local',
    display_name: '健身伙伴',
    role: 'member',
    created_at: now,
    last_login_at: now,
  };
  await idbPut('meta', { key: LOCAL_USER_META_KEY, value: user });
  return user;
}

async function getActiveTrainingPlan(userId: string): Promise<TrainingPlanRecord | null> {
  const all = await idbGetAll<TrainingPlanRecord>('training_plans');
  const own = all
    .filter((p) => p.user_id === userId)
    .sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at));
  return own.find((p) => p.status === 'active') ?? own[0] ?? null;
}

async function getActiveNutritionPlan(userId: string): Promise<NutritionPlanRecord | null> {
  const all = await idbGetAll<NutritionPlanRecord>('nutrition_plans');
  const own = all
    .filter((p) => p.user_id === userId)
    .sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at));
  return own.find((p) => p.status === 'active') ?? own[0] ?? null;
}

async function saveTrainingPlan(plan: TrainingPlanRecord, archivePrevious = true): Promise<void> {
  if (archivePrevious) {
    const all = await idbGetAll<TrainingPlanRecord>('training_plans');
    for (const p of all) {
      if (p.user_id === plan.user_id && p.plan_id !== plan.plan_id && p.status === 'active') {
        await idbPut('training_plans', { ...p, status: 'archived' as const });
      }
    }
  }
  await idbPut('training_plans', plan);
}

async function saveNutritionPlan(plan: NutritionPlanRecord, archivePrevious = true): Promise<void> {
  if (archivePrevious) {
    const all = await idbGetAll<NutritionPlanRecord>('nutrition_plans');
    for (const p of all) {
      if (p.user_id === plan.user_id && p.plan_id !== plan.plan_id && p.status === 'active') {
        await idbPut('nutrition_plans', { ...p, status: 'archived' as const });
      }
    }
  }
  await idbPut('nutrition_plans', plan);
}

export const api = {
  // ===== Local Identity (No Server Required) =====
  authMe: async () => {
    const user = await getOrInitLocalUser();
    return {
      authenticated: true,
      user,
      invite_code_required: false,
    };
  },

  authLogin: async (_payload: { username: string; password: string }) => {
    const user = await getOrInitLocalUser();
    return { user };
  },

  authRegister: async (payload: {
    username: string;
    password: string;
    display_name: string;
    invite_code?: string;
  }) => {
    const user = await getOrInitLocalUser();
    const updated: AuthUser = {
      ...user,
      display_name: payload.display_name.trim() || user.display_name,
    };
    await idbPut('meta', { key: LOCAL_USER_META_KEY, value: updated });
    return { user: updated };
  },

  authLogout: async () => ({ ok: true }),

  authChangePassword: async (_payload: { current_password: string; new_password: string }) => ({
    ok: true,
  }),

  authUpdateProfile: async (payload: { display_name: string }) => {
    const user = await getOrInitLocalUser();
    const updated: AuthUser = {
      ...user,
      display_name: payload.display_name.trim() || user.display_name,
    };
    await idbPut('meta', { key: LOCAL_USER_META_KEY, value: updated });
    return { user: updated };
  },

  getHealth: async () => ({
    status: 'ok',
    llm_configured: false,
    llm_model: null as string | null,
    stats: {
      videos: 127,
      cards: 232,
      claims: 494,
      concepts: 2550,
      chunks: 873,
    },
  }),

  // ===== Profiles =====
  listProfiles: async () => {
    const all = await idbGetAll<UserProfileRecord>('profiles');
    return { profiles: all };
  },

  saveProfile: async (payload: Omit<UserProfileRecord, 'created_at' | 'updated_at'>) => {
    const existing = await idbGet<UserProfileRecord>('profiles', payload.user_id);
    const now = new Date().toISOString();
    const profile: UserProfileRecord = {
      ...payload,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await idbPut('profiles', profile);
    // Sync display name into local account
    const user = await getOrInitLocalUser();
    if (profile.display_name && profile.display_name !== user.display_name) {
      await idbPut('meta', {
        key: LOCAL_USER_META_KEY,
        value: { ...user, display_name: profile.display_name },
      });
    }
    return { profile };
  },

  // ===== Plans =====
  getPlans: async (userId: string) => {
    const allTp = (await idbGetAll<TrainingPlanRecord>('training_plans'))
      .filter((p) => p.user_id === userId)
      .sort((a, b) => b.version - a.version);
    return {
      training_plan: await getActiveTrainingPlan(userId),
      nutrition_plan: await getActiveNutritionPlan(userId),
      training_history: allTp.map((p) => ({
        plan_id: p.plan_id,
        version: p.version,
        title: p.title,
        status: p.status,
        created_at: p.created_at,
      })),
    };
  },

  generatePlans: async (
    userId: string,
    opts?: {
      days_per_week?: number;
      training_weekdays?: number[];
      split_preference?: 'upper_lower' | 'ppl';
      session_duration_min?: number;
      weekly_training_hours?: number;
      body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
      is_home_workout?: boolean;
      focus_areas?: string[];
    },
  ) => {
    const profile = await idbGet<UserProfileRecord>('profiles', userId);
    if (!profile) throw new Error('请先创建训练档案');
    const existingTp = (await idbGetAll<TrainingPlanRecord>('training_plans')).filter(
      (p) => p.user_id === userId,
    );
    const existingNp = (await idbGetAll<NutritionPlanRecord>('nutrition_plans')).filter(
      (p) => p.user_id === userId,
    );

    const tp = await buildLocalTrainingPlan(profile, existingTp.length, {
      daysPerWeek: opts?.days_per_week,
      trainingWeekdays: opts?.training_weekdays,
      splitPreference: opts?.split_preference,
      sessionDurationMin: opts?.session_duration_min,
      isHomeWorkout: opts?.is_home_workout,
      focusAreas: opts?.focus_areas,
    });
    const hours =
      opts?.weekly_training_hours ??
      Math.max(
        2,
        Math.round(
          ((tp.payload.assessment_summary?.recommended_days_per_week ?? 3) *
            (tp.payload.assessment_summary?.session_duration_min ?? 50)) /
            60,
        ),
      );
    const np = buildLocalNutritionPlan(profile, existingNp.length, {
      weeklyTrainingHours: hours,
      bodyType: opts?.body_type,
    });

    await saveTrainingPlan(tp, true);
    await saveNutritionPlan(np, true);
    return { training_plan: tp, nutrition_plan: np };
  },

  previewPlans: async (
    userId: string,
    payload: {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
      days_per_week?: number;
      training_weekdays?: number[];
      split_preference?: 'upper_lower' | 'ppl';
      session_duration_min?: number;
      weekly_training_hours?: number;
      body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
      is_home_workout?: boolean;
      focus_areas?: string[];
    },
  ) => {
    const now = new Date().toISOString();
    const draftProfile: UserProfileRecord = {
      ...payload.profile,
      user_id: userId,
      created_at: now,
      updated_at: now,
    };
    const existingTp = (await idbGetAll<TrainingPlanRecord>('training_plans')).filter(
      (p) => p.user_id === userId,
    );
    const existingNp = (await idbGetAll<NutritionPlanRecord>('nutrition_plans')).filter(
      (p) => p.user_id === userId,
    );
    const tp = await buildLocalTrainingPlan(draftProfile, existingTp.length, {
      daysPerWeek: payload.days_per_week,
      trainingWeekdays: payload.training_weekdays,
      splitPreference: payload.split_preference,
      sessionDurationMin: payload.session_duration_min,
      isHomeWorkout: payload.is_home_workout,
      focusAreas: payload.focus_areas,
    });
    const np = buildLocalNutritionPlan(draftProfile, existingNp.length, {
      weeklyTrainingHours: payload.weekly_training_hours ?? 5,
      bodyType: payload.body_type,
    });
    return { training_plan: tp, nutrition_plan: np };
  },

  commitPlans: async (
    userId: string,
    payload: {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
      training_plan: TrainingPlanRecord;
      nutrition_plan: NutritionPlanRecord;
    },
  ) => {
    const { profile } = await api.saveProfile({ ...payload.profile, user_id: userId });
    const now = new Date().toISOString();
    const tp: TrainingPlanRecord = {
      ...payload.training_plan,
      user_id: userId,
      status: 'active',
      updated_at: now,
    };
    const np: NutritionPlanRecord = {
      ...payload.nutrition_plan,
      user_id: userId,
      status: 'active',
      updated_at: now,
    };
    await saveTrainingPlan(tp, true);
    await saveNutritionPlan(np, true);
    return { profile, training_plan: tp, nutrition_plan: np };
  },

  swapExercise: async (
    userId: string,
    payload: { day_index: number; exercise_key: string; alternative_name: string },
  ) => {
    const active = await getActiveTrainingPlan(userId);
    if (!active) throw new Error('未找到当前训练计划');
    const updatedDays = active.payload.days.map((day) => {
      if (day.day_index !== payload.day_index) return day;
      return {
        ...day,
        exercises: day.exercises.map((ex) => {
          if (ex.exercise_key !== payload.exercise_key) return ex;
          const picked = ex.alternatives?.find((a) => a.name === payload.alternative_name);
          if (!picked) return ex;
          const prevAsAlt = {
            name: ex.name,
            card_id: ex.card_id,
            reason: '切换回原动作',
            video_demo: ex.video_demo,
          };
          const rest = (ex.alternatives ?? []).filter((a) => a.name !== payload.alternative_name);
          return {
            ...ex,
            name: picked.name,
            card_id: picked.card_id ?? ex.card_id,
            video_demo: picked.video_demo ?? ex.video_demo,
            alternatives: [prevAsAlt, ...rest],
          };
        }),
      };
    });
    const updated: TrainingPlanRecord = {
      ...active,
      payload: { ...active.payload, days: updatedDays },
      updated_at: new Date().toISOString(),
    };
    await saveTrainingPlan(updated, true);
    return { training_plan: updated };
  },

  updatePlanSchedule: async (userId: string, training_weekdays: number[]) => {
    const active = await getActiveTrainingPlan(userId);
    if (!active) throw new Error('未找到当前训练计划');
    const uniqueWd = Array.from(new Set(training_weekdays))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
      .sort((a, b) => a - b);
    const weekdayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const scheduleText = uniqueWd.map((d) => weekdayNames[d]).join(' / ');
    const now = new Date().toISOString();

    const updated: TrainingPlanRecord = {
      ...active,
      payload: {
        ...active.payload,
        training_weekdays: uniqueWd,
        weekly_frequency: `每周 ${uniqueWd.length} 练（${scheduleText}），其余为休息恢复日`,
        assessment_summary: active.payload.assessment_summary
          ? { ...active.payload.assessment_summary, recommended_days_per_week: uniqueWd.length }
          : undefined,
      },
      updated_at: now,
    };
    await saveTrainingPlan(updated, true);

    const profile = await idbGet<UserProfileRecord>('profiles', userId);
    if (profile) {
      await idbPut('profiles', {
        ...profile,
        preferences: {
          ...(profile.preferences ?? {}),
          days_per_week: uniqueWd.length,
          training_weekdays: uniqueWd,
        },
        updated_at: now,
      });
    }
    return { training_plan: updated };
  },

  // ===== Today & Workouts =====
  getToday: async (userId: string, dayIndex?: number) => {
    const [activePlan, nutritionPlan, allLogs, allSessions] = await Promise.all([
      getActiveTrainingPlan(userId),
      getActiveNutritionPlan(userId),
      idbGetAll<DailyLogRecord>('daily_logs'),
      idbGetAll<WorkoutSessionRecord>('workout_sessions'),
    ]);
    const recentLogs = allLogs
      .filter((l) => l.user_id === userId)
      .sort((a, b) => b.log_date.localeCompare(a.log_date))
      .slice(0, 10);
    const recentSessions = allSessions
      .filter((s) => s.user_id === userId)
      .sort(
        (a, b) =>
          b.session_date.localeCompare(a.session_date) || b.created_at.localeCompare(a.created_at),
      )
      .slice(0, 20);
    const preview = buildLocalTodayPreview(activePlan, recentLogs, recentSessions, dayIndex);
    return {
      preview: preview as {
        fatigue: typeof preview.fatigue;
        has_active_plan: boolean;
        plan_id: string | null;
        plan_title: string | null;
        today_date: string;
        today_weekday_label: string;
        is_today_rest_day: boolean;
        today_completed: boolean;
        weekly_calendar: CalendarDaySlot[];
        available_days: Array<{ day_index: number; day_label: string; focus: string }>;
        next_day: TrainingPlanRecord['payload']['days'][number] | null;
        exercise_targets: Record<
          string,
          { last_best_set: string | null; last_est_1rm_kg: number | null; today_suggestion: string }
        >;
      },
      nutrition_plan: nutritionPlan,
      recent_logs: recentLogs,
    };
  },

  logWorkout: async (payload: {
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
  }) => {
    const now = new Date();
    const sessionId = uid('ws');
    const sessionDate =
      payload.session_date ??
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const sets: WorkoutSetRecord[] = payload.sets.map((s) => ({
      set_id: uid('set'),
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
    const prevSessions = (await idbGetAll<WorkoutSessionRecord>('workout_sessions')).filter(
      (s) => s.user_id === payload.user_id,
    );

    const prevBestByEx = new Map<string, number>();
    for (const ps of prevSessions) {
      for (const st of ps.sets) {
        if (st.is_warmup) continue;
        const est = estimateOneRepMax(st.weight_kg, st.reps, st.rpe).estimated_1rm_kg;
        prevBestByEx.set(st.exercise_key, Math.max(prevBestByEx.get(st.exercise_key) ?? 0, est));
      }
    }

    const new_prs: Array<{
      exercise_key: string;
      exercise_name: string;
      new_est_1rm_kg: number;
      previous_best_1rm_kg: number;
    }> = [];
    const pain_alerts: string[] = [];

    for (const [exKey, info] of Object.entries(vol.by_exercise)) {
      const prevBest = prevBestByEx.get(exKey) ?? 0;
      if (prevBest > 0 && info.best_est_1rm_kg > prevBest + 0.4) {
        new_prs.push({
          exercise_key: exKey,
          exercise_name: info.exercise_name,
          new_est_1rm_kg: info.best_est_1rm_kg,
          previous_best_1rm_kg: prevBest,
        });
      }
      if (info.pain_sets > 0) {
        pain_alerts.push(`「${info.exercise_name}」本场标记了 ${info.pain_sets} 组不适，下次建议降重或换平替`);
      }
    }

    const session: WorkoutSessionRecord = {
      session_id: sessionId,
      user_id: payload.user_id,
      plan_id: payload.plan_id ?? null,
      day_index: payload.day_index ?? null,
      day_label: payload.day_label,
      session_date: sessionDate,
      duration_min: payload.duration_min ?? null,
      overall_rpe: payload.overall_rpe ?? null,
      total_tonnage_kg: vol.total_tonnage_kg,
      pain_reported: pain_alerts.length > 0,
      notes: payload.notes ?? '',
      sets,
      created_at: now.toISOString(),
    };
    await idbPut('workout_sessions', session);

    const prText =
      new_prs.length > 0
        ? ` · 刷新 ${new_prs.length} 项估算 1RM 纪录！`
        : '';
    return {
      session,
      working_sets: vol.working_sets,
      total_tonnage_kg: vol.total_tonnage_kg,
      new_prs,
      pain_alerts,
      summary_message: `已完成「${payload.day_label}」· ${vol.working_sets} 组 · ${vol.total_tonnage_kg} kg${prText}`,
    };
  },

  deleteWorkout: async (sessionId: string) => {
    await idbDelete('workout_sessions', sessionId);
    return { ok: true };
  },

  troubleshootExercise: async (exercise_name: string, symptom: string) =>
    troubleshootStaticExercise(exercise_name, symptom),

  saveDailyLog: async (payload: {
    user_id: string;
    log_date: string;
    weight_kg?: number | null;
    morning_hr?: number | null;
    grip_strength_kg?: number | null;
    sleep_hours?: number | null;
    rpe?: number | null;
    notes?: string;
  }) => {
    const allLogs = await idbGetAll<DailyLogRecord>('daily_logs');
    const existing = allLogs.find(
      (l) => l.user_id === payload.user_id && l.log_date === payload.log_date,
    );
    const log: DailyLogRecord = {
      log_id: existing?.log_id ?? uid('dl'),
      user_id: payload.user_id,
      log_date: payload.log_date,
      weight_kg: payload.weight_kg ?? null,
      morning_hr: payload.morning_hr ?? null,
      hrv_ms: existing?.hrv_ms ?? null,
      grip_strength_kg: payload.grip_strength_kg ?? null,
      sleep_hours: payload.sleep_hours ?? null,
      sleep_quality: existing?.sleep_quality ?? null,
      rpe: payload.rpe ?? null,
      soreness_notes: existing?.soreness_notes ?? '',
      training_summary: existing?.training_summary ?? '',
      nutrition_summary: existing?.nutrition_summary ?? '',
      notes: payload.notes ?? '',
      created_at: existing?.created_at ?? new Date().toISOString(),
    };
    await idbPut('daily_logs', log);
    const updatedLogs = (await idbGetAll<DailyLogRecord>('daily_logs'))
      .filter((l) => l.user_id === payload.user_id)
      .sort((a, b) => b.log_date.localeCompare(a.log_date))
      .slice(0, 10);
    return { log, recent_logs: updatedLogs };
  },

  // ===== Reviews =====
  getReviews: async (userId: string) => {
    const [reports, metrics, sessions, logs] = await Promise.all([
      idbGetAll<ReviewReportRecord>('review_reports'),
      idbGetAll<BodyMetricRecord>('body_metrics'),
      idbGetAll<WorkoutSessionRecord>('workout_sessions'),
      idbGetAll<DailyLogRecord>('daily_logs'),
    ]);
    return {
      reports: reports
        .filter((r) => r.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      metrics: metrics
        .filter((m) => m.user_id === userId)
        .sort((a, b) => b.measured_date.localeCompare(a.measured_date)),
      sessions: sessions
        .filter((s) => s.user_id === userId)
        .sort(
          (a, b) =>
            b.session_date.localeCompare(a.session_date) || b.created_at.localeCompare(a.created_at),
        ),
      recent_logs: logs
        .filter((l) => l.user_id === userId)
        .sort((a, b) => b.log_date.localeCompare(a.log_date))
        .slice(0, 30),
    };
  },

  generateReview: async (userId: string, period_type: '10_day' | '4_week') => {
    const [sessions, logs] = await Promise.all([
      idbGetAll<WorkoutSessionRecord>('workout_sessions'),
      idbGetAll<DailyLogRecord>('daily_logs'),
    ]);
    const report = buildLocalReviewReport(
      userId,
      period_type,
      sessions.filter((s) => s.user_id === userId),
      logs.filter((l) => l.user_id === userId),
    );
    await idbPut('review_reports', report);
    return { report };
  },

  // ===== Knowledge & Calculators =====
  searchKnowledge: async (q: string, domain?: string) =>
    searchStaticKnowledge(q, { domain, cardTopK: 10, claimTopK: 8 }),

  listBooks: async () => {
    const books = await listStaticBooks();
    return { books: books.map(({ id, title, size_kb }) => ({ id, title, size_kb })) };
  },

  getBook: async (id: string) => getStaticBook(id),

  convertTools: async (payload: {
    salt_g?: number;
    sodium_mg?: number;
    light_soy_sauce_ml?: number;
    raw_rice_g?: number;
    cooked_rice_g?: number;
  }) => ({
    sodium:
      payload.salt_g != null || payload.sodium_mg != null || payload.light_soy_sauce_ml != null
        ? convertSodiumAndSalt({
            salt_g: payload.salt_g,
            sodium_mg: payload.sodium_mg,
            light_soy_sauce_ml: payload.light_soy_sauce_ml,
          })
        : null,
    rice:
      payload.raw_rice_g != null || payload.cooked_rice_g != null
        ? convertRiceCarbs({
            raw_rice_g: payload.raw_rice_g,
            cooked_rice_g: payload.cooked_rice_g,
          })
        : null,
  }),

  // ===== Coach (Phase 2 placeholder) =====
  askCoach: async (_payload: {
    user_id: string;
    question: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) => ({
    mode: 'offline' as const,
    answer: '当前为纯本地离线版，暂未配置云端 AI 私教接口。你可以直接前往「百科」搜索全部 232 张动作与排障卡片。',
    citations: [] as Array<{ tag: string; video_id: string }>,
    safety_alerts: [] as string[],
    video_demos: [] as VideoDemoLink[],
  }),

  askCoachStream: async (
    _payload: {
      user_id: string;
      question: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    },
    onDelta: (text: string) => void,
  ) => {
    onDelta('当前为纯本地离线版，暂未启用云端 AI 私教。你可以直接去「百科」检索 232 张动作与排障卡片。');
  },
};
