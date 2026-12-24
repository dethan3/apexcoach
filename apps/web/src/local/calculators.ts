import type {
  DailyLogRecord,
  FatigueAssessment,
  FatigueTrafficLight,
  MacroTargets,
  NutritionPlanPayload,
  PlannedMeal,
  ProfileSex,
  WorkoutSetRecord,
} from '@apexcoach/shared';

export type BodyType = 'easy_gain' | 'balanced' | 'hard_gain';

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function roundInt(n: number): number {
  return Math.round(n);
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function estimateOneRepMax(weightKg: number, reps: number, rpe?: number | null) {
  const safeWeight = Math.max(0, weightKg);
  const safeReps = Math.max(1, reps);
  const rir = rpe != null && rpe >= 5 && rpe <= 10 ? 10 - rpe : 0;
  const effectiveReps = safeReps + rir;
  if (effectiveReps <= 1) {
    return {
      epley_kg: round1(safeWeight),
      brzycki_kg: round1(safeWeight),
      estimated_1rm_kg: round1(safeWeight),
      effective_reps: 1,
    };
  }
  const epley = safeWeight * (1 + effectiveReps / 30);
  const brzyckiDenom = Math.max(1, 37 - Math.min(effectiveReps, 30));
  const brzycki = (safeWeight * 36) / brzyckiDenom;
  const est = effectiveReps > 15 ? epley : (epley + brzycki) / 2;
  return {
    epley_kg: round1(epley),
    brzycki_kg: round1(brzycki),
    estimated_1rm_kg: round1(est),
    effective_reps: round1(effectiveReps),
  };
}

export function calculateSessionVolume(sets: WorkoutSetRecord[]) {
  let working_sets = 0;
  let warmup_sets = 0;
  let total_tonnage_kg = 0;
  const by_exercise: Record<
    string,
    {
      exercise_name: string;
      working_sets: number;
      tonnage_kg: number;
      best_est_1rm_kg: number;
      pain_sets: number;
    }
  > = {};

  for (const s of sets) {
    if (s.is_warmup) {
      warmup_sets++;
      continue;
    }
    working_sets++;
    const tonnage = s.weight_kg * s.reps;
    total_tonnage_kg += tonnage;
    const est = estimateOneRepMax(s.weight_kg, s.reps, s.rpe).estimated_1rm_kg;
    const cur = by_exercise[s.exercise_key] ?? {
      exercise_name: s.exercise_name,
      working_sets: 0,
      tonnage_kg: 0,
      best_est_1rm_kg: 0,
      pain_sets: 0,
    };
    cur.working_sets += 1;
    cur.tonnage_kg = round1(cur.tonnage_kg + tonnage);
    cur.best_est_1rm_kg = Math.max(cur.best_est_1rm_kg, est);
    if (s.pain_flag) cur.pain_sets += 1;
    by_exercise[s.exercise_key] = cur;
  }

  return {
    working_sets,
    warmup_sets,
    total_tonnage_kg: round1(total_tonnage_kg),
    by_exercise,
  };
}

export function assessFatigue(recentLogs: DailyLogRecord[]): FatigueAssessment {
  const hrValues = recentLogs.map((l) => l.morning_hr).filter((v): v is number => v != null);
  const sleepValues = recentLogs.map((l) => l.sleep_hours).filter((v): v is number => v != null);
  const rpeValues = recentLogs.map((l) => l.rpe).filter((v): v is number => v != null);
  const gripValues = recentLogs
    .map((l) => l.grip_strength_kg)
    .filter((v): v is number => v != null);

  const morning_hr_latest = hrValues[0] ?? null;
  const morning_hr_avg = hrValues.length >= 2 ? round1(avg(hrValues.slice(0, 7))!) : morning_hr_latest;
  const morning_hr_delta =
    morning_hr_latest != null && morning_hr_avg != null
      ? round1(morning_hr_latest - morning_hr_avg)
      : null;
  const avg_sleep_hours = sleepValues.length > 0 ? round1(avg(sleepValues.slice(0, 5))!) : null;
  const avg_rpe = rpeValues.length > 0 ? round1(avg(rpeValues.slice(0, 5))!) : null;

  let grip_drop_pct: number | null = null;
  if (gripValues.length >= 2) {
    const baseline = Math.max(...gripValues.slice(0, 7));
    if (baseline > 0) {
      grip_drop_pct = round1(((baseline - gripValues[0]!) / baseline) * 100);
    }
  }

  const reasons: string[] = [];
  let score = 0;

  if (morning_hr_delta != null && morning_hr_delta >= 10) {
    score += 2;
    reasons.push(`今晨静息心率高于近期均值 +${morning_hr_delta} 次/分，提示中枢疲劳累积`);
  } else if (morning_hr_delta != null && morning_hr_delta >= 6) {
    score += 1;
    reasons.push(`晨脉略高 +${morning_hr_delta} 次/分`);
  }

  if (avg_sleep_hours != null && avg_sleep_hours < 6) {
    score += 2;
    reasons.push(`近期平均睡眠 ${avg_sleep_hours} 小时偏低，恢复受限`);
  } else if (avg_sleep_hours != null && avg_sleep_hours < 7) {
    score += 1;
    reasons.push(`近期平均睡眠 ${avg_sleep_hours} 小时略不足`);
  }

  if (grip_drop_pct != null && grip_drop_pct >= 8) {
    score += 1;
    reasons.push(`晨起握力较基线回落 ${grip_drop_pct}%`);
  }

  let light: FatigueTrafficLight = 'green';
  let headline = '恢复良好 · 正常推进';
  let recommendation = '身体状态理想，按计划推进并在复合主项守住 RPE 8。';

  if (score >= 3) {
    light = 'red';
    headline = '疲劳偏高 · 建议插休';
    recommendation = '建议今天插休恢复，早睡补觉；若坚持活动，仅做轻度拉伸或 20 分钟散步。';
  } else if (score >= 1) {
    light = 'yellow';
    headline = '轻度疲劳 · 控量稳推';
    recommendation = '可正常训练，但建议主项守住 RPE 8 不冲极限，并提前保障今晚睡眠。';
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

function buildMacroTargets(
  weightKg: number,
  cPerKg: number,
  pPerKg: number,
  fPerKg: number,
): MacroTargets {
  const carbs_g = roundInt(weightKg * cPerKg);
  const protein_g = roundInt(weightKg * pPerKg);
  const fat_g = roundInt(weightKg * fPerKg);
  const calories_kcal = roundInt(carbs_g * 4 + protein_g * 4 + fat_g * 9);
  return {
    calories_kcal,
    carbs_g,
    protein_g,
    fat_g,
    carbs_per_kg: round1(cPerKg),
    protein_per_kg: round1(pPerKg),
    fat_per_kg: round1(fPerKg),
  };
}

function selectCoefficients(input: {
  sex: 'male' | 'female';
  goal: 'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab';
  weekly_training_hours: number;
  body_type?: BodyType;
}): { c: number; p: number; f: number } {
  const hrs = Math.max(1, input.weekly_training_hours);
  const bodyType = input.body_type ?? 'balanced';

  if (input.goal === 'fat_loss') {
    if (input.sex === 'male') {
      if (hrs <= 3.5) return { c: 2.2, p: 1.4, f: 0.8 };
      if (hrs <= 5.5) return { c: 2.5, p: 1.6, f: 0.9 };
      if (hrs <= 7.5) return { c: 3.0, p: 1.7, f: 1.0 };
      return { c: 3.5, p: 1.8, f: 1.0 };
    } else {
      if (hrs <= 3.5) return { c: 2.0, p: 1.4, f: 1.0 };
      if (hrs <= 5.5) return { c: 2.2, p: 1.6, f: 1.0 };
      if (hrs <= 7.5) return { c: 2.5, p: 1.7, f: 1.1 };
      return { c: 3.0, p: 1.8, f: 1.2 };
    }
  }

  if (input.goal === 'bulking' || input.goal === 'strength') {
    let baseC = hrs <= 3.5 ? 3.5 : hrs <= 5.5 ? 4.0 : 4.8;
    if (bodyType === 'easy_gain') baseC -= 0.4;
    if (bodyType === 'hard_gain') baseC += 0.5;
    if (input.sex === 'female') baseC = Math.max(2.6, baseC - 0.5);
    const p = hrs <= 5.5 ? 1.6 : 1.8;
    const f = input.sex === 'female' ? 0.9 : 0.7;
    return { c: baseC, p, f };
  }

  const c = bodyType === 'easy_gain' ? 2.5 : bodyType === 'hard_gain' ? 3.5 : 3.0;
  const p = 1.6;
  const f = input.sex === 'female' ? 0.9 : 0.7;
  return { c, p, f };
}

function buildThreeMeals(target: MacroTargets): PlannedMeal[] {
  const bCarbTarget = target.carbs_g * 0.22;
  const lCarbTarget = target.carbs_g * 0.43;
  const dCarbTarget = target.carbs_g * 0.35;

  const oatsG = Math.max(30, Math.min(100, roundInt(bCarbTarget / 0.6 / 5) * 5));
  const rawRiceG = Math.max(40, roundInt(lCarbTarget / 0.8 / 5) * 5);
  const cookedRiceG = roundInt(rawRiceG * 2.5);
  const sweetPotatoG = Math.max(100, roundInt(dCarbTarget / 0.21 / 10) * 10);

  const eggsCount = target.fat_g >= 55 ? 3 : 2;
  const bProtFromOatsAndEggs = oatsG * 0.13 + eggsCount * 7;
  const bFatFromOatsAndEggs = oatsG * 0.07 + eggsCount * 3.8;

  const remProt = Math.max(40, target.protein_g - bProtFromOatsAndEggs);
  const lunchMeatG = Math.max(100, roundInt((remProt * 0.5) / 0.23 / 10) * 10);
  const dinnerMeatG = Math.max(100, roundInt((remProt * 0.5) / 0.23 / 10) * 10);

  const meatTraceFat = ((lunchMeatG + dinnerMeatG) / 100) * 3;
  const remFat = Math.max(15, target.fat_g - bFatFromOatsAndEggs - meatTraceFat);
  const nutsG = remFat >= 25 ? 15 : 10;
  const nutsFat = nutsG * 0.6;
  const oilTotalG = Math.max(10, roundInt(remFat - nutsFat));
  const lunchOilG = roundInt(oilTotalG * 0.5);
  const dinnerOilG = Math.max(5, oilTotalG - lunchOilG);

  return [
    {
      meal_name: '早餐（低GI启动）',
      timing: '晨起后 30–60 分钟',
      items: [
        { food: '非精细燕麦（干重）', amount_g: oatsG, unit: 'g', note: '可提前泡好冷藏降GI' },
        { food: '全蛋', amount_g: eggsCount, unit: '个', note: '约7g蛋白+3.8g脂肪/个' },
        { food: '纯坚果（无果干）', amount_g: nutsG, unit: 'g', note: '核桃/巴旦木/南瓜子' },
        { food: '蓝莓或西红柿', amount_g: 100, unit: 'g', note: '抗炎补充微营养' },
      ],
      est_carbs_g: roundInt(oatsG * 0.6),
      est_protein_g: roundInt(bProtFromOatsAndEggs + nutsG * 0.18),
      est_fat_g: roundInt(bFatFromOatsAndEggs + nutsFat),
    },
    {
      meal_name: '午餐 / 练后主餐（补肌糖原）',
      timing: '中午或力量训练后 1 小时内',
      items: [
        {
          food: `生米（对应熟米饭约 ${cookedRiceG}g）`,
          amount_g: rawRiceG,
          unit: 'g',
          note: '100g生米≈80g碳水，熟米÷2.5×0.8',
        },
        {
          food: '去皮鸡胸/鸡腿肉或鱼虾（生重）',
          amount_g: lunchMeatG,
          unit: 'g',
          note: '白肉/水产优先',
        },
        {
          food: '耐高温烹调油（山茶油/牛油果油）',
          amount_g: lunchOilG,
          unit: 'g',
          note: '避免大豆/玉米油高温猛炒',
        },
        { food: '深色绿叶/十字花科蔬菜', amount_g: 300, unit: 'g', note: '水煮或少油快炒' },
      ],
      est_carbs_g: roundInt(rawRiceG * 0.8),
      est_protein_g: roundInt(lunchMeatG * 0.23),
      est_fat_g: roundInt(lunchOilG + (lunchMeatG / 100) * 3),
    },
    {
      meal_name: '晚餐（控糖抗炎恢复）',
      timing: '睡前 3 小时左右完成',
      items: [
        {
          food: '红薯 / 紫薯 / 土豆 / 贝贝南瓜',
          amount_g: sweetPotatoG,
          unit: 'g',
          note: '约20–22%碳水，轮换防腻',
        },
        { food: '瘦牛肉（生重）', amount_g: dinnerMeatG, unit: 'g', note: '可水煮1分钟捞出淋油' },
        {
          food: '低温特级初榨橄榄油 / 亚麻籽油',
          amount_g: dinnerOilG,
          unit: 'g',
          note: '出锅淋拌，平衡Omega-3/6',
        },
        { food: '多样蔬菜 + 少量发酵食物', amount_g: 300, unit: 'g', note: '如酸奶/泡菜护肠道' },
      ],
      est_carbs_g: roundInt(sweetPotatoG * 0.21),
      est_protein_g: roundInt(dinnerMeatG * 0.23),
      est_fat_g: roundInt(dinnerOilG + (dinnerMeatG / 100) * 3),
    },
  ];
}

export function calculateNutritionPlan(input: {
  sex: ProfileSex;
  weight_kg: number;
  goal: 'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab';
  weekly_training_hours: number;
  body_type?: BodyType;
  rest_day_carb_reduction?: number;
}): NutritionPlanPayload {
  const usesSexEstimate = input.sex === 'male' || input.sex === 'female';
  let coefficients: ReturnType<typeof selectCoefficients>;
  if (input.sex === 'male' || input.sex === 'female') {
    coefficients = selectCoefficients({ ...input, sex: input.sex });
  } else {
    const male = selectCoefficients({ ...input, sex: 'male' });
    const female = selectCoefficients({ ...input, sex: 'female' });
    coefficients = {
      c: (male.c + female.c) / 2,
      p: (male.p + female.p) / 2,
      f: (male.f + female.f) / 2,
    };
  }
  const { c, p, f } = coefficients;
  const training_day = buildMacroTargets(input.weight_kg, c, p, f);
  const restReduction = input.rest_day_carb_reduction ?? 0.33;
  const restC = Math.max(1.5, c * (1 - restReduction));
  const rest_day = buildMacroTargets(input.weight_kg, restC, p, f);
  const high_carb_refeed_day =
    input.goal === 'fat_loss' ? buildMacroTargets(input.weight_kg, 5.5, 1.1, f) : undefined;

  const meals = buildThreeMeals(training_day);
  const rest_day_meals = buildThreeMeals(rest_day);
  const high_carb_meals = high_carb_refeed_day ? buildThreeMeals(high_carb_refeed_day) : undefined;

  const hydration_liters: [number, number] | null =
    input.sex === 'male' ? [3.0, 4.0] : input.sex === 'female' ? [2.0, 3.0] : null;
  const daily_salt_g = input.sex === 'male' ? 7 : input.sex === 'female' ? 5 : null;

  const supplements = [
    {
      name: '一水肌酸（99.9%纯度）',
      dosage: '每日 3–5g（无需冲击期）',
      timing: '练后随碳水正餐或练前服用，每日持续不间断',
      note: '增肌/减脂期均推荐，储水在肌细胞内保代谢与神经募集',
    },
  ];

  if (usesSexEstimate) {
    supplements.push({
      name: '电解质 / 练前补盐',
      dosage: '500ml水 + 2g食盐（出汗多可加电解质兑1–1.5L水）',
      timing: '力量训练前及练中小口啜饮',
      note: '维持渗透压防抽筋、提升泵感；练腿防低血糖可配运动饮料',
    });
  }

  if (input.goal === 'fat_loss') {
    supplements.push({
      name: '谷氨酰胺（减脂中后期可选）',
      dosage: '5–10g/天',
      timing: '练后随蛋白粉/餐后服用',
      note: '仅在减脂中后期热量偏低、训练量较大时推荐使用',
    });
  }

  const execution_rules: Array<{ title: string; detail: string }> = [
    {
      title: '200g 极简分装备餐法',
      detail: '主食与肉类按 200g 份量提前分装，降低每日称重摩擦；坚果优先原味无添加核桃。',
    },
    {
      title: '戒晚间零食「三天习惯重塑法则」',
      detail: '想戒掉夜宵或高糖零食只需严格守住前 3 天，多巴胺吃瘾回路即会明显回落。',
    },
    {
      title: '耐高温用油与抗炎',
      detail: '高温烹调选用山茶油或牛油果油，避开大豆/玉米油高温氧化；日常搭配发酵食物护肠道。',
    },
  ];

  if (input.goal === 'recomp' || input.goal === 'fat_loss') {
    execution_rules.unshift({
      title: '「有胃气则生」与低热量高营养',
      detail: '餐前保持轻微规律饥饿感而非撑到胃滞，优先高营养密度原型食物。',
    });
  }

  return {
    weight_kg: round1(input.weight_kg),
    sex: input.sex,
    goal: input.goal,
    weekly_training_hours: input.weekly_training_hours,
    training_day,
    rest_day,
    high_carb_refeed_day,
    meals,
    rest_day_meals,
    high_carb_meals,
    hydration_liters,
    hydration_cutoff: '20:00 前饮毕（避免起夜打断深睡眠）',
    daily_salt_g,
    preworkout_salt_g: usesSexEstimate ? 2 : null,
    vegetables_g: [500, 800],
    supplements,
    execution_rules,
    citations: [],
  };
}

export function convertSodiumAndSalt(input: {
  salt_g?: number;
  sodium_mg?: number;
  light_soy_sauce_ml?: number;
}) {
  let sodiumMg = 0;
  if (input.sodium_mg != null) sodiumMg = input.sodium_mg;
  else if (input.salt_g != null) sodiumMg = (input.salt_g / 2.5) * 1000;
  else if (input.light_soy_sauce_ml != null) sodiumMg = (input.light_soy_sauce_ml / 15) * 1000;
  const saltG = (sodiumMg / 1000) * 2.5;
  return {
    sodium_mg: roundInt(sodiumMg),
    salt_g: round1(saltG),
    light_soy_sauce_ml_equiv: round1((sodiumMg / 1000) * 15),
    dark_soy_sauce_g_equiv: round1((saltG / 2.65) * 20),
  };
}

export function convertRiceCarbs(input: { raw_rice_g?: number; cooked_rice_g?: number }) {
  const rawG = input.raw_rice_g != null ? input.raw_rice_g : (input.cooked_rice_g ?? 0) / 2.5;
  const cookedG = input.cooked_rice_g != null ? input.cooked_rice_g : rawG * 2.5;
  const carbsG = rawG * 0.8;
  return {
    raw_rice_g: round1(rawG),
    cooked_rice_g: round1(cookedG),
    carbs_g: round1(carbsG),
  };
}
