import type { MacroTargets, NutritionPlanPayload, PlannedMeal } from '@apexcoach/shared';

export type BodyType = 'easy_gain' | 'balanced' | 'hard_gain';

export interface NutritionCalcInput {
  sex: 'male' | 'female';
  weight_kg: number;
  goal: 'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab';
  weekly_training_hours: number;
  body_type?: BodyType;
  rest_day_carb_reduction?: number; // e.g. 0.25, 0.33, 0.5, or 0 if very hungry
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function roundInt(n: number): number {
  return Math.round(n);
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

/**
 * 2026 gender-differentiated lifestyle fat-loss coefficients ([2026-03-20 01:28])
 * and recomp / bulking coefficients ([2025-12-09 02:26], [2026-08-25 05:42]).
 */
function selectCoefficients(input: NutritionCalcInput): { c: number; p: number; f: number } {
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

  // recomp or rehab: universal balanced baseline ([2026-08-25 05:42])
  const c = bodyType === 'easy_gain' ? 2.5 : bodyType === 'hard_gain' ? 3.5 : 3.0;
  const p = 1.6;
  const f = input.sex === 'female' ? 0.9 : 0.7;
  return { c, p, f };
}

/**
 * Deterministic 3-meal food breakdown using knowledge-pack conversion constants:
 * - Oats: 100g = 60g C, 13g P, 7g F
 * - Raw rice: 100g = 80g C (cooked ≈ raw * 2.5)
 * - Sweet potato / potato: 100g = 21g C
 * - Lean meat (chicken breast/thigh/beef): 100g raw = 23g P
 * - Whole egg (1 med): 7g P + 3.8g F
 * - Pure nuts: 100g = 60g F + 18g P
 */
function buildThreeMeals(target: MacroTargets): PlannedMeal[] {
  // Split carbs roughly: Breakfast 22%, Lunch 43% (post-workout), Dinner 35%
  const bCarbTarget = target.carbs_g * 0.22;
  const lCarbTarget = target.carbs_g * 0.43;
  const dCarbTarget = target.carbs_g * 0.35;

  const oatsG = Math.max(30, Math.min(100, roundInt((bCarbTarget / 0.6) / 5) * 5));
  const rawRiceG = Math.max(40, roundInt((lCarbTarget / 0.8) / 5) * 5);
  const cookedRiceG = roundInt(rawRiceG * 2.5);
  const sweetPotatoG = Math.max(100, roundInt((dCarbTarget / 0.21) / 10) * 10);

  // Breakfast protein & fat: eggs + oats
  const eggsCount = target.fat_g >= 55 ? 3 : 2;
  const bProtFromOatsAndEggs = oatsG * 0.13 + eggsCount * 7;
  const bFatFromOatsAndEggs = oatsG * 0.07 + eggsCount * 3.8;

  // Remaining protein split across Lunch & Dinner lean meat
  const remProt = Math.max(40, target.protein_g - bProtFromOatsAndEggs);
  const lunchMeatG = Math.max(100, roundInt(((remProt * 0.5) / 0.23) / 10) * 10);
  const dinnerMeatG = Math.max(100, roundInt(((remProt * 0.5) / 0.23) / 10) * 10);

  // Remaining fat split across cooking oils & nuts (trace ~3g fat per 100g lean meat)
  const meatTraceFat = ((lunchMeatG + dinnerMeatG) / 100) * 3;
  const remFat = Math.max(15, target.fat_g - bFatFromOatsAndEggs - meatTraceFat);
  const nutsG = remFat >= 25 ? 15 : 10;
  const nutsFat = nutsG * 0.6;
  const oilTotalG = Math.max(10, roundInt(remFat - nutsFat));
  const lunchOilG = roundInt(oilTotalG * 0.5);
  const dinnerOilG = Math.max(5, oilTotalG - lunchOilG);

  const breakfast: PlannedMeal = {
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
  };

  const lunch: PlannedMeal = {
    meal_name: '午餐 / 练后主餐（补肌糖原）',
    timing: '中午或力量训练后 1 小时内',
    items: [
      {
        food: '生米（对应熟米饭约 ' + cookedRiceG + 'g）',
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
        food: '耐高温烹调油（山茶油/牛油果油/猪牛油）',
        amount_g: lunchOilG,
        unit: 'g',
        note: '避免大豆/玉米油高温猛炒',
      },
      { food: '深色绿叶/十字花科蔬菜', amount_g: 300, unit: 'g', note: '水煮或少油快炒' },
    ],
    est_carbs_g: roundInt(rawRiceG * 0.8),
    est_protein_g: roundInt(lunchMeatG * 0.23),
    est_fat_g: roundInt(lunchOilG + (lunchMeatG / 100) * 3),
  };

  const dinner: PlannedMeal = {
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
  };

  return [breakfast, lunch, dinner];
}

export function calculateNutritionPlan(input: NutritionCalcInput): NutritionPlanPayload {
  const { c, p, f } = selectCoefficients(input);
  const training_day = buildMacroTargets(input.weight_kg, c, p, f);

  const restReduction = input.rest_day_carb_reduction ?? 0.33;
  const restC = Math.max(1.5, c * (1 - restReduction));
  const rest_day = buildMacroTargets(input.weight_kg, restC, p, f);

  const high_carb_refeed_day =
    input.goal === 'fat_loss'
      ? buildMacroTargets(input.weight_kg, 5.5, 1.1, f)
      : undefined;

  const meals = buildThreeMeals(training_day);
  const rest_day_meals = buildThreeMeals(rest_day);
  const high_carb_meals = high_carb_refeed_day
    ? buildThreeMeals(high_carb_refeed_day)
    : undefined;
  const hydration_liters: [number, number] = input.sex === 'male' ? [3.0, 4.0] : [2.0, 3.0];
  const daily_salt_g = input.sex === 'male' ? 7 : 5;

  const supplements = [
    {
      name: '一水肌酸（99.9%纯度）',
      dosage: '每日 3–5g（无需冲击期）',
      timing: '练后随碳水正餐或练前服用，每日持续不间断',
      note: '增肌/减脂期均推荐，储水在肌细胞内保代谢与神经募集',
    },
    {
      name: '电解质 / 练前补盐',
      dosage: '500ml水 + 2g食盐（出汗多可加电解质兑1–1.5L水）',
      timing: '力量训练前及练中小口啜饮',
      note: '维持渗透压防抽筋、提升泵感；练腿防低血糖可配运动饮料',
    },
  ];

  if (input.goal === 'fat_loss') {
    supplements.push({
      name: '谷氨酰胺（减脂中后期可选）',
      dosage: '5–10g/天',
      timing: '练后随蛋白粉/餐后服用',
      note: '仅在减脂中后期热量偏低、训练量较大时推荐使用',
    });
  }

  const execution_rules: Array<{ title: string; detail: string; citation?: string }> = [
    {
      title: '200g 极简分装备餐法',
      detail:
        '主食与肉类按 200g 份量提前分装，降低每日称重摩擦；坚果优先原味无添加核桃，避免油炸调味坚果。',
      citation: '[2026-08-31 00:00]',
    },
    {
      title: '戒晚间零食「三天习惯重塑法则」',
      detail:
        '想戒掉夜宵或高糖零食只需严格守住前 3 天，多巴胺吃瘾回路即会明显回落，后续执行轻松很多。',
      citation: '[2026-08-31 00:00]',
    },
    {
      title: '耐高温用油与肠脑轴抗炎',
      detail:
        '高温烹调选用山茶油、牛油果油或少量动物油，避开大豆/玉米等种子油高温氧化；日常可搭配少量高可可黑巧与发酵食物护肠道。',
      citation: '[2025-12-02 00:00]',
    },
  ];

  if (input.goal === 'recomp' || input.goal === 'fat_loss') {
    execution_rules.unshift({
      title: '「有胃气则生」与低热量高营养',
      detail:
        '餐前保持轻微规律饥饿感而非撑到胃滞，优先高营养密度原型食物；增肌减脂同步依赖训练质量、足量蛋白、深睡眠与低炎症四要素协同。',
      citation: '[2025-12-02 00:00]',
    });
    execution_rules.push({
      title: '状态不佳排查与安全红线',
      detail:
        '若长期核心募集差或莫名疲劳可尝试短期停麸质观察；普通减脂/同步期严禁模仿备赛末周的极端断水或极端低钠操作。',
      citation: '[2026-06-20 00:00]',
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
    preworkout_salt_g: 2,
    vegetables_g: [500, 800],
    supplements,
    execution_rules,
    citations: [
      '[2026-03-20 01:28]',
      '[2026-08-25 05:42]',
      '[2026-01-06 02:22]',
      '[2026-08-12 15:04]',
      '[2025-12-02 00:00]',
      '[2026-08-31 00:00]',
    ],
  };
}

export interface SodiumSaltConversion {
  sodium_mg: number;
  salt_g: number;
  light_soy_sauce_ml_equiv: number;
  dark_soy_sauce_g_equiv: number;
}

/**
 * 1g sodium = 2.5g table salt; 15ml light soy sauce ≈ 2.5g salt (1000mg sodium);
 * 20g dark soy sauce ≈ 2.65g salt ([2026-03-20 13:25], [2026-07-09 12:25]).
 */
export function convertSodiumAndSalt(input: {
  salt_g?: number;
  sodium_mg?: number;
  light_soy_sauce_ml?: number;
}): SodiumSaltConversion {
  let salt_g = 0;
  if (input.salt_g != null) {
    salt_g = input.salt_g;
  } else if (input.sodium_mg != null) {
    salt_g = (input.sodium_mg / 1000) * 2.5;
  } else if (input.light_soy_sauce_ml != null) {
    salt_g = (input.light_soy_sauce_ml / 15) * 2.5;
  }
  const sodium_mg = roundInt((salt_g / 2.5) * 1000);
  const light_soy_sauce_ml_equiv = round1((salt_g / 2.5) * 15);
  const dark_soy_sauce_g_equiv = round1((salt_g / 2.65) * 20);
  return {
    sodium_mg,
    salt_g: round1(salt_g),
    light_soy_sauce_ml_equiv,
    dark_soy_sauce_g_equiv,
  };
}

/**
 * Raw rice 100g ≈ 80g carbs; cooked rice ÷ 2.5 ≈ raw rice ([2026-09-01 06:48]).
 */
export function convertRiceCarbs(input: {
  raw_rice_g?: number;
  cooked_rice_g?: number;
  target_carbs_g?: number;
}): { raw_rice_g: number; cooked_rice_g: number; carbs_g: number } {
  if (input.target_carbs_g != null) {
    const raw = input.target_carbs_g / 0.8;
    return {
      raw_rice_g: roundInt(raw),
      cooked_rice_g: roundInt(raw * 2.5),
      carbs_g: round1(input.target_carbs_g),
    };
  }
  if (input.raw_rice_g != null) {
    return {
      raw_rice_g: roundInt(input.raw_rice_g),
      cooked_rice_g: roundInt(input.raw_rice_g * 2.5),
      carbs_g: round1(input.raw_rice_g * 0.8),
    };
  }
  const cooked = input.cooked_rice_g ?? 0;
  const raw = cooked / 2.5;
  return {
    raw_rice_g: roundInt(raw),
    cooked_rice_g: roundInt(cooked),
    carbs_g: round1(raw * 0.8),
  };
}
