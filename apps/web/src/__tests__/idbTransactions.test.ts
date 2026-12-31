import { beforeEach, describe, expect, it } from 'vitest';
import type { NutritionPlanRecord, TrainingPlanRecord, UserProfileRecord } from '@apexcoach/shared';
import {
  CHALLENGE_DAYS,
  CHALLENGE_ROUNDS,
  getChallengeProgress,
  getFatLossChallenge,
  joinFatLossChallenge,
  recordChallengeCardio,
} from '../local/fatLossChallenge';
import {
  commitProfileAndPlans,
  idbGet,
  idbGetAll,
  idbPut,
  LOCAL_USER_META_KEY,
} from '../local/idb';

const baseProfile: Omit<UserProfileRecord, 'created_at' | 'updated_at'> = {
  user_id: 'u_test',
  display_name: 'Evan',
  sex: 'male',
  age: 28,
  height_cm: 178,
  weight_kg: 75,
  body_fat_pct: null,
  goal: 'recomp',
  experience_level: 'intermediate',
  equipment: ['可调哑铃'],
  injuries: [],
  preferences: {},
};

function makeTrainingPlan(planId: string, version: number): TrainingPlanRecord {
  const now = new Date().toISOString();
  return {
    plan_id: planId,
    user_id: 'u_test',
    version,
    title: `测试训练计划 v${version}`,
    status: 'active',
    goal: 'recomp',
    split_type: '居家三分化',
    payload: {
      split_type: '居家三分化',
      target_level: 'intermediate',
      weekly_frequency: '每周 3 练',
      days: [],
      safety_guardrails: [],
      fatigue_rules: '黄灯减量',
    },
    created_at: now,
    updated_at: now,
  };
}

function makeNutritionPlan(planId: string, version: number): NutritionPlanRecord {
  const now = new Date().toISOString();
  return {
    plan_id: planId,
    user_id: 'u_test',
    version,
    title: `测试饮食方案 v${version}`,
    status: 'active',
    goal: 'recomp',
    payload: {
      weight_kg: 75,
      sex: 'male',
      goal: 'recomp',
      weekly_training_hours: 3,
      training_day: {
        calories_kcal: 2200,
        protein_g: 150,
        carbs_g: 250,
        fat_g: 60,
        carbs_per_kg: 3.3,
        protein_per_kg: 2.0,
        fat_per_kg: 0.8,
      },
      rest_day: {
        calories_kcal: 1900,
        protein_g: 150,
        carbs_g: 180,
        fat_g: 60,
        carbs_per_kg: 2.4,
        protein_per_kg: 2.0,
        fat_per_kg: 0.8,
      },
      meals: [],
      hydration_liters: [2.5, 3.0],
      hydration_cutoff: '睡前 2 小时',
      daily_salt_g: 5,
      preworkout_salt_g: 1.5,
      vegetables_g: [300, 500],
      supplements: [],
      citations: [],
    },
    created_at: now,
    updated_at: now,
  };
}

