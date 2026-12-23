import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { createSqliteRepositories, type AuthUserRecord } from '@apexcoach/db';
import {
  authenticateRequest,
  clearSessionCookie,
  getInviteCode,
  hashPassword,
  issueSession,
  toPublicAuthUser,
  verifyPassword,
} from './auth.js';
import {
  buildVideoDemoLink,
  type BodyMetricRecord,
  type DailyLogRecord,
  type NutritionPlanRecord,
  type TrainingPlanRecord,
  type UserProfileRecord,
} from '@apexcoach/shared';
import {
  calculateNutritionPlan,
  CoachAgent,
  convertRiceCarbs,
  convertSodiumAndSalt,
  createCoachLanguageModelFromEnv,
  createEmbeddingProviderFromEnv,
  estimateOneRepMax,
  HybridRetriever,
  PlanningService,
  ProgressVerificationService,
  recommendWorkingWeight,
} from '@apexcoach/coach-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
dotenv.config({ path: path.join(REPO_ROOT, '.env') });

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

const KNOWLEDGE_PACK_DIR = resolveFromRoot(
  process.env.KNOWLEDGE_PACK_DIR || './data/knowledge_pack',
);
const DB_PATH = resolveFromRoot(process.env.APEXCOACH_DB_PATH || './data/db/apexcoach.db');
const BOOKS_DIR = path.join(KNOWLEDGE_PACK_DIR, 'canonical', 'books');

const { knowledge: knowledgeRepo, users: userRepo, training: trainingRepo, auth: authRepo } =
  createSqliteRepositories(DB_PATH);
const embeddingProvider = createEmbeddingProviderFromEnv();
const retriever = new HybridRetriever(knowledgeRepo, embeddingProvider);
const planningService = new PlanningService(knowledgeRepo, trainingRepo, retriever);
const progressService = new ProgressVerificationService(userRepo, trainingRepo);

type AppEnv = {
  Variables: {
    authUser: AuthUserRecord;
    authTokenHash: string;
  };
};

const app = new Hono<AppEnv>();
app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
  }),
);

// ===== Health & System Status (Public) =====
app.get('/api/health', (c) => {
  const llm = createCoachLanguageModelFromEnv();
  return c.json({
    ok: true,
    stats: knowledgeRepo.getStats(),
    llm_configured: Boolean(llm),
    llm_model: llm?.modelName ?? null,
    embedding_configured: Boolean(embeddingProvider),
    auth_enabled: true,
    invite_code_required: Boolean(getInviteCode()),
  });
});

// ===== Auth Endpoints (Public) =====
const RegisterSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, '用户名至少 2 个字符')
    .max(32, '用户名最多 32 个字符')
    .regex(/^[a-zA-Z0-9_\-.]+$/, '用户名仅支持字母、数字、下划线、点或短横线'),
  password: z.string().min(6, '密码至少 6 位').max(128),
  display_name: z.string().trim().min(1, '请填写昵称').max(32),
  invite_code: z.string().optional(),
});

const LoginSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名'),
  password: z.string().min(1, '请输入密码'),
});

app.get('/api/auth/me', (c) => {
  const authed = authenticateRequest(c, authRepo);
  const inviteRequired = Boolean(getInviteCode());
  const hasUsers = authRepo.countUsers() > 0;
  if (!authed) {
    return c.json({
      authenticated: false,
      user: null,
      invite_code_required: inviteRequired,
      has_users: hasUsers,
    });
  }
  return c.json({
    authenticated: true,
    user: toPublicAuthUser(authed.user),
    invite_code_required: inviteRequired,
    has_users: hasUsers,
  });
});

app.post('/api/auth/register', async (c) => {
  const parsed = RegisterSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '注册参数不合法' }, 400);
  }
  const body = parsed.data;
  const requiredInvite = getInviteCode();
  if (requiredInvite && (body.invite_code || '').trim() !== requiredInvite) {
    return c.json({ error: '邀请码无效，请检查后重试' }, 403);
  }

  const normalizedUsername = body.username.toLowerCase();
  if (authRepo.getUserByUsername(normalizedUsername)) {
    return c.json({ error: '该用户名已被注册' }, 409);
  }

  const now = new Date().toISOString();
  const user: AuthUserRecord = {
    user_id: `u_${crypto.randomUUID().slice(0, 12)}`,
    username: normalizedUsername,
    display_name: body.display_name,
    password_hash: hashPassword(body.password),
    role: 'member',
    created_at: now,
    last_login_at: now,
  };
  authRepo.createUser(user);
  issueSession(c, authRepo, user.user_id);

  return c.json({ user: toPublicAuthUser(user) }, 201);
});

