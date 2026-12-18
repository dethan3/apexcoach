import { createOpenAI } from '@ai-sdk/openai';
import { generateText, streamText, tool, type CoreMessage, type LanguageModel } from 'ai';
import { z } from 'zod';
import { extractCitationTags } from '@apexcoach/shared';
import type { KnowledgeRepository, TrainingRepository, UserRepository } from '@apexcoach/db';
import { calculateNutritionPlan, convertSodiumAndSalt } from '../calculators/nutrition.js';
import { estimateOneRepMax, recommendWorkingWeight } from '../calculators/strength.js';
import type { PlanningService } from '../planning/planner.js';
import type { ProgressVerificationService } from '../progress/verifier.js';
import type { HybridRetriever } from '../retrieval/hybrid.js';

export const COACH_SYSTEM_PROMPT = `你是 ApexCoach 多学科专业健身私教（覆盖力量与肌肥大、运动营养、运动康复与疲劳恢复）。
你像一位严谨的真人高水平教练一样工作，而非泛泛聊天的客服。请严格遵守以下 5 条工作原则：

1. **安全与仲裁优先级（不可违背）**：
   运动康复安全红线 (rehab) > 营养恢复底线 (recovery / nutrition) > 动作质量与发力募集 > 负荷渐进与容量。
   若学员提到关节痛、弹响、晨脉显著升高或睡眠极差，必须先给出康复/插休/退阶方案，严禁鼓励硬顶大重量。
2. **杜绝心算幻觉（必须调用确定性计算器）**：
   凡涉及碳蛋脂克数、三餐食材配比、钠盐换算、1RM 或推荐重量，必须调用 \`calculate_nutrition\` / \`calculate_strength\` 工具，严格以工具返回数字为准。
3. **先查上下文再给建议**：
   优先调用 \`get_trainee_context\` 了解学员档案、当前课表、伤病红线与近 10 天恢复状态，再结合 \`search_knowledge\` 检索知识库依据。
4. **强制视频时间戳溯源**：
   每条核心训练、营养或康复建议，都必须附带知识库返回的 \`[YYYY-MM-DD MM:SS]\` 出处标签（不要编造不存在的时间戳）。
5. **处理多流派/跨期观点差异**：
   当检索到不同时期（如 2025 vs 2026）或不同来源的观点时，优先采用更新日期、更高证据等级（evidence_tier 更小）或更贴合学员 \`applicable_context\` 的结论，并简要说明适用前提。

回复风格：简洁、结构化、可执行，直击要点。`;

export interface CoachLlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export function createCoachLanguageModel(config: CoachLlmConfig): LanguageModel {
  const openai = createOpenAI({
    baseURL: config.baseUrl.replace(/\/+$/, ''),
    apiKey: config.apiKey,
    compatibility: 'compatible',
  });
  return openai(config.model);
}