describe('IndexedDB atomic transactions & 30-day challenge', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('commits profile, training plan, and archives previous nutrition plan atomically', async () => {
    await idbPut('meta', {
      key: LOCAL_USER_META_KEY,
      value: {
        user_id: 'u_test',
        username: 'local',
        display_name: '默认用户',
        role: 'member',
        created_at: new Date().toISOString(),
        last_login_at: null,
      },
    });

    const first = await commitProfileAndPlans({
      profile: baseProfile,
      trainingPlan: makeTrainingPlan('tp_1', 1),
      nutritionPlan: makeNutritionPlan('np_1', 1),
    });
    expect(first.profile?.display_name).toBe('Evan');

    const second = await commitProfileAndPlans({
      profile: { ...baseProfile, weight_kg: 73.5 },
      trainingPlan: makeTrainingPlan('tp_2', 2),
      nutritionPlan: makeNutritionPlan('np_2', 2),
    });
    expect(second.profile?.weight_kg).toBe(73.5);

    const allNutrition = (await idbGetAll<NutritionPlanRecord>('nutrition_plans')).filter(
      (n) => n.user_id === 'u_test',
    );
    const np1 = allNutrition.find((n) => n.plan_id === 'np_1');
    const np2 = allNutrition.find((n) => n.plan_id === 'np_2');
    expect(np1?.status).toBe('archived');
    expect(np2?.status).toBe('active');
  });

  it('rolls back all writes across stores when nutrition plan saving fails', async () => {
    const uid = 'u_rollback';
    const seedProfile: Omit<UserProfileRecord, 'created_at' | 'updated_at'> = {
      ...baseProfile,
      user_id: uid,
      weight_kg: 75,
    };
    const oldTp = { ...makeTrainingPlan('tp_rb_old', 1), user_id: uid };
    const oldNp = { ...makeNutritionPlan('np_rb_old', 1), user_id: uid };

    await commitProfileAndPlans({
      profile: seedProfile,
      trainingPlan: oldTp,
      nutritionPlan: oldNp,
    });

    const brokenNp = {
      ...makeNutritionPlan('np_rb_bad', 2),
      user_id: uid,
      // Missing primary key causes IDBObjectStore.put() to throw DataError inside the tx
      plan_id: undefined as unknown as string,
    };

    await expect(
      commitProfileAndPlans({
        profile: { ...seedProfile, weight_kg: 68 },
        trainingPlan: { ...makeTrainingPlan('tp_rb_new', 2), user_id: uid },
        nutritionPlan: brokenNp,
      }),
    ).rejects.toThrow();

    // Every single store must remain intact at pre-transaction state
    const profileAfter = await idbGet<UserProfileRecord>('profiles', uid);
    expect(profileAfter?.weight_kg).toBe(75);

    const tpsAfter = (await idbGetAll<TrainingPlanRecord>('training_plans')).filter(
      (p) => p.user_id === uid,
    );
    expect(tpsAfter.map((p) => p.plan_id)).toEqual(['tp_rb_old']);

    const npsAfter = (await idbGetAll<NutritionPlanRecord>('nutrition_plans')).filter(
      (p) => p.user_id === uid,
    );
    expect(npsAfter).toHaveLength(1);
    expect(npsAfter[0]?.plan_id).toBe('np_rb_old');
    expect(npsAfter[0]?.status).toBe('active');
  });

  it('purges legacy 40-day challenge records and runs 30-day challenge with 3 rounds', async () => {
    const legacyKey = 'fat_loss_challenge_40:u_legacy';
    await idbPut('meta', {
      key: legacyKey,
      value: {
        userId: 'u_legacy',
        mode: 'cardio',
        startDate: '2026-12-25',
        planId: null,
        cardio: { '2026-12-25': 30 },
        cardioSchedule: { activity: 'stairs', weekdays: [1, 2, 3, 4, 5, 6], minutes: 30 },
      },
    });

    const beforeJoin = await getFatLossChallenge('u_legacy');
    expect(beforeJoin).toBeNull();
    expect(await idbGet('meta', legacyKey)).toBeNull();

    const joined = await joinFatLossChallenge(
      'u_legacy',
      { activity: 'stairs', weekdays: [1, 2, 3, 4, 5, 6], minutes: 30 },
      { displayName: 'Tester' },
    );
    const logged = await recordChallengeCardio(joined.enrollment, 35);
    const prog = await getChallengeProgress(logged);

    expect(CHALLENGE_DAYS).toBe(30);
    expect(CHALLENGE_ROUNDS).toBe(3);
    expect(prog.rounds).toHaveLength(3);
    expect(prog.cardioToday).toBe(35);
    expect(prog.rounds[0]?.days).toBe(1);
    expect(prog.rounds[0]?.cardio).toBe(35);
  });
});