app.post('/api/auth/login', async (c) => {
  const parsed = LoginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '请输入用户名和密码' }, 400);
  }
  const { username, password } = parsed.data;
  const user = authRepo.getUserByUsername(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return c.json({ error: '用户名或密码错误' }, 401);
  }

  const now = new Date().toISOString();
  authRepo.updateLastLogin(user.user_id, now);
  issueSession(c, authRepo, user.user_id);

  return c.json({ user: toPublicAuthUser({ ...user, last_login_at: now }) });
});

app.post('/api/auth/logout', (c) => {
  const authed = authenticateRequest(c, authRepo);
  if (authed) {
    authRepo.deleteSession(authed.tokenHash);
  }
  clearSessionCookie(c);
  return c.json({ ok: true });
});

// ===== Auth Guard for protected personal & AI routes =====
const PUBLIC_API_EXACT = new Set([
  '/api/health',
  '/api/auth/me',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
  '/api/knowledge/search',
  '/api/knowledge/books',
  '/api/troubleshoot',
  '/api/calculators/nutrition',
  '/api/calculators/conversions',
]);

function isPublicApiPath(reqPath: string): boolean {
  if (PUBLIC_API_EXACT.has(reqPath)) return true;
  if (reqPath.startsWith('/api/knowledge/books/')) return true;
  return false;
}

app.use('/api/*', async (c, next) => {
  if (c.req.method === 'OPTIONS' || isPublicApiPath(c.req.path)) {
    return next();
  }
  const authed = authenticateRequest(c, authRepo);
  if (!authed) {
    return c.json({ error: '请先登录' }, 401);
  }
  c.set('authUser', authed.user);
  c.set('authTokenHash', authed.tokenHash);
  return next();
});

app.post('/api/auth/change-password', async (c) => {
  const authUser = c.get('authUser');
  const parsed = z
    .object({
      current_password: z.string().min(1, '请输入当前密码'),
      new_password: z.string().min(6, '新密码至少 6 位').max(128),
    })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '密码格式不合法' }, 400);
  }
  if (!verifyPassword(parsed.data.current_password, authUser.password_hash)) {
    return c.json({ error: '当前密码不正确' }, 400);
  }
  authRepo.updatePasswordHash(authUser.user_id, hashPassword(parsed.data.new_password));
  authRepo.deleteSessionsForUser(authUser.user_id);
  issueSession(c, authRepo, authUser.user_id);
  return c.json({ ok: true });
});

app.patch('/api/auth/profile', async (c) => {
  const authUser = c.get('authUser');
  const parsed = z
    .object({
      display_name: z.string().trim().min(1, '昵称不能为空').max(32, '昵称最多 32 个字符'),
    })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '昵称不合法' }, 400);
  }
  authRepo.updateDisplayName(authUser.user_id, parsed.data.display_name);
  const updated = authRepo.getUserById(authUser.user_id);
  return c.json({ user: updated ? toPublicAuthUser(updated) : toPublicAuthUser(authUser) });
});

function ensureOwnUserId(c: { get: (k: 'authUser') => AuthUserRecord }, requestedUserId?: string): string | null {
  const currentId = c.get('authUser').user_id;
  if (requestedUserId && requestedUserId !== currentId) {
    return null;
  }
  return currentId;
}

// ===== User Profiles =====
const ProfileSchema = z.object({
  user_id: z.string().min(1).default('default_user'),
  display_name: z.string().min(1),
  sex: z.enum(['male', 'female']),
  age: z.number().int().min(12).max(100).nullable().optional(),
  height_cm: z.number().min(100).max(240).nullable().optional(),
  weight_kg: z.number().min(30).max(250).nullable().optional(),
  body_fat_pct: z.number().min(3).max(60).nullable().optional(),
  goal: z.enum(['fat_loss', 'bulking', 'recomp', 'strength', 'rehab']),
  experience_level: z.enum(['beginner', 'intermediate', 'advanced']),
  equipment: z.array(z.string()).default([]),
  injuries: z.array(z.string()).default([]),
  preferences: z.record(z.string(), z.unknown()).optional().default({}),
});

app.get('/api/profiles', (c) => {
  const own = userRepo.getUserProfile(c.get('authUser').user_id);
  return c.json({ profiles: own ? [own] : [] });
});

