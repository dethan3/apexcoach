import type {
  BodyMetricRecord,
  DailyLogRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from '@apexcoach/shared';
import {
  calculateSessionVolume,
  convertRiceCarbs,
  convertSodiumAndSalt,
  estimateOneRepMax,
} from './local/calculators';
import {
  LOCAL_USER_META_KEY,
  commitProfileAndPlans,
  countWorkoutSessions,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  idbRecent,
  saveActiveTrainingPlan,
  saveLocalIdentity,
  setSavedTrainingPlanScheduled,
  upsertDailyLog,
} from './local/idb';
import { CHALLENGE_CARD, getFatLossChallenge, scheduledChallengeCardio } from './local/fatLossChallenge';
import {
  getStaticBook,
  listStaticBooks,
  searchStaticKnowledge,
  troubleshootStaticExercise,
} from './local/knowledge';
import { buildLocalNutritionPlan, buildLocalTrainingPlan } from './local/planner';
import { buildLocalReviewReport, buildLocalTodayPreview, toLocalIsoDate } from './local/progress';
import { uid } from './local/uid';
import { invalidateViewCache } from './local/viewCache';
import { validateWorkoutSet } from './local/workoutSet';

export type MorningLogValues = Pick<
  DailyLogRecord,
  'weight_kg' | 'morning_hr' | 'grip_strength_kg' | 'sleep_hours'
>;

export interface AuthUser {
  user_id: string;
  username: string;
  display_name: string;
  avatar_data_url?: string | null;
  role: 'admin' | 'member';
  created_at: string;
  last_login_at: string | null;
}

const LOCAL_USER_ID = 'local_user';

export interface PlanGenerationOptions {
  days_per_week?: number;
  training_weekdays?: number[];
  split_preference?: 'upper_lower' | 'ppl';
  session_duration_min?: number;
  weekly_training_hours?: number;
  body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
  is_home_workout?: boolean;
  focus_areas?: string[];
  strength_only?: boolean;
}

async function buildPlanBundle(
  profile: UserProfileRecord,
  opts?: PlanGenerationOptions,
  forceNutrition = false,
): Promise<{ training_plan: TrainingPlanRecord; nutrition_plan: NutritionPlanRecord | null }> {
  const existingTp = (await idbGetAll<TrainingPlanRecord>('training_plans')).filter(
    (p) => p.user_id === profile.user_id,
  );
  const existingNp = (await idbGetAll<NutritionPlanRecord>('nutrition_plans')).filter(
    (p) => p.user_id === profile.user_id,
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

  const canEstimateNutrition =
    forceNutrition ||
    (!opts?.strength_only &&
      (profile.weight_kg !== null || profile.sex === 'male' || profile.sex === 'female'));

  const np = canEstimateNutrition
    ? buildLocalNutritionPlan(profile, existingNp.length, {
        weeklyTrainingHours: hours,
        bodyType: opts?.body_type,
      })
    : null;

  return { training_plan: tp, nutrition_plan: np };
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

async function listTrainingPlans(userId: string): Promise<TrainingPlanRecord[]> {
  return (await idbGetAll<TrainingPlanRecord>('training_plans'))
    .filter((p) => p.user_id === userId)
    .sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at));
}

function scheduledTrainingPlans(plans: TrainingPlanRecord[]) {
  return plans.filter((plan) => plan.status === 'active').sort((a, b) =>
    Number(a.payload.source_card_id === CHALLENGE_CARD) - Number(b.payload.source_card_id === CHALLENGE_CARD),
  );
}

async function getActiveTrainingPlan(userId: string, planId?: string): Promise<TrainingPlanRecord | null> {
  const active = scheduledTrainingPlans(await listTrainingPlans(userId));
  return (planId ? active.find((plan) => plan.plan_id === planId) : active[0]) ?? null;
}

async function getNutritionReference(
  userId: string,
  trainingPlan: TrainingPlanRecord | null,
): Promise<NutritionPlanRecord | null> {
  const challengePlan = trainingPlan?.payload.source_card_id === CHALLENGE_CARD;
  if (!challengePlan) {
    const own = (await idbGetAll<NutritionPlanRecord>('nutrition_plans'))
      .filter((p) => p.user_id === userId)
      .sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at));
    const saved = own.find((p) => p.status === 'active') ?? own[0];
    if (saved) return saved;
  }
  if (!trainingPlan) return null;

  const profile = await idbGet<UserProfileRecord>('profiles', userId);
  if (!profile || (profile.weight_kg == null && profile.sex !== 'male' && profile.sex !== 'female')) return null;
  const summary = trainingPlan.payload.assessment_summary;
  const days = trainingPlan.payload.training_weekdays?.length || summary?.recommended_days_per_week || trainingPlan.payload.days.length;
  const weeklyTrainingHours = Math.max(2, Math.round((days * (summary?.session_duration_min ?? 50) / 60) * 10) / 10);
  return buildLocalNutritionPlan(challengePlan ? { ...profile, goal: 'fat_loss' } : profile, 0, { weeklyTrainingHours });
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

  authUpdateProfile: async (payload: { display_name: string; avatar_data_url?: string | null }) => {
    const user = await getOrInitLocalUser();
    const updated = await saveLocalIdentity(LOCAL_USER_META_KEY, user, (current) => ({
      ...current,
      display_name: payload.display_name.trim() || current.display_name,
      avatar_data_url: payload.avatar_data_url === undefined ? current.avatar_data_url : payload.avatar_data_url,
    }));
    return { user: updated };
  },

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
      display_name: existing?.display_name ?? payload.display_name,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await idbPut('profiles', profile);
    invalidateViewCache();
    if (!existing && profile.display_name) {
      const user = await getOrInitLocalUser();
      await saveLocalIdentity(LOCAL_USER_META_KEY, user, (current) => ({
        ...current,
        display_name: profile.display_name,
      }));
    }
    return { profile };
  },

  // ===== Plans =====
  getPlans: async (userId: string) => {
    await getFatLossChallenge(userId);
    const allTp = await listTrainingPlans(userId);
    const trainingPlans = scheduledTrainingPlans(allTp);
    const trainingPlan = trainingPlans[0] ?? null;
    return {
      training_plan: trainingPlan,
      training_plans: trainingPlans,
      nutrition_plan: await getNutritionReference(userId, trainingPlan),
      training_history: allTp.map((p) => ({
        plan_id: p.plan_id,
        version: p.version,
        title: p.title,
        status: p.status,
        challenge: p.payload.source_card_id === CHALLENGE_CARD,
        created_at: p.created_at,
      })),
    };
  },

  setTrainingPlanScheduled: async (userId: string, planId: string, scheduled: boolean) => {
    await setSavedTrainingPlanScheduled(userId, planId, CHALLENGE_CARD, scheduled);
    invalidateViewCache();
  },

  generatePlans: async (userId: string, opts?: PlanGenerationOptions) => {
    const profile = await idbGet<UserProfileRecord>('profiles', userId);
    if (!profile) throw new Error('请先创建训练档案');
    const { training_plan: tp, nutrition_plan: np } = await buildPlanBundle(profile, opts, false);
    await commitProfileAndPlans({ trainingPlan: tp, nutritionPlan: np });
    invalidateViewCache();
    return { training_plan: tp, nutrition_plan: np };
  },

  previewPlans: async (
    userId: string,
    payload: Omit<PlanGenerationOptions, 'strength_only'> & {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
    },
  ) => {
    const now = new Date().toISOString();
    const draftProfile: UserProfileRecord = {
      ...payload.profile,
      user_id: userId,
      created_at: now,
      updated_at: now,
    };
    const { training_plan, nutrition_plan } = await buildPlanBundle(draftProfile, payload, true);
    return { training_plan, nutrition_plan: nutrition_plan! };
  },

  commitPlans: async (
    userId: string,
    payload: {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
      training_plan: TrainingPlanRecord;
      nutrition_plan: NutritionPlanRecord;
    },
  ) => {
    const saved = await commitProfileAndPlans({
      profile: { ...payload.profile, user_id: userId },
      trainingPlan: { ...payload.training_plan, user_id: userId },
      nutritionPlan: { ...payload.nutrition_plan, user_id: userId },
    });
    invalidateViewCache();
    return {
      profile: saved.profile!,
      training_plan: saved.training_plan,
      nutrition_plan: saved.nutrition_plan!,
    };
  },

  swapExercise: async (
    userId: string,
    payload: { plan_id?: string; day_index: number; exercise_key: string; alternative_name: string },
  ) => {
    const active = await getActiveTrainingPlan(userId, payload.plan_id);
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
    await saveActiveTrainingPlan(updated, true);
    invalidateViewCache();
    return { training_plan: updated };
  },

  updatePlanSchedule: async (userId: string, training_weekdays: number[], planId?: string) => {
    const active = await getActiveTrainingPlan(userId, planId);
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
    await saveActiveTrainingPlan(updated, true);

    const profile = await idbGet<UserProfileRecord>('profiles', userId);
    if (profile && active.payload.source_card_id !== CHALLENGE_CARD
      && (await getActiveTrainingPlan(userId))?.plan_id === active.plan_id) {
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
  getToday: async (userId: string, dayIndex?: number, planId?: string) => {
    const challenge = await getFatLossChallenge(userId);
    const [plans, recentLogs, recentSessions] = await Promise.all([
      listTrainingPlans(userId),
      idbRecent<DailyLogRecord>('daily_logs', userId, 10),
      idbRecent<WorkoutSessionRecord>('workout_sessions', userId, 40),
    ]);
    const activePlans = scheduledTrainingPlans(plans);
    const preview = buildLocalTodayPreview(activePlans, recentLogs, recentSessions, dayIndex, planId, (date, afterStrength) =>
      scheduledChallengeCardio(challenge, date, afterStrength));
    return {
      preview,
      nutrition_plan: await getNutritionReference(userId, activePlans.find((plan) => plan.plan_id === preview.plan_id) ?? null),
      recent_logs: recentLogs,
      latest_session: recentSessions[0] ?? null,
    };
  },

  countWorkoutSessions,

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
    if (!payload.sets.length) throw new Error('请至少完成 1 组训练');
    const setsWithValues = payload.sets.map((set) => {
      const values = validateWorkoutSet(set);
      if (!values.valid) throw new Error(`${set.exercise_name}第 ${set.set_number} 组：${values.message}`);
      return { ...set, weight_kg: values.weight_kg, reps: values.reps };
    });
    const now = new Date();
    const sessionId = uid('ws');
    const sessionDate =
      payload.session_date ??
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const sets: WorkoutSetRecord[] = setsWithValues.map((s) => ({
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
    invalidateViewCache();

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

  updateWorkout: async (
    sessionId: string,
    patch: {
      session_date?: string;
      day_label?: string;
      notes?: string;
      sets: Array<{
        set_id?: string;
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
    },
  ) => {
    const existing = await idbGet<WorkoutSessionRecord>('workout_sessions', sessionId);
    if (!existing) throw new Error('未找到该次训练记录');
    if (!patch.sets.length) throw new Error('请至少保留 1 组训练');
    const sets: WorkoutSetRecord[] = patch.sets.map((s, i) => {
      const values = validateWorkoutSet(s);
      if (!values.valid) throw new Error(`${s.exercise_name}第 ${i + 1} 组：${values.message}`);
      return {
        set_id: s.set_id ?? uid('set'),
        session_id: sessionId,
        exercise_key: s.exercise_key,
        exercise_name: s.exercise_name,
        set_number: s.set_number,
        weight_kg: values.weight_kg,
        reps: values.reps,
        rpe: s.rpe ?? null,
        is_warmup: Boolean(s.is_warmup),
        pain_flag: Boolean(s.pain_flag),
        notes: s.notes ?? '',
      };
    });
    const vol = calculateSessionVolume(sets);
    const updated: WorkoutSessionRecord = {
      ...existing,
      session_date: patch.session_date ?? existing.session_date,
      day_label: patch.day_label?.trim() || existing.day_label,
      notes: patch.notes ?? existing.notes,
      total_tonnage_kg: vol.total_tonnage_kg,
      pain_reported: sets.some((s) => s.pain_flag),
      sets,
    };
    await idbPut('workout_sessions', updated);
    invalidateViewCache();
    return { session: updated };
  },

  deleteWorkout: async (sessionId: string) => {
    await idbDelete('workout_sessions', sessionId);
    invalidateViewCache();
    return { ok: true };
  },

  troubleshootExercise: async (exercise_name: string, symptom: string) =>
    troubleshootStaticExercise(exercise_name, symptom),

  listDailyLogs: async (userId: string) => {
    const byDate = new Map<string, DailyLogRecord>();
    for (const log of await idbGetAll<DailyLogRecord>('daily_logs')) {
      if (log.user_id === userId && !byDate.has(log.log_date)) byDate.set(log.log_date, log);
    }
    return [...byDate.values()].sort((a, b) => b.log_date.localeCompare(a.log_date));
  },

  saveDailyLog: async (payload: MorningLogValues & {
    user_id: string;
    log_date: string;
  }) => {
    const date = new Date(`${payload.log_date}T12:00:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.log_date) || toLocalIsoDate(date) !== payload.log_date || payload.log_date > toLocalIsoDate()) {
      throw new Error('请选择今天或之前的有效日期');
    }
    const saved = await upsertDailyLog(payload.user_id, payload.log_date, (existing) => ({
      log_id: existing?.log_id ?? uid('dl'),
      user_id: payload.user_id,
      log_date: payload.log_date,
      weight_kg: payload.weight_kg ?? null,
      morning_hr: payload.morning_hr ?? null,
      hrv_ms: existing?.hrv_ms ?? null,
      grip_strength_kg: payload.grip_strength_kg ?? null,
      sleep_hours: payload.sleep_hours ?? null,
      sleep_quality: existing?.sleep_quality ?? null,
      rpe: existing?.rpe ?? null,
      soreness_notes: existing?.soreness_notes ?? '',
      training_summary: existing?.training_summary ?? '',
      nutrition_summary: existing?.nutrition_summary ?? '',
      notes: existing?.notes ?? '',
      created_at: existing?.created_at ?? new Date().toISOString(),
    }));
    invalidateViewCache();
    return saved;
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
    invalidateViewCache();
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
};
