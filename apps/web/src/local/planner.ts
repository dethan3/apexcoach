import type {
  KnowledgeCardRecord,
  NutritionPlanRecord,
  PlannedExercise,
  PlannedTrainingDay,
  TrainingPlanPayload,
  TrainingPlanRecord,
  UserProfileRecord,
  WarmupItem,
} from '@apexcoach/shared';
import { calculateNutritionPlan, type BodyType } from './calculators';
import { searchStaticKnowledge } from './knowledge';

interface EquipmentCaps {
  hasBarbell: boolean;
  hasCable: boolean;
  hasDumbbell: boolean;
  hasBand: boolean;
  isBodyweightOnly: boolean;
}

interface SwapCandidate {
  name: string;
  search_query: string;
  req: 'barbell' | 'cable' | 'dumbbell' | 'band' | 'bodyweight';
  reason: string;
  cues: string[];
}

interface ExerciseBlueprint {
  exercise_key: string;
  name: string;
  search_query: string;
  target_muscle: string;
  sets: number;
  rep_range: string;
  target_rpe: string;
  rest_sec: number;
  progression_rule: string;
  fallback_cues: string[];
}

function uid(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${raw}`;
}

export function defaultTrainingWeekdays(daysPerWeek: number): number[] {
  if (daysPerWeek <= 2) return [1, 4];
  if (daysPerWeek === 3) return [1, 3, 5];
  if (daysPerWeek === 4) return [1, 2, 4, 5];
  if (daysPerWeek === 5) return [1, 2, 3, 5, 6];
  return [1, 2, 3, 4, 5, 6];
}

function parseEquipmentCaps(equipment: string[]): EquipmentCaps {
  if (!equipment || equipment.length === 0) {
    return { hasBarbell: true, hasCable: true, hasDumbbell: true, hasBand: true, isBodyweightOnly: false };
  }
  const text = equipment.join(' ');
  const hasFullGym = /健身房|杠铃|器械|gym/i.test(text);
  const hasBarbell = /杠铃|健身房杠铃|gym/i.test(text);
  const hasCable = /龙门架|绳索|固定器械|健身房|gym/i.test(text);
  const hasDumbbell = /哑铃|健身房|gym/i.test(text) || hasFullGym;
  const hasBand = /弹力带|阻力带/i.test(text);
  const isBodyweightOnly = !hasBarbell && !hasCable && !hasDumbbell && !hasBand;
  return { hasBarbell, hasCable, hasDumbbell, hasBand, isBodyweightOnly };
}

function canUseReq(req: SwapCandidate['req'], caps: EquipmentCaps): boolean {
  if (req === 'bodyweight') return true;
  if (req === 'barbell') return caps.hasBarbell;
  if (req === 'cable') return caps.hasCable;
  if (req === 'dumbbell') return caps.hasDumbbell;
  if (req === 'band') return caps.hasBand;
  return true;
}

function getExerciseReq(ex: ExerciseBlueprint): SwapCandidate['req'] {
  const n = ex.name;
  if (/龙门架|绳索|高位下拉|钢线|面拉/.test(n)) return 'cable';
  if (/杠铃|颈前深蹲|颈后深蹲|泽奇蹲/.test(n)) return 'barbell';
  if (/哑铃/.test(n)) return 'dumbbell';
  if (/弹力带/.test(n)) return 'band';
  return 'bodyweight';
}

const SWAP_LIBRARY: Record<string, SwapCandidate[]> = {
  barbell_bench_press: [
    {
      name: '上斜/平板哑铃卧推',
      search_query: '上斜卧推 哑铃 胸',
      req: 'dumbbell',
      reason: '无杠铃架或肩部更友好时的首选平替',
      cues: ['双哑铃微内旋轨迹推起', '底部充分拉伸不耸肩', '下放可控、推起果断'],
    },
    {
      name: '标准/上斜俯卧撑',
      search_query: '居家俯卧撑 胸',
      req: 'bodyweight',
      reason: '无需器械，随时可练的闭链推胸平替',
      cues: ['1.3倍肩宽、约45°收肘', '全程核心收紧不塌腰', '下放慢、推起顶峰夹胸'],
    },
  ],
  incline_dumbbell_press: [
    {
      name: '地板哑铃卧推',
      search_query: '地板哑铃卧推 居家胸',
      req: 'dumbbell',
      reason: '无上斜凳时的安全护肩平替',
      cues: ['大臂触地轻停即推起', '肩关节行程更安全'],
    },
    {
      name: '下斜/标准俯卧撑',
      search_query: '居家俯卧撑 胸',
      req: 'bodyweight',
      reason: '徒手推胸平替',
      cues: ['抬高双脚可侧重上胸', '核心锁定不塌腰'],
    },
  ],
  lat_pulldown: [
    {
      name: '俯身单臂哑铃划船',
      search_query: '俯身哑铃划船 背阔肌',
      req: 'dumbbell',
      reason: '无龙门架或器械排队时的经典背阔肌平替',
      cues: ['一手撑稳，肘部贴身向髋后拉', '沉肩启动，不靠扭腰借力'],
    },
    {
      name: '弹力带高位沉肩下拉',
      search_query: '高位下拉 背阔肌 弹力带',
      req: 'band',
      reason: '无龙门架时的弹力带下拉平替',
      cues: ['先沉肩锁住背阔再屈肘下拉', '顶峰停顿1秒感受夹背'],
    },
    {
      name: '辅助引体向上 / 澳洲仰卧划船',
      search_query: '高位下拉 背部 激活',
      req: 'bodyweight',
      reason: '徒手/单杠练背平替',
      cues: ['挺胸迎向横杠，避免耸肩代偿'],
    },
  ],
  seated_cable_row: [
    {
      name: '俯身单臂哑铃划船',
      search_query: '俯身哑铃划船 背阔肌',
      req: 'dumbbell',
      reason: '无绳索划船机时的最佳单侧练背平替',
      cues: ['保持脊柱中立，肘部向髋后拉', '控制离心下放'],
    },
    {
      name: '坐姿弹力带水平划船',
      search_query: '坐姿绳索划船 背阔肌',
      req: 'band',
      reason: '居家弹力带水平拉平替',
      cues: ['弹力带绕脚底，挺胸向肚脐方向拉'],
    },
    {
      name: '俯卧超人背阔后缩（徒手）',
      search_query: '背部 激活 控制',
      req: 'bodyweight',
      reason: '零器械背部激活平替',
      cues: ['俯卧抬胸，双肘向后夹紧背阔肌'],
    },
  ],
  front_squat: [
    {
      name: '高脚杯深蹲（哑铃前置）',
      search_query: '深蹲四级能力进阶 泽奇蹲 足弓',
      req: 'dumbbell',
      reason: '无深蹲架或新手入门的首选深蹲平替',
      cues: ['双手捧哑铃于胸前，躯干自然直立', '全脚掌稳踩地面维持足弓'],
    },
    {
      name: '扶稳保加利亚单腿蹲 / 徒手深蹲',
      search_query: '保加利亚蹲 臀腿 单腿',
      req: 'bodyweight',
      reason: '零器械也能充分刺激臀腿的平替',
      cues: ['重心落稳前脚掌中后部', '膝盖顺脚尖方向不内扣'],
    },
  ],
  romanian_deadlift: [
    {
      name: '哑铃罗马尼亚硬拉',
      search_query: '罗马尼亚硬拉 髋铰链 腘绳肌',
      req: 'dumbbell',
      reason: '无杠铃时的后侧链首选平替',
      cues: ['哑铃贴大腿下滑，屁股向后推', '背部挺直，感受大腿后侧牵拉即起身'],
    },
    {
      name: '单腿臀桥 / 弹力带髋铰链',
      search_query: '臀部 后侧链 髋铰链',
      req: 'bodyweight',
      reason: '零器械后侧链强化平替',
      cues: ['脚跟蹬地抬臀，顶部夹紧臀大肌不顶腰'],
    },
  ],
  dumbbell_lateral_raise: [
    {
      name: '弹力带侧平举',
      search_query: '哑铃侧平举 三角肌中束',
      req: 'band',
      reason: '无哑铃时的肩中束平替',
      cues: ['单脚踩稳弹力带，微屈肘向两侧远端抬起'],
    },
    {
      name: '矿泉水瓶/徒手慢速侧平举',
      search_query: '肩部 中束 教学',
      req: 'bodyweight',
      reason: '零器械轻负荷多次数泵感平替',
      cues: ['全程沉肩不耸肩，顶峰停顿1秒'],
    },
  ],
  floor_dumbbell_press: [
    {
      name: '宽距慢速俯卧撑',
      search_query: '居家俯卧撑 胸',
      req: 'bodyweight',
      reason: '纯徒手强化胸大肌平替',
      cues: ['下放 3 秒控制，顶峰充分夹胸'],
    },
  ],
  home_shoulder_triset: [
    {
      name: '折刀俯卧撑 / 徒手 YTWL 肩部激活',
      search_query: '推肩 肩部 三角肌',
      req: 'bodyweight',
      reason: '零器械强化三角肌前中后束平替',
      cues: ['沉肩不耸肩，慢速控制顶峰停顿'],
    },
  ],
  seated_db_overhead_ext: [
    {
      name: '钻石俯卧撑 / 凳上臂屈伸',
      search_query: '三头 臂屈伸',
      req: 'bodyweight',
      reason: '纯徒手肱三头肌平替',
      cues: ['手肘贴身向后屈伸，避免肩前顶'],
    },
  ],
  home_db_row: [
    {
      name: '毛巾门框划船 / 俯卧超人夹背',
      search_query: '背部 激活 控制',
      req: 'bodyweight',
      reason: '零器械练背平替',
      cues: ['先沉肩再向后夹肘，感受背阔肌收紧'],
    },
  ],
  home_db_rdl: [
    {
      name: '单腿臀桥 / 俯卧腿弯举滑行',
      search_query: '臀部 后侧链 髋铰链',
      req: 'bodyweight',
      reason: '零器械强化腘绳肌与臀大肌平替',
      cues: ['脚跟蹬地发力，顶峰夹臀不顶腰'],
    },
  ],
  home_db_curl: [
    {
      name: '弹力带弯举 / 毛巾等长对抗弯举',
      search_query: '二头 弯举 肱肌',
      req: 'bodyweight',
      reason: '零器械二头刺激平替',
      cues: ['大臂贴身固定，全程保持顶峰收缩'],
    },
  ],
};

const GYM_PPL_DAYS: Array<{
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}> = [
  {
    day_index: 1,
    day_label: 'Day 1：推日（胸 + 肩 + 三头）',
    focus: '卧推主项 + 上胸强化 + 三角肌中束 + 三头塑形',
    exercises: [
      {
        exercise_key: 'barbell_bench_press',
        name: '15°微上斜杠铃/史密斯卧推',
        search_query: '15度微上斜卧推 胸廓扩张 贴腰开肋',
        target_muscle: '胸大肌整体',
        sets: 4,
        rep_range: '8-10',
        target_rpe: 'RPE 8（留2次余量）',
        rest_sec: 120,
        progression_rule: '稳达 4×10 且肩部无不适，下次加 2.5kg',
        fallback_cues: ['双脚后放稳踩地面，贴腰开肋', '把推想象成夹胸', '主项守住 RPE 8'],
      },
      {
        exercise_key: 'incline_dumbbell_press',
        name: '30°上斜哑铃卧推',
        search_query: '上斜卧推 哑铃 胸',
        target_muscle: '上胸',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 3×12 后换重一号哑铃',
        fallback_cues: ['肩胛沉稳贴凳', '下放控制 2 秒感受上胸拉伸'],
      },
      {
        exercise_key: 'dumbbell_lateral_raise',
        name: '哑铃侧平举',
        search_query: '哑铃侧平举 三角肌中束',
        target_muscle: '三角肌中束',
        sets: 4,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 60,
        progression_rule: '不耸肩稳达 15 次再加 1–2kg',
        fallback_cues: ['微屈肘向两侧远端延伸', '绝不耸肩借力'],
      },
      {
        exercise_key: 'triceps_cable_pushdown',
        name: '单手绳索三头下压（带尺偏）',
        search_query: '单手绳索三头 尺偏 臂屈伸',
        target_muscle: '肱三头肌',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 60,
        progression_rule: '顶峰停顿 1 秒，稳达 15 次加一片配重',
        fallback_cues: ['夹肘固定大臂，底部伸直尺偏停顿'],
      },
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：拉日（背 + 后束 + 二头）',
    focus: '垂直下拉 + 水平划船 + 二头与肱肌立体感',
    exercises: [
      {
        exercise_key: 'lat_pulldown',
        name: '高位下拉（沉肩背阔主导）',
        search_query: '高位下拉 背阔肌 沉肩',
        target_muscle: '背阔肌宽度',
        sets: 4,
        rep_range: '8-12',
        target_rpe: 'RPE 8.5',
        rest_sec: 120,
        progression_rule: '沉肩不晃动稳达 4×12 后加一片配重',
        fallback_cues: ['先沉肩再拉肘向髋部方向走', '手臂像钩子一样减少二头代偿'],
      },
      {
        exercise_key: 'seated_cable_row',
        name: '坐姿绳索划船',
        search_query: '坐姿绳索划船 背阔肌 厚度',
        target_muscle: '中背与背阔厚度',
        sets: 4,
        rep_range: '10-12',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '躯干稳定不后仰甩重，稳达 12 次加重',
        fallback_cues: ['挺胸不塌腰，把手拉向肚脐', '顶峰夹背停顿 0.5 秒'],
      },
      {
        exercise_key: 'incline_dumbbell_curl',
        name: '45°上斜哑铃弯举 / 锤式弯举',
        search_query: '45度上斜仰卧哑铃弯举 肱二头肌',
        target_muscle: '肱二头肌 / 肱肌',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 9',
        rest_sec: 60,
        progression_rule: '大臂不前移稳达 12 次加重',
        fallback_cues: ['后脑轻靠稳住胸廓，下放不松张力'],
      },
    ],
  },
  {
    day_index: 3,
    day_label: 'Day 3：下肢与核心（腿 + 臀 + 腹）',
    focus: '深蹲四级进阶 + 髋铰链后侧链 + 单腿稳定 + 核心',
    exercises: [
      {
        exercise_key: 'front_squat',
        name: '颈前深蹲 / 泽奇蹲',
        search_query: '深蹲四级能力进阶 泽奇蹲 颈前深蹲 足弓',
        target_muscle: '股四头肌 / 核心',
        sets: 4,
        rep_range: '8-10',
        target_rpe: 'RPE 8（绝不力竭）',
        rest_sec: 150,
        progression_rule: '全脚掌足弓稳定、无塌腰代偿下线性加 2.5kg',
        fallback_cues: ['全脚掌三点踩实维持足弓', '守住有效幅度，下肢主项留 2 次余量'],
      },
      {
        exercise_key: 'romanian_deadlift',
        name: '罗马尼亚硬拉（RDL）',
        search_query: '罗马尼亚硬拉 髋铰链 腘绳肌',
        target_muscle: '腘绳肌 / 臀大肌',
        sets: 4,
        rep_range: '8-12',
        target_rpe: 'RPE 8',
        rest_sec: 120,
        progression_rule: '脊柱中立、后侧链拉扯感清晰再加重',
        fallback_cues: ['用屁股往后关门，膝微屈固定', '贴腿下放至膝下即起身'],
      },
      {
        exercise_key: 'bulgarian_split_squat',
        name: '保加利亚分腿蹲',
        search_query: '保加利亚蹲 臀腿 单腿',
        target_muscle: '臀大肌 / 股四头',
        sets: 3,
        rep_range: '10-12/侧',
        target_rpe: 'RPE 8',
        rest_sec: 90,
        progression_rule: '骨盆水平稳做 3×12/侧再手持哑铃加重',
        fallback_cues: ['前脚掌踩稳，膝盖顺脚尖方向'],
      },
      {
        exercise_key: 'ab_wheel_rollout',
        name: '跪姿健腹轮 / 悬垂举腿',
        search_query: '跪姿健腹轮 核心 悬垂举腿',
        target_muscle: '核心肌群',
        sets: 3,
        rep_range: '10-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 60,
        progression_rule: '全程下背不塌腰前提下延展幅度',
        fallback_cues: ['吐气收紧肋骨与腹部，绝不折腰'],
      },
    ],
  },
];

const UPPER_LOWER_DAYS: Array<{
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}> = [
  {
    day_index: 1,
    day_label: 'Day 1：上肢基础（胸 + 背 + 肩）',
    focus: '推拉平衡，建立上肢发力感与肩胛稳定',
    exercises: [
      GYM_PPL_DAYS[0]!.exercises[0]!,
      GYM_PPL_DAYS[1]!.exercises[0]!,
      GYM_PPL_DAYS[1]!.exercises[1]!,
      GYM_PPL_DAYS[0]!.exercises[2]!,
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：下肢与核心基础（腿 + 臀 + 腹）',
    focus: '建立深蹲与髋铰链基础模式，强化核心支撑',
    exercises: GYM_PPL_DAYS[2]!.exercises,
  },
];

const HOME_DAYS: Array<{
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}> = [
  {
    day_index: 1,
    day_label: 'Day 1：居家上肢推（胸 + 肩 + 三头）',
    focus: '俯卧撑 / 地板哑铃推 + 肩三束 + 居家三头',
    exercises: [
      {
        exercise_key: 'home_pushup',
        name: '平地/下斜俯卧撑',
        search_query: '居家俯卧撑 胸',
        target_muscle: '胸大肌',
        sets: 4,
        rep_range: '12-20',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 4×20 可抬高双脚或背包负重',
        fallback_cues: ['1.3倍肩宽约45°收肘', '全程核心收紧不塌腰'],
      },
      {
        exercise_key: 'floor_dumbbell_press',
        name: '地板哑铃卧推',
        search_query: '地板哑铃卧推 居家胸',
        target_muscle: '胸大肌',
        sets: 4,
        rep_range: '10-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 4×15 后增加哑铃配重',
        fallback_cues: ['大臂触地轻停即推起', '对肩关节压力友好'],
      },
      {
        exercise_key: 'home_shoulder_triset',
        name: '轻哑铃肩三束连组（俯身→侧平举→前平举）',
        search_query: '哑铃侧平举 肩三束 居家',
        target_muscle: '三角肌全束',
        sets: 3,
        rep_range: '15-20',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '不耸肩稳做 20 次再加 1–2kg',
        fallback_cues: ['轻重量多次数充分泵感'],
      },
      {
        exercise_key: 'seated_db_overhead_ext',
        name: '坐姿哑铃颈后臂屈伸',
        search_query: '坐姿哑铃颈后臂屈伸 三头',
        target_muscle: '肱三头肌',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '稳达 15 次后增加哑铃重量',
        fallback_cues: ['收肘靠后，底部充分拉长三头'],
      },
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：居家拉 + 下肢 + 核心',
    focus: '哑铃划船 + 保加利亚蹲 + 髋铰链 + 核心',
    exercises: [
      {
        exercise_key: 'home_db_row',
        name: '俯身单臂哑铃划船',
        search_query: '俯身哑铃划船 背阔肌',
        target_muscle: '背阔肌',
        sets: 4,
        rep_range: '10-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 15 次后加重或增加顶峰停顿',
        fallback_cues: ['一手撑稳，肘部贴身向髋后拉'],
      },
      {
        exercise_key: 'home_bulgarian_squat',
        name: '居家保加利亚蹲（脚架床/凳沿）',
        search_query: '保加利亚蹲 臀腿',
        target_muscle: '臀腿',
        sets: 4,
        rep_range: '12-16/侧',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 16 次后手持哑铃负重',
        fallback_cues: ['骨盆稳定不侧倾，前腿主导发力'],
      },
      {
        exercise_key: 'home_db_rdl',
        name: '哑铃罗马尼亚硬拉',
        search_query: '罗马尼亚硬拉 腘绳肌',
        target_muscle: '腘绳肌 / 臀部',
        sets: 4,
        rep_range: '12-15',
        target_rpe: 'RPE 8',
        rest_sec: 90,
        progression_rule: '脊柱中立前提下稳步加重',
        fallback_cues: ['哑铃贴腿下滑，主动屈髋向后推臀'],
      },
      {
        exercise_key: 'ab_wheel_rollout',
        name: '跪姿健腹轮 / 吐气卷腹',
        search_query: '跪姿健腹轮 核心',
        target_muscle: '核心肌群',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 60,
        progression_rule: '全程不塌腰前提下延展幅度',
        fallback_cues: ['吐气收肋，绝不塌腰折下背'],
      },
    ],
  },
];

const HOME_PPL_DAYS: Array<{
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}> = [
  HOME_DAYS[0]!,
  {
    day_index: 2,
    day_label: 'Day 2：居家上肢拉（背 + 二头 + 后束）',
    focus: '单臂划船 + 背阔肌控制 + 二头弯举',
    exercises: [
      HOME_DAYS[1]!.exercises[0]!,
      {
        exercise_key: 'lat_pulldown',
        name: '弹力带高位沉肩下拉 / 开肘哑铃上拉',
        search_query: '高位下拉 背阔肌 弹力带',
        target_muscle: '背阔肌',
        sets: 4,
        rep_range: '12-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 75,
        progression_rule: '建立背阔肌下沉收缩感，稳达 15 次增加阻力',
        fallback_cues: ['先沉肩锁住背阔再屈肘下拉', '顶峰停顿 1 秒感受夹背'],
      },
      {
        exercise_key: 'home_db_curl',
        name: '哑铃交替弯举 / 锤式弯举',
        search_query: '二头 弯举 肱肌',
        target_muscle: '肱二头肌 / 肱肌',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 60,
        progression_rule: '大臂稳住不晃动，稳达 15 次加重',
        fallback_cues: ['沉肩贴肘，缓慢控制下放离心'],
      },
    ],
  },
  {
    day_index: 3,
    day_label: 'Day 3：居家下肢与核心（臀 + 腿 + 腹）',
    focus: '单腿保加利亚蹲 + 髋铰链后侧链 + 核心稳定',
    exercises: [
      HOME_DAYS[1]!.exercises[1]!,
      HOME_DAYS[1]!.exercises[2]!,
      HOME_DAYS[1]!.exercises[3]!,
    ],
  },
];

function extractCues(card: KnowledgeCardRecord | undefined, fallback: string[]): string[] {
  if (!card) return fallback;
  const raw = card.payload.cues ?? card.payload.execution_cues ?? card.payload.key_cues;
  if (Array.isArray(raw) && raw.length > 0) return raw.map(String).slice(0, 3);
  if (typeof raw === 'string' && raw.trim()) return [raw.trim(), ...fallback.slice(0, 2)];
  return fallback;
}

export async function buildLocalTrainingPlan(
  profile: UserProfileRecord,
  existingCount: number,
  options?: {
    daysPerWeek?: number;
    trainingWeekdays?: number[];
    splitPreference?: 'upper_lower' | 'ppl';
    sessionDurationMin?: number;
    isHomeWorkout?: boolean;
    focusAreas?: string[];
  },
): Promise<TrainingPlanRecord> {
  const prefs = (profile.preferences ?? {}) as Record<string, unknown>;
  const primaryScene =
    typeof prefs.primary_scene === 'string'
      ? prefs.primary_scene
      : typeof prefs.training_scene === 'string'
        ? prefs.training_scene
        : undefined;
  const isHome =
    options?.isHomeWorkout ??
    (primaryScene === 'home_gear' || primaryScene === 'bodyweight'
      ? true
      : primaryScene === 'full_gym' || primaryScene === 'mini_gym'
        ? false
        : profile.equipment.length > 0 &&
          !profile.equipment.some((e) => /健身房|杠铃|器械|龙门架|gym/i.test(e)));

  const caps = parseEquipmentCaps(profile.equipment);
  const equipmentAdaptations: string[] = [];
  const focusAreas =
    options?.focusAreas ??
    (Array.isArray(prefs.focus_areas) ? prefs.focus_areas.map(String) : []);

  const injuryText = profile.injuries.join(' ');
  const hasShoulderIssue = /肩|弹响|撞击|肩袖|肩峰/i.test(injuryText);
  const hasLowerBodyIssue = /腰|膝|踝|足背屈|髋/i.test(injuryText);

  const safetyGuardrails: string[] = [
    '安全红线优先：动作出现关节刺痛、弹响加重或躯干失稳即立刻停组，改用退阶或平替动作。',
    '疲劳管理：晨脉高于周均值 6–12 次或睡眠严重不足时果断插休，进步发生在恢复中。',
  ];
  if (hasShoulderIssue) {
    safetyGuardrails.unshift(
      '【肩部防伤护栏已激活】推/拉日前先做肩胛后缩与肩袖外旋激活，卧推/推肩严守无痛行程。',
    );
  }
  if (hasLowerBodyIssue) {
    safetyGuardrails.unshift(
      '【下肢/腰部护栏已激活】下肢主项严禁力竭，深蹲优先前置重心，硬拉严守脊柱中立与髋铰链。',
    );
  }
  if (profile.goal === 'fat_loss' || profile.goal === 'recomp') {
    safetyGuardrails.push(
      '【减脂/同步有氧建议】力量训练后或休息日可安排 20–30 分钟两层一步爬楼，下楼乘梯护膝。',
    );
  }

  const [shoulderRes, lowerRes, hipRes, squatTierRes, backSemiRes] = await Promise.all([
    searchStaticKnowledge('卧推肩痛 泡沫轴 冈上肌 弹力带 热身激活', {
      domain: 'rehab',
      cardTopK: 2,
      claimTopK: 0,
    }),
    searchStaticKnowledge('深蹲 足背屈 腰酸 髋活动度 热身', {
      domain: 'rehab',
      cardTopK: 2,
      claimTopK: 0,
    }),
    searchStaticKnowledge('泡沫轴抵膝内侧髋关节内外旋热身', {
      sourceIds: ['bilibili_tanchengyi'],
      cardTopK: 1,
      claimTopK: 0,
    }),
    searchStaticKnowledge('深蹲四级能力进阶 泽奇蹲 颈前深蹲 足弓', {
      sourceIds: ['bilibili_tanchengyi'],
      cardTopK: 1,
      claimTopK: 0,
    }),
    searchStaticKnowledge('练背 半训练 半激活 开肘上拉 高位下拉', {
      sourceIds: ['bilibili_tanchengyi'],
      cardTopK: 1,
      claimTopK: 0,
    }),
  ]);

  const shoulderDemo = shoulderRes.cards[0]?.video_demo;
  const lowerDemo = lowerRes.cards[0]?.video_demo;
  const hipDemo = hipRes.cards[0]?.video_demo ?? lowerDemo;
  const backDemo = backSemiRes.cards[0]?.video_demo ?? shoulderDemo;
  const squatTierItem = squatTierRes.cards[0];

  const effDays =
    options?.daysPerWeek ??
    (typeof prefs.days_per_week === 'number' ? prefs.days_per_week : undefined);
  const savedSplitPref =
    prefs.split_preference === 'upper_lower' || prefs.split_preference === 'ppl'
      ? prefs.split_preference
      : undefined;
  const splitPref = options?.splitPreference ?? savedSplitPref;

  // 2 days -> always 2-day Upper/Lower (or Home 2-day)
  // 3 days -> user-chosen splitPreference ('upper_lower' rolling vs 'ppl' 3-day), defaulting to 'ppl'
  // 4-5+ days -> always 3-day Push/Pull/Legs rolling cycle
  const useTwoDayCycle =
    (effDays != null && effDays <= 2) ||
    (effDays === 3 && splitPref === 'upper_lower');

  const useHomePpl = isHome && !useTwoDayCycle;
  const useUpperLower = !isHome && useTwoDayCycle;

  const templateDays = isHome
    ? useHomePpl
      ? HOME_PPL_DAYS
      : HOME_DAYS
    : useUpperLower
      ? UPPER_LOWER_DAYS
      : GYM_PPL_DAYS;

  const days: PlannedTrainingDay[] = [];

  for (const dayTpl of templateDays) {
    const warmups: WarmupItem[] = [];
    const isLegs = /下肢|腿/.test(dayTpl.day_label);
    const isPull = !isLegs && /拉|背/.test(dayTpl.day_label) && !/推|胸/.test(dayTpl.day_label);
    const isPushOrUpper = !isLegs && !isPull;

    if (isPushOrUpper) {
      warmups.push({
        name: caps.hasBand
          ? '弹力带水平外展 + 小幅张力绕肩'
          : '徒手扩胸绕肩 + 贴墙天使（Wall Angel）',
        prescription: '2 组 × 15-20 次',
        purpose: caps.hasBand
          ? '双手与肩同宽拉紧弹力带，沉肩不耸肩，水平向两侧拉开至胸前停顿 1 秒，充分润滑肩关节囊并唤醒后束与肩袖。'
          : '背靠墙站立、下背微贴墙，双臂屈肘成 W 字沿墙面上下滑动，全程沉肩收肋，提前打开胸廓与肩袖外旋活动度。',
        video_demo: shoulderDemo,
      });
      if (hasShoulderIssue) {
        warmups.push({
          name: caps.hasCable
            ? '俯卧胸抵泡沫轴 T/W 字抬手腕 + 龙门架冈上肌 30° 外展'
            : caps.hasBand
              ? '俯卧 T/W 字肩胛后缩 + 弹力带冈上肌 30° 外展'
              : '俯卧 Y/T/W 肩胛后缩 + 徒手冈上肌外旋激活',
          prescription: '2-3 组 × 15-20 次',
          purpose: '针对肩部不适护栏：全程轻负荷慢速控制，感受肩胛骨下沉后缩与肩袖深层微酸发热，绝不产生刺痛。',
          video_demo: shoulderDemo,
        });
      }
    } else if (isLegs) {
      warmups.push({
        name:
          isHome && caps.isBodyweightOnly
            ? '坐姿 90/90 髋关节内外旋 + 徒手深蹲动态激活'
            : '泡沫轴抵膝内侧髋关节内外旋热身',
        prescription: '2 组 × 10-12 次/侧',
        purpose:
          isHome && caps.isBodyweightOnly
            ? '坐地双腿呈两个 90° 夹角，保持躯干挺直左右翻转膝盖并配合缓慢徒手深蹲，打开髋关节内外旋、预防深蹲腰酸。'
            : '侧卧或仰卧用泡沫轴轻抵膝内侧，主动做髋关节内外旋控制，唤醒深层髋稳定肌群、避免深蹲膝内扣与腰代偿。',
        video_demo: hipDemo,
      });
    } else {
      warmups.push({
        name:
          caps.hasDumbbell && caps.hasBand
            ? '开肘哑铃上拉（半训练/半激活）+ 弹力带沉肩下拉'
            : caps.hasDumbbell
              ? '轻重量开肘哑铃上拉 + 徒手沉肩夹背激活'
              : caps.hasBand
                ? '弹力带沉肩下拉 + 水平后拉激活'
                : '俯卧超人沉肩夹背 + 贴墙肩胛下沉激活',
        prescription: '2 组 × 12-15 次',
        purpose: '先沉肩锁住肩胛，再用轻负荷把背阔肌从拉长做到顶峰夹紧，提前建立神经募集，减少正式组斜方与二头代偿。',
        video_demo: backDemo,
      });
    }

    const exercises: PlannedExercise[] = [];
    for (const ex of dayTpl.exercises) {
      let effectiveEx = ex;
      let preferredItem: { card: KnowledgeCardRecord; video_demo?: PlannedExercise['video_demo'] } | undefined;

      if (ex.exercise_key === 'front_squat') {
        if (profile.experience_level === 'beginner' || hasLowerBodyIssue) {
          effectiveEx = {
            ...ex,
            name: '泽奇蹲 / 高脚杯深蹲（四级进阶 L1）',
            progression_rule: '先用前置重心建立核心张力与全脚掌足弓稳定，稳做 4×10 无代偿再进阶颈前深蹲',
          };
        } else if (profile.experience_level === 'advanced') {
          effectiveEx = { ...ex, name: '颈后深蹲 / 颈前深蹲（四级进阶 L3）' };
        } else {
          effectiveEx = { ...ex, name: '颈前深蹲（四级进阶 L2）' };
        }
        preferredItem = squatTierItem;
      }

      const primaryReq = getExerciseReq(effectiveEx);
      const swapPool = SWAP_LIBRARY[effectiveEx.exercise_key] ?? [];
      const compatibleSwaps = swapPool.filter((sw) => canUseReq(sw.req, caps));

      if (!canUseReq(primaryReq, caps) && compatibleSwaps.length > 0) {
        const picked = compatibleSwaps[0]!;
        equipmentAdaptations.push(
          `已按可用器械将「${effectiveEx.name.split('（')[0]}」替换为「${picked.name}」`,
        );
        effectiveEx = {
          ...effectiveEx,
          name: picked.name,
          search_query: picked.search_query,
          fallback_cues: picked.cues,
        };
        preferredItem = undefined;
      }

      const searchRes = await searchStaticKnowledge(effectiveEx.search_query, {
        cardTypes: ['exercise'],
        cardTopK: 2,
        claimTopK: 0,
      });
      const matched = preferredItem ?? searchRes.cards[0];
      const cues = extractCues(matched?.card, effectiveEx.fallback_cues);

      let adjustedSets =
        profile.experience_level === 'beginner'
          ? Math.max(3, effectiveEx.sets - 1)
          : effectiveEx.sets;
      const isFocusHit = focusAreas.some(
        (fa) => effectiveEx.target_muscle.includes(fa) || effectiveEx.name.includes(fa),
      );
      if (isFocusHit && adjustedSets < 4) adjustedSets += 1;

      const alternatives: NonNullable<PlannedExercise['alternatives']> = [];
      for (const sw of compatibleSwaps) {
        if (sw.name === effectiveEx.name) continue;
        const swRes = await searchStaticKnowledge(sw.search_query, {
          cardTypes: ['exercise'],
          cardTopK: 1,
          claimTopK: 0,
        });
        alternatives.push({
          name: sw.name,
          card_id: swRes.cards[0]?.card.card_id,
          reason: sw.reason,
          video_demo: swRes.cards[0]?.video_demo,
        });
        if (alternatives.length >= 2) break;
      }

      exercises.push({
        exercise_key: effectiveEx.exercise_key,
        name: effectiveEx.name,
        target_muscle: effectiveEx.target_muscle,
        sets: adjustedSets,
        rep_range: effectiveEx.rep_range,
        target_rpe: effectiveEx.target_rpe,
        rest_sec: effectiveEx.rest_sec,
        progression_rule: effectiveEx.progression_rule,
        cues,
        card_id: matched?.card.card_id,
        video_demo: matched?.video_demo,
        alternatives: alternatives.length > 0 ? alternatives : undefined,
      });
    }

    days.push({
      day_index: dayTpl.day_index,
      day_label: dayTpl.day_label,
      focus: dayTpl.focus,
      warmups,
      exercises,
    });
  }

  const nextVersion = existingCount + 1;
  const now = new Date().toISOString();
  const splitType = isHome
    ? useHomePpl
      ? '居家三分化循环（推/拉/下肢）'
      : '居家上下肢两日循环'
    : useUpperLower
      ? '新手友好 · 上下肢二分化循环'
      : '科学三分化循环（推/拉/下肢）';

  const recDays = effDays ?? (useUpperLower || (isHome && !useHomePpl) ? 3 : 4);
  const savedWeekdays = Array.isArray(prefs.training_weekdays)
    ? prefs.training_weekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    : [];
  const rawWeekdays =
    options?.trainingWeekdays && options.trainingWeekdays.length > 0
      ? options.trainingWeekdays
      : savedWeekdays.length > 0
        ? savedWeekdays
        : defaultTrainingWeekdays(recDays);
  const trainingWeekdays = Array.from(new Set(rawWeekdays))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    .sort((a, b) => a - b);

  const weekdayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const scheduleText = trainingWeekdays.map((d) => weekdayNames[d]).join(' / ');
  const sessionDurationMin =
    options?.sessionDurationMin ??
    (typeof prefs.session_duration_min === 'number'
      ? prefs.session_duration_min
      : useUpperLower || (isHome && !useHomePpl)
        ? 45
        : 60);

  const cycleCount = templateDays.length;
  const daysNum = trainingWeekdays.length;
  const splitReason =
    daysNum <= 2
      ? '每周 2 练采用上下肢 2 日循环，每周固定各练 1 次，轻松好坚持且覆盖全身。'
      : daysNum === 3 && cycleCount === 2
        ? '每周 3 练采用上下肢 2 日滚动循环（第 1 周 上-下-上，第 2 周 下-上-下），让每个肌群每 4–5 天就能练到一次，动作巩固更快。'
        : daysNum === 3
          ? '每周 3 练采用经典推 / 拉 / 下肢 3 日循环，每周固定各练 1 次，部位专注、节奏最清晰。'
          : daysNum === 4
            ? '每周 4 练采用推 / 拉 / 下肢 3 日顺延轮转（如本周 推-拉-腿-推，下周 拉-腿-推-拉），每个肌群每 5 天刺激一次，刚好落在肌肥大黄金频率。'
            : '每周 5 练采用推 / 拉 / 下肢 3 日高频轮转（顺延推进），每个肌群约每 4 天刺激一次，容量充足；遇疲劳可随时插休。';

  const payload: TrainingPlanPayload = {
    split_type: splitType,
    target_level: profile.experience_level,
    weekly_frequency: `每周 ${trainingWeekdays.length} 练（${scheduleText}），其余为休息恢复日`,
    training_weekdays: trainingWeekdays,
    assessment_summary: {
      recommended_split_reason: splitReason,
      warmup_duration_min: hasShoulderIssue || hasLowerBodyIssue ? '10–12 分钟' : '8–10 分钟',
      initial_intensity:
        profile.experience_level === 'beginner'
          ? '首周适应期守住 RPE 7–8（每组留 2–3 次余量），先做稳动作轨道再逐步加重'
          : '复合主项守住 RPE 8（留 2 次余量），孤立小动作稳态下做到 RPE 9',
      session_duration_min: sessionDurationMin,
      recommended_days_per_week: trainingWeekdays.length,
      equipment_adaptations: Array.from(new Set(equipmentAdaptations)),
      focus_areas: focusAreas,
      coach_note:
        focusAreas.length > 0
          ? `已针对你想重点强化的「${focusAreas.join('、')}」适当倾斜容量，所有动作均匹配你手头可用器械。`
          : '所有动作均已按你的可用器械与关节保护筛选匹配，前两周先把节奏和发力感做稳。',
      ai_generated: false,
    },
    safety_guardrails: safetyGuardrails,
    fatigue_rules: '复合主项守住 RPE 8 不盲目力竭，下肢日不安排力竭组。',
    days,
  };

  return {
    plan_id: uid('tp'),
    user_id: profile.user_id,
    version: nextVersion,
    title: `${profile.display_name} 的 ${splitType}（v${nextVersion}）`,
    status: 'active',
    goal: profile.goal,
    split_type: splitType,
    payload,
    created_at: now,
    updated_at: now,
  };
}

export function buildLocalNutritionPlan(
  profile: UserProfileRecord,
  existingCount: number,
  options?: { weeklyTrainingHours?: number; bodyType?: BodyType },
): NutritionPlanRecord {
  if (profile.weight_kg == null && profile.sex !== 'male' && profile.sex !== 'female') {
    throw new Error('请先填写当前体重，再生成饮食方案');
  }
  const weightKg = profile.weight_kg ?? (profile.sex === 'male' ? 75 : 58);
  const payload = calculateNutritionPlan({
    sex: profile.sex,
    weight_kg: weightKg,
    goal: profile.goal,
    weekly_training_hours: options?.weeklyTrainingHours ?? 5,
    body_type: options?.bodyType,
  });
  const nextVersion = existingCount + 1;
  const now = new Date().toISOString();
  const goalLabels: Record<string, string> = {
    fat_loss: '生活化减脂',
    bulking: '控脂增肌',
    recomp: '同步增肌减脂',
    strength: '力量突破',
    rehab: '康复恢复期',
  };
  return {
    plan_id: uid('np'),
    user_id: profile.user_id,
    version: nextVersion,
    title: `${profile.display_name} 的${goalLabels[profile.goal] ?? profile.goal}饮食方案（v${nextVersion}）`,
    status: 'active',
    goal: profile.goal,
    payload,
    created_at: now,
    updated_at: now,
  };
}