app.get('/api/profiles/:userId', (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权访问他人档案' }, 403);
  const profile = userRepo.getUserProfile(userId);
  if (!profile) return c.json({ error: 'Profile not found' }, 404);
  return c.json({ profile });
});

app.post('/api/profiles', async (c) => {
  const body = ProfileSchema.parse(await c.req.json());
  const userId = c.get('authUser').user_id;
  const existing = userRepo.getUserProfile(userId);
  const now = new Date().toISOString();
  const profile: UserProfileRecord = {
    user_id: userId,
    display_name: body.display_name,
    sex: body.sex,
    age: body.age ?? null,
    height_cm: body.height_cm ?? null,
    weight_kg: body.weight_kg ?? null,
    body_fat_pct: body.body_fat_pct ?? null,
    goal: body.goal,
    experience_level: body.experience_level,
    equipment: body.equipment,
    injuries: body.injuries,
    preferences: body.preferences ?? {},
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  userRepo.upsertUserProfile(profile);
  return c.json({ profile });
});

// ===== Training & Nutrition Plans =====
app.get('/api/plans/:userId', (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权访问他人计划' }, 403);
  return c.json({
    training_plan: trainingRepo.getActiveTrainingPlan(userId),
    nutrition_plan: trainingRepo.getActiveNutritionPlan(userId),
    training_history: trainingRepo.listTrainingPlans(userId).map((p) => ({
      plan_id: p.plan_id,
      version: p.version,
      title: p.title,
      status: p.status,
      created_at: p.created_at,
    })),
  });
});

app.post('/api/plans/:userId/generate', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人计划' }, 403);
  const profile = userRepo.getUserProfile(userId);
  if (!profile) return c.json({ error: '请先创建学员档案' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    days_per_week?: number;
    training_weekdays?: number[];
    session_duration_min?: number;
    weekly_training_hours?: number;
    body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
    is_home_workout?: boolean;
    focus_areas?: string[];
  };

  const prefs = (profile.preferences ?? {}) as Record<string, unknown>;
  const savedDays = typeof prefs.days_per_week === 'number' ? prefs.days_per_week : undefined;
  const savedWeekdays = Array.isArray(prefs.training_weekdays)
    ? prefs.training_weekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    : undefined;
  const savedDuration =
    typeof prefs.session_duration_min === 'number' ? prefs.session_duration_min : undefined;
  const savedFocus = Array.isArray(prefs.focus_areas)
    ? prefs.focus_areas.map(String)
    : undefined;
  const savedPrimaryScene =
    typeof prefs.primary_scene === 'string'
      ? prefs.primary_scene
      : typeof prefs.training_scene === 'string'
        ? prefs.training_scene
        : undefined;
  const savedIsHome =
    savedPrimaryScene === 'home_gear' || savedPrimaryScene === 'bodyweight'
      ? true
      : savedPrimaryScene === 'full_gym' || savedPrimaryScene === 'mini_gym'
        ? false
        : undefined;

  const effWeekdays = body.training_weekdays ?? savedWeekdays;
  const effDays = body.days_per_week ?? (effWeekdays && effWeekdays.length > 0 ? effWeekdays.length : savedDays);
  const effDuration = body.session_duration_min ?? savedDuration;
  const effIsHome = body.is_home_workout ?? savedIsHome;
  const effFocus = body.focus_areas ?? savedFocus;

  const llm = createCoachLanguageModelFromEnv();
  const trainingPlan = await planningService.generateAndSaveTrainingPlan(profile, {
    daysPerWeek: effDays,
    trainingWeekdays: effWeekdays,
    sessionDurationMin: effDuration,
    isHomeWorkout: effIsHome,
    focusAreas: effFocus,
    llmModel: llm?.model,
  });
  const computedHours =
    body.weekly_training_hours ??
    (effDays
      ? Math.max(2, Math.round((effDays * (effDuration ?? 50)) / 60))
      : 5);
  const nutritionPlan = planningService.generateAndSaveNutritionPlan(profile, {
    weeklyTrainingHours: computedHours,
    bodyType: body.body_type,
  });

  return c.json({ training_plan: trainingPlan, nutrition_plan: nutritionPlan });
});

app.post('/api/plans/:userId/preview', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人计划' }, 403);

  const raw = (await c.req.json()) as {
    profile: z.infer<typeof ProfileSchema>;
    days_per_week?: number;
    training_weekdays?: number[];
    session_duration_min?: number;
    weekly_training_hours?: number;
    body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
    is_home_workout?: boolean;
    focus_areas?: string[];
  };
  const parsedProfile = ProfileSchema.parse(raw.profile);
  const now = new Date().toISOString();
  const draftProfile: UserProfileRecord = {
    user_id: userId,
    display_name: parsedProfile.display_name,
    sex: parsedProfile.sex,
    age: parsedProfile.age ?? null,
    height_cm: parsedProfile.height_cm ?? null,
    weight_kg: parsedProfile.weight_kg ?? null,
    body_fat_pct: parsedProfile.body_fat_pct ?? null,
    goal: parsedProfile.goal,
    experience_level: parsedProfile.experience_level,
    equipment: parsedProfile.equipment,
    injuries: parsedProfile.injuries,
    preferences: parsedProfile.preferences ?? {},
    created_at: now,
    updated_at: now,
  };

  const llm = createCoachLanguageModelFromEnv();
  const trainingPlan = await planningService.generateAndSaveTrainingPlan(draftProfile, {
    daysPerWeek: raw.days_per_week,
    trainingWeekdays: raw.training_weekdays,
    sessionDurationMin: raw.session_duration_min,
    isHomeWorkout: raw.is_home_workout,
    focusAreas: raw.focus_areas,
    llmModel: llm?.model,
    persist: false,
  });
  const computedHours =
    raw.weekly_training_hours ??
    (raw.days_per_week
      ? Math.max(2, Math.round((raw.days_per_week * (raw.session_duration_min ?? 50)) / 60))
      : 5);
  const nutritionPlan = planningService.generateAndSaveNutritionPlan(draftProfile, {
    weeklyTrainingHours: computedHours,
    bodyType: raw.body_type,
    persist: false,
  });

  return c.json({ training_plan: trainingPlan, nutrition_plan: nutritionPlan });
});