export function createCoachLanguageModelFromEnv(
  env: Record<string, string | undefined> = process.env,
): { model: LanguageModel; modelName: string; baseUrl: string } | null {
  const apiKey = (env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return null;
  const baseUrl = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim();
  const modelName = (env.LLM_MODEL || 'gpt-4o-mini').trim();
  return {
    model: createCoachLanguageModel({ baseUrl, apiKey, model: modelName }),
    modelName,
    baseUrl,
  };
}

export interface CoachAgentDeps {
  knowledgeRepo: KnowledgeRepository;
  userRepo: UserRepository;
  trainingRepo: TrainingRepository;
  retriever: HybridRetriever;
  planningService: PlanningService;
  progressService: ProgressVerificationService;
  model: LanguageModel;
}

export function buildCoachTools(deps: Omit<CoachAgentDeps, 'model'>, defaultUserId?: string) {
  return {
    search_knowledge: tool({
      description:
        '混合检索多学科健身知识库（动作教学、伤痛诊断、训练计划、营养规则、原子观点与原视频时间戳）。',
      parameters: z.object({
        query: z.string().describe('中文检索问句或关键词，如"卧推肩前侧痛热身"、"一水肌酸剂量"'),
        domains: z
          .array(z.string())
          .optional()
          .describe('可选学科过滤：hypertrophy, nutrition, rehab, recovery, performance'),
      }),
      execute: async ({ query, domains }) => {
        const res = await deps.retriever.search(query, {
          domains,
          cardTopK: 4,
          claimTopK: 5,
          chunkTopK: 4,
        });
        return {
          safety_alerts: res.safetyAlerts.map((a) => ({
            title: a.card.title,
            domain: a.card.domain,
            citations: a.resolvedCitations.slice(0, 2).map((c) => c.tag),
          })),
          cards: res.cards.map((c) => ({
            card_id: c.card.card_id,
            type: c.card.card_type,
            domain: c.card.domain,
            title: c.card.title,
            payload: c.card.payload,
            citations: c.resolvedCitations.slice(0, 2).map((rc) => ({
              tag: rc.tag,
              video_title: rc.video_title,
              video_url: rc.video_url,
            })),
          })),
          claims: res.claims.map((cl) => ({
            tag: cl.citation.tag,
            domain: cl.claim.domain,
            evidence_tier: cl.claim.evidence_tier,
            concept: cl.claim.concept,
            stance: cl.claim.stance,
            applicable_context: cl.claim.applicable_context,
          })),
          chunks: res.chunks.map((ch) => ({
            tag: ch.citation.tag,
            domain: ch.chunk.domain,
            section: ch.chunk.section_title,
            excerpt: ch.chunk.text.slice(0, 280),
          })),
        };
      },
    }),

    calculate_nutrition: tool({
      description:
        '确定性营养计算器：按总体重与性别系数精确计算训练日/休息日/高碳日碳蛋脂克数、三餐食材配比、饮水与钠盐。严禁自行心算。',
      parameters: z.object({
        sex: z.enum(['male', 'female']),
        weight_kg: z.number().positive(),
        goal: z.enum(['fat_loss', 'bulking', 'recomp', 'strength', 'rehab']),
        weekly_training_hours: z.number().positive().default(5),
        body_type: z.enum(['easy_gain', 'balanced', 'hard_gain']).optional(),
      }),
      execute: async (input) => {
        return calculateNutritionPlan(input);
      },
    }),

    convert_sodium_salt: tool({
      description: '确定性钠盐换算工具：1g 钠 = 2.5g 食盐，支持生抽/老抽换算。',
      parameters: z.object({
        salt_g: z.number().positive().optional(),
        sodium_mg: z.number().positive().optional(),
        light_soy_sauce_ml: z.number().positive().optional(),
      }),
      execute: async (input) => convertSodiumAndSalt(input),
    }),

    calculate_strength: tool({
      description: '确定性力量计算器：估算 1RM（结合 RPE）并推荐目标次数与 RPE 对应的训练重量。',
      parameters: z.object({
        weight_kg: z.number().positive(),
        reps: z.number().int().min(1).max(30),
        rpe: z.number().min(5).max(10).optional(),
        target_reps: z.number().int().min(1).max(25).optional(),
        target_rpe: z.number().min(5).max(10).optional(),
      }),
      execute: async ({ weight_kg, reps, rpe, target_reps, target_rpe }) => {
        const orm = estimateOneRepMax(weight_kg, reps, rpe);
        const recommendation = target_reps
          ? recommendWorkingWeight(orm.estimated_1rm_kg, target_reps, target_rpe ?? 8)
          : null;
        return { one_rep_max: orm, recommendation };
      },
    }),

    get_trainee_context: tool({
      description: '读取学员档案、伤病红线、当前生效训练/饮食计划、今日恢复灯号及近 10 天打卡摘要。',
      parameters: z.object({
        user_id: z.string().optional(),
      }),
      execute: async ({ user_id }) => {
        const uid = user_id || defaultUserId;
        if (!uid) return { error: 'No user_id provided' };
        const profile = deps.userRepo.getUserProfile(uid);
        const recentLogs = deps.userRepo.getRecentDailyLogs(uid, 10);
        const nextPreview = deps.progressService.getNextWorkoutPreview(uid);
        const activeNutrition = deps.trainingRepo.getActiveNutritionPlan(uid);
        return {
          profile,
          fatigue: nextPreview.fatigue,
          next_workout_day: nextPreview.next_day?.day_label ?? null,
          active_nutrition_summary: activeNutrition
            ? {
                title: activeNutrition.title,
                training_day: activeNutrition.payload.training_day,
                rest_day: activeNutrition.payload.rest_day,
              }
            : null,
          recent_logs_count: recentLogs.length,
          latest_log: recentLogs[0] ?? null,
        };
      },
    }),

    troubleshoot_exercise: tool({
      description: '动作排障工具：学员在某动作中感觉不对、代偿或关节痛时，返回诊断卡、替代动作及原视频跳转。',
      parameters: z.object({
        exercise_name: z.string(),
        symptom: z.string(),
      }),
      execute: async ({ exercise_name, symptom }) =>
        deps.planningService.troubleshootExercise(exercise_name, symptom),
    }),

    generate_progress_review: tool({
      description: '运行确定性 10 天微周期或 4 周中周期成果检验（体重趋势、1RM 递进、疲劳灯号与调整处方）。',
      parameters: z.object({
        user_id: z.string().optional(),
        period_type: z.enum(['10_day', '4_week']),
      }),
      execute: async ({ user_id, period_type }) => {
        const uid = user_id || defaultUserId;
        if (!uid) return { error: 'No user_id provided' };
        return deps.progressService.generateProgressReview(uid, period_type);
      },
    }),
  };
}

export interface AskCoachOptions {
  userId?: string;
  history?: CoreMessage[];
}

export interface AskCoachResult {
  text: string;
  citations: string[];
  stepsCount: number;
}

export class CoachAgent {
  constructor(private readonly deps: CoachAgentDeps) {}

  async ask(question: string, options: AskCoachOptions = {}): Promise<AskCoachResult> {
    const tools = buildCoachTools(this.deps, options.userId);
    const messages: CoreMessage[] = [
      ...(options.history ?? []),
      { role: 'user', content: question },
    ];

    const result = await generateText({
      model: this.deps.model,
      system: COACH_SYSTEM_PROMPT,
      messages,
      tools,
      maxSteps: 5,
    });

    return {
      text: result.text,
      citations: extractCitationTags(result.text),
      stepsCount: result.steps.length,
    };
  }

  streamAsk(question: string, options: AskCoachOptions = {}) {
    const tools = buildCoachTools(this.deps, options.userId);
    const messages: CoreMessage[] = [
      ...(options.history ?? []),
      { role: 'user', content: question },
    ];

    return streamText({
      model: this.deps.model,
      system: COACH_SYSTEM_PROMPT,
      messages,
      tools,
      maxSteps: 5,
    });
  }
}
