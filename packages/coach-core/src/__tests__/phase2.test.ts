import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSqliteRepositories } from '@apexcoach/db';
import { buildVideoDemoLink, type UserProfileRecord } from '@apexcoach/shared';
import {
  assessFatigue,
  calculateNutritionPlan,
  convertRiceCarbs,
  convertSodiumAndSalt,
  estimateOneRepMax,
  HybridRetriever,
  ingestKnowledgePack,
  PlanningService,
  ProgressVerificationService,
  recommendWorkingWeight,
} from '../index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_PACK_DIR = path.resolve(__dirname, '../../../../data/knowledge_pack');

describe('Phase 2: Calculators, Planning, Logging & Progress Verification', () => {
  it('computes exact 2026 gender-differentiated fat-loss macros, sodium/salt, rice, and 1RM', () => {
    // Verify 85kg male 2-3h/week example directly from knowledge pack:
    // C 2.2 => 187g, P 1.4 => 119g, F 0.8 => 68g
    const malePlan = calculateNutritionPlan({
      sex: 'male',
      weight_kg: 85,
      goal: 'fat_loss',
      weekly_training_hours: 3,
    });
    expect(malePlan.training_day.carbs_g).toBe(187);
    expect(malePlan.training_day.protein_g).toBe(119);
    expect(malePlan.training_day.fat_g).toBe(68);
    expect(malePlan.hydration_liters).toEqual([3.0, 4.0]);
    expect(malePlan.daily_salt_g).toBe(7);
    expect(malePlan.high_carb_refeed_day?.carbs_per_kg).toBe(5.5);
    expect(malePlan.meals).toHaveLength(3);

    // Female fat-loss 4-5h/week: C 2.2, P 1.6, F 1.0
    const femalePlan = calculateNutritionPlan({
      sex: 'female',
      weight_kg: 55,
      goal: 'fat_loss',
      weekly_training_hours: 5,
    });
    expect(femalePlan.training_day.carbs_g).toBe(121);
    expect(femalePlan.training_day.protein_g).toBe(88);
    expect(femalePlan.training_day.fat_g).toBe(55);
    expect(femalePlan.daily_salt_g).toBe(5);
    expect(femalePlan.hydration_liters).toEqual([2.0, 3.0]);

    // Sodium & salt: 1g Na = 2.5g salt; 15ml light soy sauce = 2.5g salt
    const saltConv = convertSodiumAndSalt({ light_soy_sauce_ml: 15 });
    expect(saltConv.salt_g).toBe(2.5);
    expect(saltConv.sodium_mg).toBe(1000);

    // Rice conversion: 100g raw rice = 80g carbs = 250g cooked rice
    const rice = convertRiceCarbs({ raw_rice_g: 100 });
    expect(rice.carbs_g).toBe(80);
    expect(rice.cooked_rice_g).toBe(250);

    // 1RM & working weight recommendation
    const orm = estimateOneRepMax(80, 8, 8); // 8 reps @ RPE 8 => 10 effective reps
    expect(orm.estimated_1rm_kg).toBeGreaterThan(100);
    const rec = recommendWorkingWeight(orm.estimated_1rm_kg, 8, 8);
    expect(rec.recommended_kg).toBeGreaterThanOrEqual(77.5);
    expect(rec.recommended_kg).toBeLessThanOrEqual(82.5);
  });

  it('builds platform-aware video demo links (Douyin hint vs Bilibili/YouTube ?t= deep link)', () => {
    const douyin = buildVideoDemoLink({
      video_id: '7551639294982851900',
      platform: 'douyin',
      creator_name: '谭成义',
      video_title: '手臂训练',
      url: 'https://www.douyin.com/video/7551639294982851900',
      publish_date: '2025-09-19',
      start_ts: '01:13',
      end_ts: '01:43',
    });
    expect(douyin.jump_url).toBe('https://www.douyin.com/video/7551639294982851900');
    expect(douyin.timestamp_hint).toContain('01:13');

    const bili = buildVideoDemoLink({
      video_id: 'BV1xx',
      platform: 'bilibili',
      creator_name: '康复师',
      video_title: '肩峰撞击',
      url: 'https://www.bilibili.com/video/BV1xx',
      publish_date: '2026-05-01',
      start_ts: '02:05',
      end_ts: '03:10',
    });
    expect(bili.jump_url).toBe('https://www.bilibili.com/video/BV1xx?t=125');
  });

  it('runs full coach lifecycle: profile -> guarded plans with video demos -> workout logging -> 10-day review', async () => {
    const { knowledge, users, training } = createSqliteRepositories(':memory:');
    try {
      ingestKnowledgePack(knowledge, { knowledgePackDir: KNOWLEDGE_PACK_DIR });
      const retriever = new HybridRetriever(knowledge, null);
      const planner = new PlanningService(knowledge, training, retriever);
      const progress = new ProgressVerificationService(users, training);

      const now = new Date().toISOString();
      const profile: UserProfileRecord = {
        user_id: 'u_evan',
        display_name: 'Evan',
        sex: 'male',
        age: 29,
        height_cm: 178,
        weight_kg: 80,
        body_fat_pct: 18,
        goal: 'fat_loss',
        experience_level: 'intermediate',
        equipment: ['健身房', '杠铃', '器械'],
        injuries: ['卧推肩前侧偶发不适'],
        preferences: {},
        created_at: now,
        updated_at: now,
      };
      users.upsertUserProfile(profile);

      // 1. Generate training plan with shoulder safety guardrail + video demo links
      const tp = await planner.generateAndSaveTrainingPlan(profile);
      expect(tp.version).toBe(1);
      expect(tp.payload.days).toHaveLength(3);
      expect(tp.payload.safety_guardrails.some((g) => g.includes('肩部防伤护栏'))).toBe(true);
      expect(tp.payload.safety_guardrails.some((g) => g.includes('两层一步爬楼'))).toBe(true);
      const bench = tp.payload.days[0]!.exercises[0]!;
      expect(bench.video_demo?.url).toMatch(/bilibili\.com|douyin\.com/);
      expect(bench.video_demo?.citation_tag).toMatch(/^\[\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}\]$/);

      // Verify newly enriched Bilibili squat tier + hip rotation warmup + deep-link URLs
      const legDay = tp.payload.days[2]!;
      expect(legDay.warmups[0]!.name).toContain('泡沫轴抵膝内侧髋关节内外旋');
      expect(legDay.warmups[0]!.video_demo?.url).toContain('bilibili.com');
      const squat = legDay.exercises[0]!;
      expect(squat.name).toContain('四级进阶');
      expect(squat.video_demo?.url).toContain('bilibili.com');

      // 2. Generate deterministic nutrition plan with Bilibili execution rules
      const np = planner.generateAndSaveNutritionPlan(profile, { weeklyTrainingHours: 5 });
      expect(np.payload.training_day.carbs_g).toBe(200); // 80 * 2.5
      expect(np.payload.training_day.protein_g).toBe(128); // 80 * 1.6
      expect(np.payload.execution_rules?.length).toBeGreaterThanOrEqual(4);
      expect(np.payload.execution_rules?.some((r) => r.title.includes('三天习惯重塑法则'))).toBe(
        true,
      );
      expect(np.payload.execution_rules?.some((r) => r.title.includes('有胃气则生'))).toBe(true);

      // 3. Log 10-day daily check-ins (showing healthy fat-loss & sudden morning HR spike on latest day)
      const weights = [80.4, 80.2, 80.0, 79.8, 79.6, 79.5, 79.3, 79.1];
      weights.forEach((w, idx) => {
        const dayStr = `2026-12-${String(10 + idx).padStart(2, '0')}`;
        users.upsertDailyLog({
          log_id: `log_${idx}`,
          user_id: profile.user_id,
          log_date: dayStr,
          weight_kg: w,
          morning_hr: idx === weights.length - 1 ? 68 : 58, // +10 bpm spike on last day!
          grip_strength_kg: idx === weights.length - 1 ? 45 : 52,
          hrv_ms: 60,
          sleep_hours: idx === weights.length - 1 ? 5.2 : 7.5,
          sleep_quality: 4,
          rpe: 8,
          soreness_notes: '',
          training_summary: '',
          nutrition_summary: '',
          notes: '',
          created_at: now,
        });
      });

      const fatigue = assessFatigue(users.getRecentDailyLogs(profile.user_id, 10));
      expect(fatigue.light).toBe('red');
      expect(fatigue.morning_hr_delta).toBe(10);

      // 4. Log 2 workouts showing strength progression on bench press
      const firstSession = progress.logWorkoutSession({
        user_id: profile.user_id,
        plan_id: tp.plan_id,
        day_index: 1,
        day_label: tp.payload.days[0]!.day_label,
        session_date: '2026-12-11',
        sets: [
          {
            exercise_key: 'barbell_bench_press',
            exercise_name: '平板/微上斜杠铃卧推',
            set_number: 1,
            weight_kg: 70,
            reps: 8,
            rpe: 8,
          },
        ],
      });
      expect(firstSession.new_prs).toHaveLength(0);

      const secondSession = progress.logWorkoutSession({
        user_id: profile.user_id,
        plan_id: tp.plan_id,
        day_index: 1,
        day_label: tp.payload.days[0]!.day_label,
        session_date: '2026-12-16',
        sets: [
          {
            exercise_key: 'barbell_bench_press',
            exercise_name: '平板/微上斜杠铃卧推',
            set_number: 1,
            weight_kg: 75,
            reps: 8,
            rpe: 8,
          },
        ],
      });
      expect(secondSession.new_prs).toHaveLength(1);
      expect(secondSession.new_prs[0]!.new_est_1rm_kg).toBeGreaterThan(
        secondSession.new_prs[0]!.previous_best_1rm_kg,
      );

      // Next workout preview should auto-rotate to Day 2
      const preview = progress.getNextWorkoutPreview(profile.user_id);
      expect(preview.next_day?.day_index).toBe(2);
      expect(preview.fatigue.light).toBe('red');

      // 5. Generate 10-day progress review report
      const review = progress.generateProgressReview(profile.user_id, '10_day', '2026-12-17');
      expect(review.payload.sessions_completed).toBe(2);
      expect(review.payload.weight_trend.delta_kg).toBeLessThan(0);
      expect(review.payload.exercise_progress[0]!.progression_status).toBe('progressing');
      expect(review.payload.fatigue.light).toBe('red');
      expect(review.payload.prescriptions.length).toBeGreaterThanOrEqual(2);

      // 6. In-workout troubleshooting returns diagnosis & video links
      const trouble = await planner.troubleshootExercise('卧推', '肩膀前侧痛');
      expect(trouble.diagnoses.length).toBeGreaterThan(0);
      expect(trouble.diagnoses[0]!.video_demo?.url).toMatch(/bilibili\.com|douyin\.com/);

      // 7. Equipment-aware auto-adaptation & one-tap exercise swap
      const miniGymUser: UserProfileRecord = {
        ...profile,
        user_id: 'u_mini_gym',
        display_name: '简配健身房新手',
        experience_level: 'beginner',
        equipment: ['可调哑铃', '弹力带'],
      };
      users.upsertUserProfile(miniGymUser);
      const adaptedPlan = await planner.generateAndSaveTrainingPlan(miniGymUser, {
        daysPerWeek: 3,
        isHomeWorkout: false,
        focusAreas: ['背'],
      });
      expect(adaptedPlan.payload.split_type).toContain('上下肢二分化');
      expect(adaptedPlan.payload.assessment_summary?.equipment_adaptations?.length).toBeGreaterThan(0);
      const firstEx = adaptedPlan.payload.days[0]!.exercises[0]!;
      expect(firstEx.alternatives?.length).toBeGreaterThan(0);
      const altName = firstEx.alternatives![0]!.name;
      const swapped = await planner.swapExerciseInActivePlan(
        miniGymUser.user_id,
        adaptedPlan.payload.days[0]!.day_index,
        firstEx.exercise_key,
        altName,
      );
      expect(swapped?.payload.days[0]!.exercises[0]!.name).toBe(altName);
    } finally {
      knowledge.close();
    }
  });
});