app.post('/api/plans/:userId/commit', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人计划' }, 403);

  const raw = (await c.req.json()) as {
    profile: z.infer<typeof ProfileSchema>;
    training_plan: TrainingPlanRecord;
    nutrition_plan: NutritionPlanRecord;
  };
  const parsedProfile = ProfileSchema.parse(raw.profile);
  const existingProfile = userRepo.getUserProfile(userId);
  const now = new Date().toISOString();
  const profile: UserProfileRecord = {
    user_id: userId,
    display_name: parsedProfile.display_name,
    sex: parsedProfile.sex,
    age: parsedProfile.age ?? null,
    height_cm: parsedProfile.height_cm ?? null,
    weight_kg: parsedProfile.weight_kg ?? null,
    body_fat_pct: parsedProfile.body_fat_pct ?? null,
    goal: parsedProfile.goal,
    experience_level: parsedProfile.experience_level,
    equipment: parsedProfile.equipment,
    injuries: parsedProfile.injuries,
    preferences: parsedProfile.preferences ?? {},
    created_at: existingProfile?.created_at ?? now,
    updated_at: now,
  };
  userRepo.upsertUserProfile(profile);

  const tp: TrainingPlanRecord = {
    ...raw.training_plan,
    user_id: userId,
    status: 'active',
    updated_at: now,
  };
  const np: NutritionPlanRecord = {
    ...raw.nutrition_plan,
    user_id: userId,
    status: 'active',
    updated_at: now,
  };
  trainingRepo.saveTrainingPlan(tp, true);
  trainingRepo.saveNutritionPlan(np, true);

  return c.json({ profile, training_plan: tp, nutrition_plan: np });
});

app.post('/api/plans/:userId/swap-exercise', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人计划' }, 403);
  const body = z
    .object({
      day_index: z.number().int().min(1),
      exercise_key: z.string().min(1),
      alternative_name: z.string().min(1),
    })
    .parse(await c.req.json());

  const updated = await planningService.swapExerciseInActivePlan(
    userId,
    body.day_index,
    body.exercise_key,
    body.alternative_name,
  );
  if (!updated) return c.json({ error: '未找到当前训练计划' }, 404);
  return c.json({ training_plan: updated });
});

