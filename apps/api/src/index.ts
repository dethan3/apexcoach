import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { createSqliteRepositories } from '@apexcoach/db';
import {
  buildVideoDemoLink,
  type BodyMetricRecord,
  type DailyLogRecord,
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

const { knowledge: knowledgeRepo, users: userRepo, training: trainingRepo } =
  createSqliteRepositories(DB_PATH);
const embeddingProvider = createEmbeddingProviderFromEnv();
const retriever = new HybridRetriever(knowledgeRepo, embeddingProvider);
const planningService = new PlanningService(knowledgeRepo, trainingRepo, retriever);
const progressService = new ProgressVerificationService(userRepo, trainingRepo);

const app = new Hono();
app.use('/api/*', cors());

// ===== Health & System Status =====
app.get('/api/health', (c) => {
  const llm = createCoachLanguageModelFromEnv();
  return c.json({
    ok: true,
    stats: knowledgeRepo.getStats(),
    llm_configured: Boolean(llm),
    llm_model: llm?.modelName ?? null,
    embedding_configured: Boolean(embeddingProvider),
  });
});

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
  return c.json({ profiles: userRepo.listUserProfiles() });
});

app.get('/api/profiles/:userId', (c) => {
  const profile = userRepo.getUserProfile(c.req.param('userId'));
  if (!profile) return c.json({ error: 'Profile not found' }, 404);
  return c.json({ profile });
});

app.post('/api/profiles', async (c) => {
  const body = ProfileSchema.parse(await c.req.json());
  const existing = userRepo.getUserProfile(body.user_id);
  const now = new Date().toISOString();
  const profile: UserProfileRecord = {
    user_id: body.user_id,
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
  const userId = c.req.param('userId');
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
  const userId = c.req.param('userId');
  const profile = userRepo.getUserProfile(userId);
  if (!profile) return c.json({ error: '请先创建学员档案' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    days_per_week?: number;
    weekly_training_hours?: number;
    body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
    is_home_workout?: boolean;
  };

  const trainingPlan = await planningService.generateAndSaveTrainingPlan(profile, {
    daysPerWeek: body.days_per_week,
    isHomeWorkout: body.is_home_workout,
  });
  const nutritionPlan = planningService.generateAndSaveNutritionPlan(profile, {
    weeklyTrainingHours: body.weekly_training_hours ?? (body.days_per_week ? body.days_per_week * 1.1 : 5),
    bodyType: body.body_type,
  });

  return c.json({ training_plan: trainingPlan, nutrition_plan: nutritionPlan });
});

// ===== Today Preview & Workout Logging =====
app.get('/api/today/:userId', (c) => {
  const userId = c.req.param('userId');
  const preview = progressService.getNextWorkoutPreview(userId);
  const nutritionPlan = trainingRepo.getActiveNutritionPlan(userId);
  const recentLogs = userRepo.getRecentDailyLogs(userId, 10);
  return c.json({
    preview,
    nutrition_plan: nutritionPlan,
    recent_logs: recentLogs,
  });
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
  const feedback = progressService.logWorkoutSession(input);
  return c.json(feedback);
});

app.get('/api/workouts/:userId', (c) => {
  const userId = c.req.param('userId');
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
  const record: DailyLogRecord = {
    log_id: `dl_${crypto.randomUUID().slice(0, 12)}`,
    user_id: body.user_id,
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
  const recent = userRepo.getRecentDailyLogs(body.user_id, 10);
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
  const record: BodyMetricRecord = {
    metric_id: `bm_${crypto.randomUUID().slice(0, 12)}`,
    user_id: body.user_id,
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
  const userId = c.req.param('userId');
  return c.json({
    reports: trainingRepo.listReviewReports(userId, 15),
    metrics: trainingRepo.listBodyMetrics(userId, 20),
    sessions: trainingRepo.listWorkoutSessions(userId, { limit: 20 }),
    recent_logs: userRepo.getRecentDailyLogs(userId, 28),
  });
});

app.post('/api/reviews/:userId/generate', async (c) => {
  const userId = c.req.param('userId');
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
    const firstCit = item.resolvedCitations[0];
    const videoDemo =
      firstCit && firstCit.video_url
        ? buildVideoDemoLink({
            video_id: firstCit.video_id,
            platform: (firstCit.source_id && sourceMap.get(firstCit.source_id)?.platform) || 'douyin',
            creator_name: firstCit.creator_name || '教练',
            video_title: firstCit.video_title || item.card.title,
            url: firstCit.video_url,
            publish_date: firstCit.publish_date,
            start_ts: firstCit.start_ts,
            end_ts: firstCit.end_ts,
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
    userId: body.user_id,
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

const PORT = Number(process.env.API_PORT || 3001);
console.log(`[ApexCoach API] Listening on http://localhost:${PORT}`);
console.log(`[ApexCoach API] DB: ${DB_PATH}`);
serve({ fetch: app.fetch, port: PORT });