app.patch('/api/plans/:userId/schedule', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人计划' }, 403);
  const parsed = z
    .object({
      training_weekdays: z
        .array(z.number().int().min(1).max(7))
        .min(1, '每周至少保留 1 个训练日')
        .max(7),
    })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || '排期格式不合法' }, 400);
  }
  const active = trainingRepo.getActiveTrainingPlan(userId);
  if (!active) return c.json({ error: '未找到当前训练计划' }, 404);

  const uniqueWeekdays = Array.from(new Set(parsed.data.training_weekdays)).sort((a, b) => a - b);
  const weekdayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const scheduleText = uniqueWeekdays.map((d) => weekdayNames[d]).join(' / ');
  const now = new Date().toISOString();

  const updatedPlan: TrainingPlanRecord = {
    ...active,
    payload: {
      ...active.payload,
      training_weekdays: uniqueWeekdays,
      weekly_frequency: `每周 ${uniqueWeekdays.length} 练（${scheduleText}），其余为休息恢复日`,
      assessment_summary: active.payload.assessment_summary
        ? {
            ...active.payload.assessment_summary,
            recommended_days_per_week: uniqueWeekdays.length,
          }
        : undefined,
    },
    updated_at: now,
  };
  trainingRepo.saveTrainingPlan(updatedPlan, true);

  const profile = userRepo.getUserProfile(userId);
  if (profile) {
    userRepo.upsertUserProfile({
      ...profile,
      preferences: {
        ...(profile.preferences ?? {}),
        days_per_week: uniqueWeekdays.length,
        training_weekdays: uniqueWeekdays,
      },
      updated_at: now,
    });
  }

  return c.json({ training_plan: updatedPlan });
});

// ===== Today Preview & Workout Logging =====
app.get('/api/today/:userId', (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权访问他人训练数据' }, 403);
  const rawDay = c.req.query('day_index');
  const parsedDay = rawDay ? Number(rawDay) : undefined;
  const preferredDay =
    parsedDay != null && Number.isInteger(parsedDay) && parsedDay > 0 ? parsedDay : undefined;
  const preview = progressService.getNextWorkoutPreview(userId, preferredDay);
  const nutritionPlan = trainingRepo.getActiveNutritionPlan(userId);
  const recentLogs = userRepo.getRecentDailyLogs(userId, 10);
  return c.json({
    preview,
    nutrition_plan: nutritionPlan,
    recent_logs: recentLogs,
  });
});

app.delete('/api/workouts/:sessionId', (c) => {
  const userId = c.get('authUser').user_id;
  const sessionId = c.req.param('sessionId');
  const deleted = trainingRepo.deleteWorkoutSession(userId, sessionId);
  if (!deleted) return c.json({ error: '未找到该训练记录或无权删除' }, 404);
  return c.json({ ok: true });
});

const LogWorkoutSchema = z.object({
  user_id: z.string().min(1),
  plan_id: z.string().nullable().optional(),
  day_index: z.number().int().nullable().optional(),
  day_label: z.string().min(1),
  session_date: z.string().optional(),
  duration_min: z.number().int().nullable().optional(),
  overall_rpe: z.number().min(1).max(10).nullable().optional(),
  notes: z.string().optional(),
  sets: z
    .array(
      z.object({
        exercise_key: z.string().min(1),
        exercise_name: z.string().min(1),
        set_number: z.number().int().min(1),
        weight_kg: z.number().min(0),
        reps: z.number().int().min(1),
        rpe: z.number().min(1).max(10).nullable().optional(),
        is_warmup: z.boolean().optional(),
        pain_flag: z.boolean().optional(),
        notes: z.string().optional(),
      }),
    )
    .min(1),
});

app.post('/api/workouts', async (c) => {
  const input = LogWorkoutSchema.parse(await c.req.json());
  const userId = c.get('authUser').user_id;
  const feedback = progressService.logWorkoutSession({ ...input, user_id: userId });
  return c.json(feedback);
});

app.get('/api/workouts/:userId', (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权访问他人训练记录' }, 403);
  const limit = Number(c.req.query('limit') || 20);
  return c.json({ sessions: trainingRepo.listWorkoutSessions(userId, { limit }) });
});

app.post('/api/troubleshoot', async (c) => {
  const body = z
    .object({
      exercise_name: z.string().min(1),
      symptom: z.string().min(1),
    })
    .parse(await c.req.json());
  const result = await planningService.troubleshootExercise(body.exercise_name, body.symptom);
  return c.json(result);
});

// ===== Daily Check-In Logs & Body Metrics =====
const DailyLogSchema = z.object({
  user_id: z.string().min(1),
  log_date: z.string().min(10),
  weight_kg: z.number().nullable().optional(),
  morning_hr: z.number().int().nullable().optional(),
  grip_strength_kg: z.number().nullable().optional(),
  hrv_ms: z.number().nullable().optional(),
  sleep_hours: z.number().nullable().optional(),
  sleep_quality: z.number().int().min(1).max(5).nullable().optional(),
  rpe: z.number().min(1).max(10).nullable().optional(),
  soreness_notes: z.string().optional().default(''),
  training_summary: z.string().optional().default(''),
  nutrition_summary: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

app.post('/api/daily-logs', async (c) => {
  const body = DailyLogSchema.parse(await c.req.json());
  const userId = c.get('authUser').user_id;
  const record: DailyLogRecord = {
    log_id: `dl_${crypto.randomUUID().slice(0, 12)}`,
    user_id: userId,
    log_date: body.log_date.slice(0, 10),
    weight_kg: body.weight_kg ?? null,
    morning_hr: body.morning_hr ?? null,
    grip_strength_kg: body.grip_strength_kg ?? null,
    hrv_ms: body.hrv_ms ?? null,
    sleep_hours: body.sleep_hours ?? null,
    sleep_quality: body.sleep_quality ?? null,
    rpe: body.rpe ?? null,
    soreness_notes: body.soreness_notes,
    training_summary: body.training_summary,
    nutrition_summary: body.nutrition_summary,
    notes: body.notes,
    created_at: new Date().toISOString(),
  };
  userRepo.upsertDailyLog(record);
  const recent = userRepo.getRecentDailyLogs(userId, 10);
  return c.json({ log: record, recent_logs: recent });
});

app.post('/api/body-metrics', async (c) => {
  const body = z
    .object({
      user_id: z.string().min(1),
      measured_date: z.string().min(10),
      weight_kg: z.number().nullable().optional(),
      body_fat_pct: z.number().nullable().optional(),
      waist_cm: z.number().nullable().optional(),
      chest_cm: z.number().nullable().optional(),
      arm_cm: z.number().nullable().optional(),
      thigh_cm: z.number().nullable().optional(),
      notes: z.string().optional().default(''),
    })
    .parse(await c.req.json());
  const userId = c.get('authUser').user_id;
  const record: BodyMetricRecord = {
    metric_id: `bm_${crypto.randomUUID().slice(0, 12)}`,
    user_id: userId,
    measured_date: body.measured_date.slice(0, 10),
    weight_kg: body.weight_kg ?? null,
    body_fat_pct: body.body_fat_pct ?? null,
    waist_cm: body.waist_cm ?? null,
    chest_cm: body.chest_cm ?? null,
    arm_cm: body.arm_cm ?? null,
    thigh_cm: body.thigh_cm ?? null,
    notes: body.notes,
    created_at: new Date().toISOString(),
  };
  trainingRepo.upsertBodyMetric(record);
  return c.json({ metric: record });
});

// ===== Progress Verification Reports (10-Day / 4-Week) =====
app.get('/api/reviews/:userId', (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权访问他人复盘' }, 403);
  return c.json({
    reports: trainingRepo.listReviewReports(userId, 15),
    metrics: trainingRepo.listBodyMetrics(userId, 20),
    sessions: trainingRepo.listWorkoutSessions(userId, { limit: 20 }),
    recent_logs: userRepo.getRecentDailyLogs(userId, 28),
  });
});

app.post('/api/reviews/:userId/generate', async (c) => {
  const userId = ensureOwnUserId(c, c.req.param('userId'));
  if (!userId) return c.json({ error: '无权操作他人复盘' }, 403);
  const body = z
    .object({
      period_type: z.enum(['10_day', '4_week']).default('10_day'),
      end_date: z.string().optional(),
    })
    .parse(await c.req.json().catch(() => ({})));
  const report = progressService.generateProgressReview(userId, body.period_type, body.end_date);
  return c.json({ report });
});

// ===== Deterministic Calculators =====
app.post('/api/calculators/nutrition', async (c) => {
  const input = z
    .object({
      sex: z.enum(['male', 'female']),
      weight_kg: z.number().positive(),
      goal: z.enum(['fat_loss', 'bulking', 'recomp', 'strength', 'rehab']),
      weekly_training_hours: z.number().positive().default(5),
      body_type: z.enum(['easy_gain', 'balanced', 'hard_gain']).optional(),
      rest_day_carb_reduction: z.number().min(0).max(0.6).optional(),
    })
    .parse(await c.req.json());
  return c.json(calculateNutritionPlan(input));
});

app.post('/api/calculators/conversions', async (c) => {
  const body = (await c.req.json()) as {
    salt_g?: number;
    sodium_mg?: number;
    light_soy_sauce_ml?: number;
    raw_rice_g?: number;
    cooked_rice_g?: number;
    target_carbs_g?: number;
    weight_kg?: number;
    reps?: number;
    rpe?: number;
    target_reps?: number;
    target_rpe?: number;
  };
  return c.json({
    sodium:
      body.salt_g != null || body.sodium_mg != null || body.light_soy_sauce_ml != null
        ? convertSodiumAndSalt(body)
        : null,
    rice:
      body.raw_rice_g != null || body.cooked_rice_g != null || body.target_carbs_g != null
        ? convertRiceCarbs(body)
        : null,
    strength:
      body.weight_kg != null && body.reps != null
        ? {
            one_rep_max: estimateOneRepMax(body.weight_kg, body.reps, body.rpe),
            recommendation: body.target_reps
              ? recommendWorkingWeight(
                  estimateOneRepMax(body.weight_kg, body.reps, body.rpe).estimated_1rm_kg,
                  body.target_reps,
                  body.target_rpe ?? 8,
                )
              : null,
          }
        : null,
  });
});

// ===== Knowledge Wiki & 8 Books Reader =====
app.get('/api/knowledge/search', async (c) => {
  const q = (c.req.query('q') || '').trim();
  const domain = c.req.query('domain') || undefined;
  if (!q) {
    return c.json({ query: '', cards: [], claims: [], chunks: [], safetyAlerts: [] });
  }
  const res = await retriever.search(q, {
    domains: domain ? [domain] : undefined,
    cardTopK: 8,
    claimTopK: 8,
    chunkTopK: 6,
  });
  const sourceMap = knowledgeRepo.getSourceMap();
  const cardsWithDemo = res.cards.map((item) => {
    const preferredCit =
      item.resolvedCitations.find((c) => c.video_url?.includes('bilibili.com')) ??
      item.resolvedCitations[0];
    const videoDemo =
      preferredCit && preferredCit.video_url
        ? buildVideoDemoLink({
            video_id: preferredCit.video_id,
            platform: preferredCit.video_url.includes('bilibili.com')
              ? 'bilibili'
              : (preferredCit.source_id && sourceMap.get(preferredCit.source_id)?.platform) ||
                'douyin',
            creator_name: preferredCit.creator_name || '教练',
            video_title: preferredCit.video_title || item.card.title,
            url: preferredCit.video_url,
            publish_date: preferredCit.publish_date,
            start_ts: preferredCit.start_ts,
            end_ts: preferredCit.end_ts,
          })
        : null;
    return { ...item, video_demo: videoDemo };
  });

  return c.json({ ...res, cards: cardsWithDemo });
});

app.get('/api/knowledge/books', (c) => {
  if (!fs.existsSync(BOOKS_DIR)) return c.json({ books: [] });
  const files = fs
    .readdirSync(BOOKS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();
  const books = files.map((filename) => {
    const full = path.join(BOOKS_DIR, filename);
    const stat = fs.statSync(full);
    return {
      id: filename,
      title: filename.replace(/^\d+_/, '').replace(/\.md$/, ''),
      size_kb: Math.round(stat.size / 1024),
    };
  });
  return c.json({ books });
});

app.get('/api/knowledge/books/:bookId', (c) => {
  const bookId = path.basename(c.req.param('bookId'));
  const full = path.join(BOOKS_DIR, bookId);
  if (!fs.existsSync(full) || !full.startsWith(BOOKS_DIR)) {
    return c.json({ error: 'Book not found' }, 404);
  }
  const content = fs.readFileSync(full, 'utf-8');
  return c.json({
    id: bookId,
    title: bookId.replace(/^\d+_/, '').replace(/\.md$/, ''),
    content,
  });
});

// ===== On-Demand Coach Assistant Drawer =====
app.post('/api/coach/ask', async (c) => {
  const body = z
    .object({
      question: z.string().min(1),
      user_id: z.string().optional(),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            content: z.string(),
          }),
        )
        .optional(),
    })
    .parse(await c.req.json());

  const llm = createCoachLanguageModelFromEnv();
  if (!llm) {
    // Graceful offline fallback: run hybrid retrieval directly so the drawer still works without API key
    const res = await retriever.search(body.question, { cardTopK: 3, claimTopK: 4, chunkTopK: 3 });
    const lines: string[] = [
      '（当前未在 `.env` 配置 `OPENAI_API_KEY`，已自动切换为【离线知识库直查模式】；配置 OpenAI 兼容中转后可启用完整 AI 教练推理与工具调用）',
      '',
    ];
    if (res.safetyAlerts.length > 0) {
      lines.push('**⚠ 安全/康复优先提示**：');
      for (const a of res.safetyAlerts.slice(0, 2)) {
        lines.push(`- ${a.card.title} ${a.resolvedCitations[0]?.tag ?? ''}`);
      }
      lines.push('');
    }
    if (res.cards.length > 0) {
      lines.push('**相关权威知识卡片**：');
      for (const card of res.cards) {
        const cit = card.resolvedCitations[0];
        lines.push(
          `- **${card.card.title}** ${cit?.tag ?? ''}${cit?.video_url ? ` ([原视频演示](${cit.video_url}))` : ''}`,
        );
      }
      lines.push('');
    }
    if (res.claims.length > 0) {
      lines.push('**核心观点与适用前提**：');
      for (const cl of res.claims.slice(0, 3)) {
        lines.push(`- ${cl.citation.tag} **${cl.claim.concept}**：${cl.claim.stance}（适用：${cl.claim.applicable_context}）`);
      }
    }
    return c.json({
      mode: 'offline_retrieval',
      text: lines.join('\n'),
      citations: res.claims.slice(0, 3).map((cl) => cl.citation.tag),
    });
  }

  const agent = new CoachAgent({
    knowledgeRepo,
    userRepo,
    trainingRepo,
    retriever,
    planningService,
    progressService,
    model: llm.model,
  });

  const answer = await agent.ask(body.question, {
    userId: c.get('authUser').user_id,
    history: body.history,
  });

  return c.json({
    mode: 'llm',
    model: llm.modelName,
    text: answer.text,
    citations: answer.citations,
    steps_count: answer.stepsCount,
  });
});

app.post('/api/coach/ask/stream', async (c) => {
  const body = z
    .object({
      question: z.string().min(1),
      user_id: z.string().optional(),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            content: z.string(),
          }),
        )
        .optional(),
    })
    .parse(await c.req.json());

  const userId = c.get('authUser').user_id;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        const llm = createCoachLanguageModelFromEnv();
        if (!llm) {
          const res = await retriever.search(body.question, {
            cardTopK: 3,
            claimTopK: 4,
            chunkTopK: 3,
          });
          const lines: string[] = [
            '（当前未在 `.env` 配置 `OPENAI_API_KEY`，已切换为【离线知识库直查模式】）',
            '',
          ];
          if (res.safetyAlerts.length > 0) {
            lines.push('**⚠ 安全/康复优先提示**：');
            for (const a of res.safetyAlerts.slice(0, 2)) {
              lines.push(`- ${a.card.title} ${a.resolvedCitations[0]?.tag ?? ''}`);
            }
            lines.push('');
          }
          if (res.cards.length > 0) {
            lines.push('**相关权威知识卡片**：');
            for (const card of res.cards) {
              const cit = card.resolvedCitations[0];
              lines.push(
                `- **${card.card.title}** ${cit?.tag ?? ''}${cit?.video_url ? ` ([原视频演示](${cit.video_url}))` : ''}`,
              );
            }
            lines.push('');
          }
          if (res.claims.length > 0) {
            lines.push('**核心观点与适用前提**：');
            for (const cl of res.claims.slice(0, 3)) {
              lines.push(
                `- ${cl.citation.tag} **${cl.claim.concept}**：${cl.claim.stance}（适用：${cl.claim.applicable_context}）`,
              );
            }
          }
          const fullText = lines.join('\n');
          const chunkSize = 24;
          for (let i = 0; i < fullText.length; i += chunkSize) {
            sendEvent({ delta: fullText.slice(i, i + chunkSize) });
          }
          sendEvent({ done: true, mode: 'offline_retrieval' });
          controller.close();
          return;
        }

        const agent = new CoachAgent({
          knowledgeRepo,
          userRepo,
          trainingRepo,
          retriever,
          planningService,
          progressService,
          model: llm.model,
        });
        const result = agent.streamAsk(body.question, {
          userId,
          history: body.history,
        });
        for await (const delta of result.textStream) {
          if (delta) sendEvent({ delta });
        }
        sendEvent({ done: true, mode: 'llm', model: llm.modelName });
      } catch (err) {
        sendEvent({
          error: err instanceof Error ? err.message : '流式生成失败，请稍后重试',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
});

const PORT = Number(process.env.API_PORT || 3001);
console.log(`[ApexCoach API] Listening on http://localhost:${PORT}`);
console.log(`[ApexCoach API] DB: ${DB_PATH}`);
serve({ fetch: app.fetch, port: PORT });
