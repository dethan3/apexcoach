import crypto from 'node:crypto';
import { generateText, type LanguageModel } from 'ai';
import {
  buildVideoDemoLink,
  type KnowledgeCardRecord,
  type NutritionPlanRecord,
  type PlannedExercise,
  type PlannedTrainingDay,
  type TrainingPlanPayload,
  type TrainingPlanRecord,
  type UserProfileRecord,
  type VideoDemoLink,
  type WarmupItem,
} from '@apexcoach/shared';
import type { KnowledgeRepository, TrainingRepository } from '@apexcoach/db';
import { calculateNutritionPlan, type BodyType } from '../calculators/nutrition.js';
import type { HybridRetriever } from '../retrieval/hybrid.js';

export interface GenerateTrainingPlanOptions {
  daysPerWeek?: number;
  trainingWeekdays?: number[]; // 1=Mon .. 7=Sun
  sessionDurationMin?: number;
  isHomeWorkout?: boolean;
  focusAreas?: string[];
  llmModel?: LanguageModel;
  title?: string;
  persist?: boolean;
}

export function defaultTrainingWeekdays(daysPerWeek: number): number[] {
  if (daysPerWeek <= 2) return [1, 4]; // 周一、周四
  if (daysPerWeek === 3) return [1, 3, 5]; // 周一、周三、周五
  if (daysPerWeek === 4) return [1, 2, 4, 5]; // 周一、二、四、五
  if (daysPerWeek === 5) return [1, 2, 3, 5, 6]; // 周一二三、五六
  return [1, 2, 3, 4, 5, 6];
}

interface EquipmentCaps {
  hasBarbell: boolean;
  hasCable: boolean;
  hasDumbbell: boolean;
  hasBand: boolean;
  isBodyweightOnly: boolean;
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

interface SwapCandidate {
  name: string;
  search_query: string;
  req: 'barbell' | 'cable' | 'dumbbell' | 'band' | 'bodyweight';
  reason: string;
  cues: string[];
}

const SWAP_LIBRARY: Record<string, SwapCandidate[]> = {
  barbell_bench_press: [
    {
      name: '上斜/平板哑铃卧推',
      search_query: '上斜卧推 哑铃 胸',
      req: 'dumbbell',
      reason: '无杠铃架或肩部更友好时的首选平替',
      cues: ['双哑铃呈微内旋轨迹推起', '底部充分拉伸不耸肩', '下放可控、推起果断'],
    },
    {
      name: '标准/上斜俯卧撑（可对握哑铃护腕）',
      search_query: '居家俯卧撑 胸',
      req: 'bodyweight',
      reason: '无需器械，随时可练的闭链推胸平替',
      cues: ['1.3倍肩宽、约45°收肘', '全程核心收紧不塌腰', '下放慢、推起顶峰夹胸'],
    },
    {
      name: '弹力带绕背推胸',
      search_query: '胸部 激活 弹力带',
      req: 'band',
      reason: '居家弹力带推胸平替',
      cues: ['弹力带绕肩胛下缘', '向前上方推出并收紧胸肌'],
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

function canUseRequirement(req: SwapCandidate['req'], caps: EquipmentCaps): boolean {
  if (req === 'bodyweight') return true;
  if (req === 'barbell') return caps.hasBarbell;
  if (req === 'cable') return caps.hasCable;
  if (req === 'dumbbell') return caps.hasDumbbell;
  if (req === 'band') return caps.hasBand;
  return true;
}

function getExerciseRequirement(ex: ExerciseBlueprint): SwapCandidate['req'] {
  const n = ex.name;
  if (/龙门架|绳索|高位下拉|钢线|面拉/.test(n)) return 'cable';
  if (/杠铃|颈前深蹲|颈后深蹲|泽奇蹲/.test(n)) return 'barbell';
  if (/哑铃/.test(n)) return 'dumbbell';
  if (/弹力带/.test(n)) return 'band';
  return 'bodyweight';
}

export interface GenerateNutritionPlanOptions {
  weeklyTrainingHours?: number;
  bodyType?: BodyType;
  restDayCarbReduction?: number;
  title?: string;
  persist?: boolean;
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

function extractCuesFromCard(card: KnowledgeCardRecord | undefined, fallback: string[]): string[] {
  if (!card?.payload) return fallback;
  const cues: string[] = [];
  const p = card.payload;
  for (const key of ['execution_cues', 'key_points', 'setup_cues', 'cues', 'technique']) {
    const val = p[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim()) cues.push(item.trim());
      }
    } else if (typeof val === 'string' && val.trim()) {
      cues.push(val.trim());
    }
  }
  return cues.length > 0 ? cues.slice(0, 3) : fallback;
}

function resolveCardVideoDemo(
  repo: KnowledgeRepository,
  card: KnowledgeCardRecord | undefined,
): VideoDemoLink | undefined {
  if (!card || card.citations.length === 0) return undefined;
  const sourceMap = repo.getSourceMap();
  // Prefer a citation whose video URL is on Bilibili (supports inline player & ?t= deep-link)
  let chosenCit = card.citations[0]!;
  let chosenVideo = repo.getVideoById(chosenCit.video_id);
  for (const cit of card.citations) {
    const v = repo.getVideoById(cit.video_id);
    if (v?.url && v.url.includes('bilibili.com')) {
      chosenCit = cit;
      chosenVideo = v;
      break;
    }
    if (!chosenVideo && v) {
      chosenCit = cit;
      chosenVideo = v;
    }
  }
  if (!chosenVideo) return undefined;
  const src = sourceMap.get(chosenVideo.source_id);
  const resolvedPlatform = chosenVideo.url.includes('bilibili.com')
    ? 'bilibili'
    : (src?.platform ?? 'douyin');
  return buildVideoDemoLink({
    video_id: chosenVideo.video_id,
    platform: resolvedPlatform,
    creator_name: src?.creator_name ?? chosenVideo.source_id,
    video_title: chosenVideo.title,
    url: chosenVideo.url,
    publish_date: chosenCit.publish_date || chosenVideo.publish_date,
    start_ts: chosenCit.start_ts,
    end_ts: chosenCit.end_ts,
  });
}

const GYM_PPL_DAYS: Array<{
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}> = [
  {
    day_index: 1,
    day_label: 'Day 1：推日（胸 + 三角肌中束 + 肱三头肌）',
    focus: '胸部复合推举 + 肩中束孤立 + 三头肌',
    exercises: [
      {
        exercise_key: 'barbell_bench_press',
        name: '平板/微上斜杠铃卧推',
        search_query: '杠铃卧推 胸肌',
        target_muscle: '胸大肌',
        sets: 4,
        rep_range: '8-12',
        target_rpe: 'RPE 8（留2次余量）',
        rest_sec: 150,
        progression_rule: '稳做 4×8 RPE 8 后加重 2.5kg，或按 3×8→4×8→3×6 线性递进',
        fallback_cues: ['全握锁定手腕与肩袖外旋张力', '下放偏慢可控、推起果断发力', '严守稳定力竭，躯干晃动即停组'],
      },
      {
        exercise_key: 'incline_dumbbell_press',
        name: '上斜哑铃/器械卧推',
        search_query: '上斜卧推 上胸',
        target_muscle: '上胸',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8.5-9',
        rest_sec: 120,
        progression_rule: '全部组达 12 次且稳定后加重，最后 1 组可接近标准力竭',
        fallback_cues: ['下背紧贴靠背、吐气微收肋', '肘部与胸肌纤维走向对齐', '底部充分拉伸不弹震'],
      },
      {
        exercise_key: 'chest_dips',
        name: '含胸双杠臂屈伸（可退阶撑凳/辅助）',
        search_query: '双杠臂屈伸 胸',
        target_muscle: '下胸 / 远固定肩胛',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8.5',
        rest_sec: 120,
        progression_rule: '自重稳做 3×12 后可逐步增加负重',
        fallback_cues: ['微含胸前倾使张力落向胸肌', '下放至肩舒适深度勿耸肩塌肩', '全程控制远固定肩胛协同'],
      },
      {
        exercise_key: 'lateral_raise',
        name: '哑铃侧平举（中立位/Y字）',
        search_query: '哑铃侧平举 三角肌中束',
        target_muscle: '三角肌中束',
        sets: 4,
        rep_range: '15-20',
        target_rpe: 'RPE 9.5（小重量孤立至失速）',
        rest_sec: 60,
        progression_rule: '小重量孤立动作优先拉满高质量力竭与控制，稳定达 20 次再微加重',
        fallback_cues: ['胸腔充盈不塌陷，肘部主导外展', '切忌耸肩斜方代偿', '离心可控下放保持持续张力'],
      },
      {
        exercise_key: 'overhead_cable_triceps_ext',
        name: '低位颈后绳索臂屈伸',
        search_query: '绳索臂屈伸 三头长头',
        target_muscle: '肱三头肌长头',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '肘部稳定不前移前提下，连续 2 次满 15 次加重',
        fallback_cues: ['肩前屈拉长位充分伸展三头长头', '大臂固定收紧不外撇', '对肘腕比仰卧杠铃更友好'],
      },
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：拉日（背 + 三角肌后束 + 肱二头/肱肌）',
    focus: '背阔肌矢状面下拉 + 上背划船 + 后束与手臂',
    exercises: [
      {
        exercise_key: 'single_arm_lat_pulldown',
        name: '单手钢线/对握高位下拉',
        search_query: '单手钢线下拉 背阔肌',
        target_muscle: '背阔肌',
        sets: 4,
        rep_range: '10-12',
        target_rpe: '前3组 RPE 8，末组 10+5 休息暂停',
        rest_sec: 120,
        progression_rule: '前 3 组不力竭打基础，第 4 组力竭休 5 秒补 5 次；稳达后渐进加重',
        fallback_cues: ['先沉肩启动再用肘部向骨盆方向下压', '避免二头过度屈肘代偿', '离心充分伸展背阔肌'],
      },
      {
        exercise_key: 'single_arm_machine_row',
        name: '单手器械划船（小肩屈角高稳定）',
        search_query: '单手划船 背阔肌',
        target_muscle: '背阔肌 / 圆肌',
        sets: 4,
        rep_range: '10-12',
        target_rpe: 'RPE 8.5-9',
        rest_sec: 120,
        progression_rule: '稳做 4×10-12 后加重 2.5-5kg',
        fallback_cues: ['贴紧胸垫稳住躯干', '肘部贴身向后下方拉向髋部', '顶峰停顿 1 秒感受背部挤压'],
      },
      {
        exercise_key: 'wide_row_upper_back',
        name: '坐姿开肘划船 / 海豹划船',
        search_query: '开肘划船 中下斜方 后束',
        target_muscle: '中下斜方 / 菱形肌 / 后束',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '拮抗修复推日肩压，重收缩质量，满 15 次加重',
        fallback_cues: ['大臂外展约 45-60 度，主动肩胛后缩', '避免耸肩借力', '强化上背厚实度与肩带稳定'],
      },
      {
        exercise_key: 'seated_cable_curl',
        name: '肩屈位坐姿绳索/俯卧弯举',
        search_query: '肩屈位弯举 肱二头肌',
        target_muscle: '肱二头肌',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '全程守住大臂前屈位不回缩，稳达 15 次加重',
        fallback_cues: ['大臂推至肩屈位固定不动', '专注肘屈顶峰收缩', '重量宁轻勿晃'],
      },
      {
        exercise_key: 'brachialis_curl',
        name: '正手肩前屈杠铃/绳索肱肌弯举',
        search_query: '肱肌弯举 正手杠铃弯举',
        target_muscle: '肱肌',
        sets: 3,
        rep_range: '15-20',
        target_rpe: 'RPE 9.5',
        rest_sec: 60,
        progression_rule: '多次数高控制雕刻手臂侧面线条，切忌贪重',
        fallback_cues: ['正手握杆保持大臂微肩前屈', '最高位短暂停顿 0.5 秒', '多次数持续张力不借力'],
      },
    ],
  },
  {
    day_index: 3,
    day_label: 'Day 3：下肢日（后侧链 + 股四头 + 髋膝稳定）',
    focus: '下肢功能与围度兼顾（主项不盲目力竭防过度中枢疲劳）',
    exercises: [
      {
        exercise_key: 'front_squat',
        name: '颈前深蹲 / 高脚杯深蹲',
        search_query: '颈前深蹲 足背屈 股四头肌',
        target_muscle: '股四头肌 / 核心',
        sets: 4,
        rep_range: '8-10',
        target_rpe: 'RPE 8（留2次余量）',
        rest_sec: 150,
        progression_rule: '保持躯干直立与全脚掌稳踩，稳做 4×10 后加重 2.5-5kg',
        fallback_cues: ['对足背屈受限者更友好，可垫微坡脚跟', '核心吸气建立腹内压', '下肢主项严禁借力硬顶力竭'],
      },
      {
        exercise_key: 'romanian_deadlift',
        name: '罗马尼亚硬拉（RDL）',
        search_query: '罗马尼亚硬拉 髋铰链 腘绳肌',
        target_muscle: '腘绳肌 / 臀大肌',
        sets: 4,
        rep_range: '8-12',
        target_rpe: 'RPE 8',
        rest_sec: 150,
        progression_rule: '脊柱中立、髋铰链顺畅前提下渐进加重',
        fallback_cues: ['杠铃贴腿下滑，屈髋向后推臀', '感受腘绳肌强烈牵拉即起身，不弯腰凑深度', '上背与核心全程锁定刚性'],
      },
      {
        exercise_key: 'bulgarian_split_squat',
        name: '保加利亚单腿蹲',
        search_query: '保加利亚蹲 臀腿 单腿',
        target_muscle: '臀大肌 / 股四头 / 骨盆稳定',
        sets: 3,
        rep_range: '10-12/侧',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '左右侧均衡，稳做 3×12/侧后加重',
        fallback_cues: ['保持骨盆水平不侧倾', '重心落稳前脚掌中后部', '膝盖顺脚尖方向不内扣'],
      },
      {
        exercise_key: 'lying_leg_curl',
        name: '俯身腿弯举（股骨微内旋）',
        search_query: '俯身腿弯举 腘绳肌',
        target_muscle: '腘绳肌',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '骨盆贴垫不起臀前提下，稳达 15 次加重',
        fallback_cues: ['骨盆紧贴垫面防下背代偿', '缓慢离心控制下放', '孤立充分挤压腘绳肌'],
      },
      {
        exercise_key: 'back_extension',
        name: '山羊挺身（后侧链强化）',
        search_query: '山羊挺身 竖脊肌 后侧链',
        target_muscle: '竖脊肌 / 臀部',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 8',
        rest_sec: 75,
        progression_rule: '以脊柱控制与后侧链耐力为主，稳定后可轻负重',
        fallback_cues: ['髋部主导伸展，切勿过度反弓腰椎', '顶部臀部与后侧链协同收紧', '动作流畅可控'],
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
    focus: '推拉平衡建立上肢发力感，动作精简、容错率高（约 45–55 分钟）',
    exercises: [
      {
        exercise_key: 'barbell_bench_press',
        name: '微上斜哑铃/杠铃卧推',
        search_query: '杠铃卧推 胸肌',
        target_muscle: '胸大肌',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 7.5-8（留2-3次余量）',
        rest_sec: 120,
        progression_rule: '先求动作轨道稳定，稳做 3×12 再小幅加重 2.5kg',
        fallback_cues: ['沉肩收肋、肩胛稳贴靠背', '下放偏慢可控、推起果断', '不耸肩不借力，宁轻勿晃'],
      },
      {
        exercise_key: 'lat_pulldown',
        name: '居中握距高位下拉',
        search_query: '高位下拉 背阔肌',
        target_muscle: '背阔肌',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8（留2次余量）',
        rest_sec: 90,
        progression_rule: '稳做 3×12 且背部有明显收缩感再加重 1 片',
        fallback_cues: ['先沉肩再屈肘往下带，避免耸肩', '肘部指向地面方向', '还原时控制速度不猛放'],
      },
      {
        exercise_key: 'seated_cable_row',
        name: '坐姿绳索划船',
        search_query: '坐姿绳索划船 背部',
        target_muscle: '中背 / 背阔肌',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8',
        rest_sec: 90,
        progression_rule: '躯干保持稳定不后仰甩重，稳达 12 次加重',
        fallback_cues: ['挺胸不塌腰，把手拉向肚脐附近', '顶部停顿 0.5 秒感受夹背', '手臂像钩子一样只负责传力'],
      },
      {
        exercise_key: 'dumbbell_lateral_raise',
        name: '哑铃侧平举（轻重量控制）',
        search_query: '哑铃侧平举 三角肌中束',
        target_muscle: '三角肌中束',
        sets: 3,
        rep_range: '12-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 60,
        progression_rule: '不耸肩前提下稳达 15 次再小幅加重 1–2kg',
        fallback_cues: ['微屈肘向两侧远端延伸', '抬至与肩同高即可，绝不耸肩借力', '下放缓慢保持张力'],
      },
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：下肢与核心基础（腿 + 臀 + 腹）',
    focus: '建立深蹲与髋铰链基础模式，强化下肢稳定与核心支撑',
    exercises: [
      {
        exercise_key: 'front_squat',
        name: '泽奇蹲 / 高脚杯深蹲（四级进阶 L1）',
        search_query: '深蹲四级能力进阶 泽奇蹲 足弓',
        target_muscle: '股四头肌 / 核心',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 7.5-8（留2-3次余量）',
        rest_sec: 120,
        progression_rule: '稳做 3×12 且足弓稳定不塌腰后再逐步加重或进阶颈前深蹲',
        fallback_cues: ['前置重心更易保持躯干直立', '全脚掌稳踩地面维持足弓', '蹲至自己能保持腰背挺直的舒适深度即可'],
      },
      {
        exercise_key: 'romanian_deadlift',
        name: '哑铃罗马尼亚硬拉（髋铰链入门）',
        search_query: '罗马尼亚硬拉 髋铰链 腘绳肌',
        target_muscle: '腘绳肌 / 臀大肌',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8',
        rest_sec: 120,
        progression_rule: '背部全程挺直、能明显感受到大腿后侧拉扯感再加重',
        fallback_cues: ['想象用屁股往后关门，膝盖微屈固定', '哑铃贴大腿顺滑下放至膝下即起身', '绝不弯腰驼背凑幅度'],
      },
      {
        exercise_key: 'bulgarian_split_squat',
        name: '扶稳退阶保加利亚蹲 / 弓箭步蹲',
        search_query: '保加利亚蹲 臀腿 单腿',
        target_muscle: '臀大肌 / 股四头',
        sets: 3,
        rep_range: '10-12/侧',
        target_rpe: 'RPE 8',
        rest_sec: 90,
        progression_rule: '先徒手或单手扶架稳做 3×12/侧，再手持轻哑铃',
        fallback_cues: ['前脚掌踩稳，膝盖顺脚尖方向', '保持骨盆水平不左右歪斜', '起身时主动用前腿发力'],
      },
      {
        exercise_key: 'ab_wheel_rollout',
        name: '死虫式 / 跪姿健腹轮核心稳定',
        search_query: '跪姿健腹轮 核心',
        target_muscle: '核心肌群',
        sets: 3,
        rep_range: '10-12',
        target_rpe: 'RPE 8',
        rest_sec: 60,
        progression_rule: '全程下背不悬空、不塌腰即可逐步延长伸展幅度',
        fallback_cues: ['吐气收紧肋骨与腹部', '宁可幅度小一点，绝不塌腰代偿'],
      },
    ],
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
    focus: '俯卧撑/地板哑铃推 + 肩三束连组 + 居家三头',
    exercises: [
      {
        exercise_key: 'home_pushup',
        name: '平地/下斜俯卧撑（可对握哑铃防腕痛）',
        search_query: '居家俯卧撑 胸',
        target_muscle: '胸大肌',
        sets: 4,
        rep_range: '12-20',
        target_rpe: 'RPE 8.5-9',
        rest_sec: 90,
        progression_rule: '达 4×20 可抬高双脚或背包负重',
        fallback_cues: ['1.2-1.5倍肩宽，约45°收肘', '五指扣地或拳撑保护手腕', '全程核心收紧不塌腰'],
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
        fallback_cues: ['下背贴地、上胸保持充盈不塌陷', '大臂触地轻停即推起', '对肩关节压力友好'],
      },
      {
        exercise_key: 'home_shoulder_triset',
        name: '轻哑铃肩三束连组（俯身提拉→侧平举→前平举）',
        search_query: '哑铃侧平举 肩三束 居家',
        target_muscle: '三角肌全束',
        sets: 3,
        rep_range: '15-20',
        target_rpe: 'RPE 9.5',
        rest_sec: 75,
        progression_rule: '控制全程张力与发力感，稳做 20 次再加 1-2kg',
        fallback_cues: ['不耸肩借力，先练后束再中束前束', '轻重量多次数充分泵感'],
      },
      {
        exercise_key: 'seated_db_overhead_ext',
        name: '坐姿哑铃颈后臂屈伸',
        search_query: '坐姿哑铃颈后臂屈伸 三头',
        target_muscle: '肱三头肌',
        sets: 4,
        rep_range: '12-15',
        target_rpe: 'RPE 9',
        rest_sec: 75,
        progression_rule: '稳达 15 次后增加哑铃重量',
        fallback_cues: ['卡虎口收肘靠后', '底部拉长三头长头，顶峰锁稳'],
      },
    ],
  },
  {
    day_index: 2,
    day_label: 'Day 2：居家拉 + 下肢 + 核心',
    focus: '哑铃划船 + 居家单腿下肢 + 健腹轮核心',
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
        fallback_cues: ['一手撑稳，肘部贴身向髋后拉', '不靠扭腰甩重量'],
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
        progression_rule: '全程持续张力区间内逐步延展行程',
        fallback_cues: ['扣腕吸气顶高肩胛，绝不塌腰折下背'],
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
      {
        exercise_key: 'home_db_row',
        name: '俯身单臂哑铃划船',
        search_query: '俯身哑铃划船 背阔肌',
        target_muscle: '背阔肌',
        sets: 4,
        rep_range: '10-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 90,
        progression_rule: '稳达 15 次后加重或增加顶峰停顿 1 秒',
        fallback_cues: ['一手撑稳，肘部贴身向髋后拉', '不靠扭腰甩重量'],
      },
      {
        exercise_key: 'lat_pulldown',
        name: '弹力带高位沉肩下拉 / 开肘哑铃上拉',
        search_query: '高位下拉 背阔肌 弹力带',
        target_muscle: '背阔肌',
        sets: 4,
        rep_range: '12-15',
        target_rpe: 'RPE 8.5',
        rest_sec: 75,
        progression_rule: '先建立背阔肌下沉收缩感，稳达 15 次增加阻力',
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
        progression_rule: '大臂稳住不前后晃动，稳达 15 次加重',
        fallback_cues: ['沉肩贴肘，缓慢控制下放离心'],
      },
    ],
  },
  {
    day_index: 3,
    day_label: 'Day 3：居家下肢与核心（臀 + 腿 + 腹）',
    focus: '单腿保加利亚蹲 + 髋铰链后侧链 + 核心稳定',
    exercises: [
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
        progression_rule: '全程持续张力区间内逐步延展行程',
        fallback_cues: ['扣腕吸气顶高肩胛，绝不塌腰折下背'],
      },
    ],
  },
];

export class PlanningService {
  constructor(
    private readonly knowledgeRepo: KnowledgeRepository,
    private readonly trainingRepo: TrainingRepository,
    private readonly retriever: HybridRetriever,
  ) {}

  async generateAndSaveTrainingPlan(
    profile: UserProfileRecord,
    options: GenerateTrainingPlanOptions = {},
  ): Promise<TrainingPlanRecord> {
    const isHome =
      options.isHomeWorkout ??
      (profile.equipment.length > 0 &&
        profile.equipment.every((e) => /居家|哑铃|弹力带|徒手|home/i.test(e)) &&
        !profile.equipment.some((e) => /健身房|杠铃|器械|龙门架|gym/i.test(e)));

    const caps = parseEquipmentCaps(profile.equipment);
    const equipmentAdaptations: string[] = [];
    const focusAreas =
      options.focusAreas ??
      (Array.isArray((profile.preferences as Record<string, unknown>)?.focus_areas)
        ? ((profile.preferences as Record<string, unknown>).focus_areas as string[])
        : []);

    const injuryText = profile.injuries.join(' ');
    const hasShoulderIssue = /肩|弹响|撞击|肩袖|肩峰/i.test(injuryText);
    const hasLowerBodyIssue = /腰|膝|踝|足背屈|髋/i.test(injuryText);

    const safetyGuardrails: string[] = [
      '安全红线优先：动作出现关节刺痛、弹响加重或躯干失稳即立刻停组，改用退阶/替代动作。',
      '疲劳管理：晨脉高于周均值 6-12 次或睡眠严重不足时果断插休（进步发生在恢复中）。',
    ];
    if (hasShoulderIssue) {
      safetyGuardrails.unshift(
        '【肩部防伤护栏已激活】推/拉日前强制执行胸廓扩张 + 泡沫轴肩胛后缩 + 冈上肌激活，卧推/推肩严守肩胛稳定与无痛行程。',
      );
    }
    if (hasLowerBodyIssue) {
      safetyGuardrails.unshift(
        '【下肢/腰部护栏已激活】下肢主项严禁力竭，深蹲优先颈前/垫跟方案，硬拉严守脊柱中立与髋铰链。',
      );
    }

    const [shoulderRehabRes, lowerRehabRes, hipWarmupRes, squatTierRes, backSemiRes] =
      await Promise.all([
        this.retriever.search('卧推肩痛 泡沫轴 冈上肌 弹力带 热身激活', {
          domains: ['rehab'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        }),
        this.retriever.search('深蹲 足背屈 腰酸 髋活动度 热身', {
          domains: ['rehab'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        }),
        this.retriever.search('泡沫轴抵膝内侧髋关节内外旋热身', {
          sourceIds: ['bilibili_tanchengyi'],
          cardTypes: ['exercise'],
          cardTopK: 1,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        }),
        this.retriever.search('深蹲四级能力进阶 泽奇蹲 颈前深蹲 足弓', {
          sourceIds: ['bilibili_tanchengyi'],
          cardTypes: ['exercise'],
          cardTopK: 1,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        }),
        this.retriever.search('练背 半训练 半激活 开肘上拉 高位下拉', {
          sourceIds: ['bilibili_tanchengyi'],
          cardTypes: ['exercise'],
          cardTopK: 1,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        }),
      ]);
    const shoulderRehabCard = shoulderRehabRes.cards[0]?.card;
    const shoulderRehabDemo = resolveCardVideoDemo(this.knowledgeRepo, shoulderRehabCard);
    const lowerRehabCard = lowerRehabRes.cards[0]?.card;
    const lowerRehabDemo = resolveCardVideoDemo(this.knowledgeRepo, lowerRehabCard);
    const hipWarmupCard = hipWarmupRes.cards[0]?.card;
    const hipWarmupDemo = resolveCardVideoDemo(this.knowledgeRepo, hipWarmupCard);
    const squatTierCard = squatTierRes.cards[0]?.card;
    const backSemiCard = backSemiRes.cards[0]?.card;
    const backSemiDemo = resolveCardVideoDemo(this.knowledgeRepo, backSemiCard);

    const isFatLossOrRecomp = profile.goal === 'fat_loss' || profile.goal === 'recomp';
    if (isFatLossOrRecomp) {
      safetyGuardrails.push(
        '【减脂/同步有氧护膝法则】有氧推荐「两层一步爬楼」（推/拉日后或休息日 20–30 分钟），臀腿后侧链发力，下楼务必乘梯或慢行扶栏护膝。',
      );
    }

    const useHomePpl = isHome && options.daysPerWeek != null && options.daysPerWeek >= 4;
    const useUpperLower =
      !isHome &&
      ((options.daysPerWeek != null && options.daysPerWeek <= 3) ||
        (options.daysPerWeek == null && profile.experience_level === 'beginner'));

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
      const isPull =
        !isLegs && /拉|背/.test(dayTpl.day_label) && !/推|胸/.test(dayTpl.day_label);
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
          card_id: shoulderRehabCard?.card_id,
          video_demo: shoulderRehabDemo,
        });
        if (hasShoulderIssue) {
          warmups.push({
            name: caps.hasCable
              ? '俯卧胸抵泡沫轴 T/W 字抬手腕 + 龙门架冈上肌 30° 外展'
              : caps.hasBand
                ? '俯卧 T/W 字肩胛后缩 + 弹力带冈上肌 30° 外展'
                : '俯卧 Y/T/W 肩胛后缩 + 徒手冈上肌外旋激活',
            prescription: '2-3 组 × 15-20 次',
            purpose:
              '针对肩部不适护栏：全程轻负荷慢速控制，感受肩胛骨下沉后缩与肩袖深层微酸发热，卧推前绝不产生刺痛。',
            card_id: shoulderRehabCard?.card_id,
            video_demo: shoulderRehabDemo,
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
              : '侧卧或仰卧用泡沫轴轻抵膝内侧，主动做髋关节内外旋控制，先唤醒深层髋稳定肌群、避免深蹲膝内扣与腰代偿。',
          card_id: hipWarmupCard?.card_id ?? lowerRehabCard?.card_id,
          video_demo: hipWarmupDemo ?? lowerRehabDemo,
        });
        if (hasLowerBodyIssue && lowerRehabCard) {
          warmups.push({
            name: '脚踝背屈松动 + 轻重量单腿稳定性激活',
            prescription: '2 组 × 10 次/侧',
            purpose:
              '针对下肢/腰部护栏：半跪姿膝盖顺脚尖前推压踝关节（脚跟不离地），补足足背屈并建立全脚掌足弓稳定。',
            card_id: lowerRehabCard.card_id,
            video_demo: lowerRehabDemo,
          });
        }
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
          purpose:
            '先沉肩锁住肩胛，再用轻负荷把背阔肌从充分拉长做到顶峰夹紧，提前建立神经募集，减少正式组斜方与二头代偿。',
          card_id: backSemiCard?.card_id ?? shoulderRehabCard?.card_id,
          video_demo: backSemiDemo ?? shoulderRehabDemo,
        });
      }

      const exercises: PlannedExercise[] = [];
      for (const ex of dayTpl.exercises) {
        // Experience-tiered squat selection from 4-tier squat progression system
        let effectiveEx = ex;
        let preferredCard: KnowledgeCardRecord | undefined;
        if (ex.exercise_key === 'front_squat') {
          if (profile.experience_level === 'beginner' || hasLowerBodyIssue) {
            effectiveEx = {
              ...ex,
              name: '泽奇蹲 / 高脚杯深蹲（四级进阶 L1）',
              progression_rule:
                '先用前置重心建立核心张力与全脚掌足弓稳定，稳做 4×10 无代偿再进阶颈前深蹲',
              fallback_cues: [
                '前置重心自然维持躯干直立，对足背屈与下背更友好',
                '全脚掌三点踩实维持足弓，严防过度外八塌足弓',
                '守住有效幅度与有力紧张，下肢主项不盲目力竭',
              ],
            };
          } else if (profile.experience_level === 'advanced') {
            effectiveEx = {
              ...ex,
              name: '颈后深蹲 / 颈前深蹲（四级进阶 L3）',
              progression_rule:
                '在足弓稳定、髋膝踝活动度达标的前提下线性递进负重，稳做 4×8 RPE 8 加重 2.5–5kg',
              fallback_cues: [
                '以有效幅度与姿势稳定为前提，不靠塌腰或借力凑深度',
                '全脚掌发力稳住足弓，避免过度外八泄力',
                '下肢主项留 2 次余量（RPE 8），控制中枢疲劳',
              ],
            };
          } else {
            effectiveEx = {
              ...ex,
              name: '颈前深蹲（四级进阶 L2）',
            };
          }
          preferredCard = squatTierCard ?? undefined;
        }

        // Equipment compatibility check: auto-swap if user lacks required equipment
        const primaryReq = getExerciseRequirement(effectiveEx);
        const swapPool = SWAP_LIBRARY[effectiveEx.exercise_key] ?? [];
        const compatibleSwaps = swapPool.filter((sw) => canUseRequirement(sw.req, caps));

        if (!canUseRequirement(primaryReq, caps) && compatibleSwaps.length > 0) {
          const picked = compatibleSwaps[0]!;
          equipmentAdaptations.push(
            `缺少${primaryReq === 'cable' ? '龙门架/绳索' : primaryReq === 'barbell' ? '杠铃架' : '对应器械'}：已将「${effectiveEx.name.split('（')[0]}」自动替换为「${picked.name}」`,
          );
          effectiveEx = {
            ...effectiveEx,
            name: picked.name,
            search_query: picked.search_query,
            fallback_cues: picked.cues,
          };
          preferredCard = undefined;
        }

        const searchRes = await this.retriever.search(effectiveEx.search_query, {
          cardTypes: ['exercise'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        });
        const matchedCard = preferredCard ?? searchRes.cards[0]?.card;
        const altCard =
          preferredCard && searchRes.cards[0]?.card?.card_id !== preferredCard.card_id
            ? searchRes.cards[0]?.card
            : searchRes.cards[1]?.card;
        const videoDemo = resolveCardVideoDemo(this.knowledgeRepo, matchedCard);
        const cues = extractCuesFromCard(matchedCard, effectiveEx.fallback_cues);

        // Adjust sets for beginners & user-selected focus areas
        let adjustedSets =
          profile.experience_level === 'beginner' ? Math.max(3, effectiveEx.sets - 1) : effectiveEx.sets;
        const isFocusHit = focusAreas.some((fa) => effectiveEx.target_muscle.includes(fa) || effectiveEx.name.includes(fa));
        if (isFocusHit && adjustedSets < 4) {
          adjustedSets += 1;
        }

        // Build equipment-compatible one-tap swap alternatives
        const alternatives: NonNullable<PlannedExercise['alternatives']> = [];
        for (const sw of compatibleSwaps) {
          if (sw.name === effectiveEx.name) continue;
          const swSearch = await this.retriever.search(sw.search_query, {
            cardTypes: ['exercise'],
            cardTopK: 1,
            chunkTopK: 1,
            claimTopK: 1,
            useVector: false,
          });
          const swCard = swSearch.cards[0]?.card;
          alternatives.push({
            name: sw.name,
            card_id: swCard?.card_id,
            reason: sw.reason,
            video_demo: resolveCardVideoDemo(this.knowledgeRepo, swCard),
          });
          if (alternatives.length >= 2) break;
        }
        if (alternatives.length === 0 && altCard) {
          alternatives.push({
            name: altCard.title,
            card_id: altCard.card_id,
            reason: '同部位替代动作（器械繁忙或关节不适时切换）',
            video_demo: resolveCardVideoDemo(this.knowledgeRepo, altCard),
          });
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
          card_id: matchedCard?.card_id,
          video_demo: videoDemo,
          alternatives: alternatives.length > 0 ? alternatives : undefined,
        });
      }

      const dayNotes =
        isFatLossOrRecomp && !isLegs
          ? '减脂/同步期有氧建议：力量训练后可安排 20–30 分钟「两层一步爬楼」（臀腿后侧链发力，下楼乘梯护膝）。'
          : undefined;

      days.push({
        day_index: dayTpl.day_index,
        day_label: dayTpl.day_label,
        focus: dayTpl.focus,
        warmups,
        exercises,
        notes: dayNotes,
      });
    }

    const existingPlans = this.trainingRepo.listTrainingPlans(profile.user_id);
    const nextVersion = existingPlans.length > 0 ? existingPlans[0]!.version + 1 : 1;
    const now = new Date().toISOString();

    const splitType = isHome
      ? useHomePpl
        ? '居家三分化循环（推/拉/下肢）'
        : '居家上下肢两日循环'
      : useUpperLower
        ? '新手友好 · 上下肢二分化循环'
        : '科学三分化循环（推/拉/下肢）';
    const recDays = options.daysPerWeek ?? (useUpperLower || (isHome && !useHomePpl) ? 3 : 4);
    const savedWeekdays = Array.isArray(
      (profile.preferences as Record<string, unknown>)?.training_weekdays,
    )
      ? ((profile.preferences as Record<string, unknown>).training_weekdays as unknown[])
          .map(Number)
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
      : [];
    const rawWeekdays =
      options.trainingWeekdays && options.trainingWeekdays.length > 0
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
      options.sessionDurationMin ?? (useUpperLower || (isHome && !useHomePpl) ? 45 : 60);
    const weeklyFreq = `每周 ${trainingWeekdays.length} 练（${scheduleText}），其余为休息恢复日`;

    const warmupDurationMin =
      hasShoulderIssue || hasLowerBodyIssue ? '10–12 分钟（含专项防伤激活）' : '8–10 分钟';
    const initialIntensity =
      profile.experience_level === 'beginner'
        ? '首周适应期守住 RPE 7–8（每组留 2–3 次余量），先用轻重量把动作轨道做稳，不追大重量'
        : '复合主项守住 RPE 8（留 2 次余量），孤立小动作稳态下做到 RPE 9 接近失速';
    const recommendedSplitReason = isHome
      ? '根据你的居家器械条件，匹配上下肢两日循环，单次耗时紧凑且覆盖全身大肌群。'
      : useUpperLower
        ? `结合你「${profile.experience_level === 'beginner' ? '新手起步' : `每周 ${recDays} 练`}」的评估结果，优先采用上下肢二分化：每周 2–3 练即可让每个肌群获得足够刺激与充分恢复，单次动作更精简、更容易坚持。`
        : `结合你「每周 ${recDays} 练 + 健身房完整器械」的评估结果，采用推 / 拉 / 下肢三分化，兼顾单次容量与各部位恢复节奏。`;

    const uniqueAdaptations = Array.from(new Set(equipmentAdaptations));
    let coachNote =
      focusAreas.length > 0
        ? `已针对你想重点强化的「${focusAreas.join('、')}」适当倾斜容量，并确保所有动作均匹配你手头可用器械；前两周先把动作轨迹做稳，再逐步加重。`
        : '所有动作均已按你的可用器械与伤病红线筛选匹配；前两周优先掌握发力感与节奏，不盲目追重量。';
    let aiGenerated = false;

    if (options.llmModel) {
      try {
        const prompt = `你是严谨的专业健身私教。请用 100-150 字中文，针对这位学员写一段真诚、具体的初评点评与首周执行建议（不要空话套话，不要用 Markdown 标题）：
- 性别/体重/身高：${profile.sex === 'male' ? '男' : '女'}，${profile.weight_kg ?? '未知'}kg，${profile.height_cm ?? '未知'}cm
- 目标：${profile.goal}，水平：${profile.experience_level}
- 每周可练：${recDays} 天，单次约 ${sessionDurationMin} 分钟
- 现有器械：${profile.equipment.join('、') || '完整健身房'}
- 重点想强化：${focusAreas.join('、') || '均衡发展'}
- 伤病/不适：${profile.injuries.join('、') || '无'}
- 本次分化：${splitType}
- 器械自动适配：${uniqueAdaptations.join('；') || '无须替换'}`;
        const aiRes = await generateText({
          model: options.llmModel,
          prompt,
          maxTokens: 260,
        });
        if (aiRes.text.trim()) {
          coachNote = aiRes.text.trim();
          aiGenerated = true;
        }
      } catch {
        // gracefully fall back to deterministic personalized note
      }
    }

    const payload: TrainingPlanPayload = {
      split_type: splitType,
      target_level: profile.experience_level,
      weekly_frequency: weeklyFreq,
      training_weekdays: trainingWeekdays,
      assessment_summary: {
        recommended_split_reason: recommendedSplitReason,
        warmup_duration_min: warmupDurationMin,
        initial_intensity: initialIntensity,
        session_duration_min: sessionDurationMin,
        recommended_days_per_week: recDays,
        equipment_adaptations: uniqueAdaptations,
        focus_areas: focusAreas,
        coach_note: coachNote,
        ai_generated: aiGenerated,
      },
      safety_guardrails: safetyGuardrails,
      fatigue_rules:
        '大重量复合主项守住 RPE 8（留 2 次余量）不盲目力竭；小重量孤立动作（侧平举/肱肌等）做到稳定前提下的真正失速；下肢日不安排力竭组。',
      source_card_id: isHome
        ? 'douyin_tanchengyi:program:home_upper_and_chest_triceps'
        : 'douyin_tanchengyi:program:ppl_2026_kaishangwang_tan',
      days,
    };

    const record: TrainingPlanRecord = {
      plan_id: `tp_${crypto.randomUUID().slice(0, 12)}`,
      user_id: profile.user_id,
      version: nextVersion,
      title: options.title ?? `${profile.display_name} 的 ${splitType}（v${nextVersion}）`,
      status: 'active',
      goal: profile.goal,
      split_type: splitType,
      payload,
      created_at: now,
      updated_at: now,
    };

    if (options.persist !== false) {
      this.trainingRepo.saveTrainingPlan(record, true);
    }
    return record;
  }

  generateAndSaveNutritionPlan(
    profile: UserProfileRecord,
    options: GenerateNutritionPlanOptions = {},
  ): NutritionPlanRecord {
    const weightKg = profile.weight_kg ?? (profile.sex === 'male' ? 75 : 58);
    const weeklyHours = options.weeklyTrainingHours ?? 5;

    const payload = calculateNutritionPlan({
      sex: profile.sex,
      weight_kg: weightKg,
      goal: profile.goal,
      weekly_training_hours: weeklyHours,
      body_type: options.bodyType,
      rest_day_carb_reduction: options.restDayCarbReduction,
    });

    const existing = this.trainingRepo.listNutritionPlans(profile.user_id);
    const nextVersion = existing.length > 0 ? existing[0]!.version + 1 : 1;
    const now = new Date().toISOString();

    const goalLabels: Record<string, string> = {
      fat_loss: '生活化减脂',
      bulking: '控脂增肌',
      recomp: '同步增肌减脂',
      strength: '力量突破',
      rehab: '康复恢复期',
    };

    const record: NutritionPlanRecord = {
      plan_id: `np_${crypto.randomUUID().slice(0, 12)}`,
      user_id: profile.user_id,
      version: nextVersion,
      title:
        options.title ??
        `${profile.display_name} 的${goalLabels[profile.goal] ?? profile.goal}饮食方案（v${nextVersion}）`,
      status: 'active',
      goal: profile.goal,
      payload,
      created_at: now,
      updated_at: now,
    };

    if (options.persist !== false) {
      this.trainingRepo.saveNutritionPlan(record, true);
    }
    return record;
  }

  /**
   * Swap an exercise in the user's active training plan with one of its alternatives
   * (e.g., when gym equipment is occupied or user switches to home gear).
   */
  async swapExerciseInActivePlan(
    userId: string,
    dayIndex: number,
    exerciseKey: string,
    alternativeName: string,
  ): Promise<TrainingPlanRecord | null> {
    const active = this.trainingRepo.getActiveTrainingPlan(userId);
    if (!active) return null;

    let changed = false;
    const updatedDays = active.payload.days.map((day) => {
      if (day.day_index !== dayIndex) return day;
      const nextExercises = day.exercises.map((ex) => {
        if (ex.exercise_key !== exerciseKey) return ex;
        const picked = ex.alternatives?.find((a) => a.name === alternativeName);
        if (!picked) return ex;
        changed = true;
        const previousAsAlt = {
          name: ex.name,
          card_id: ex.card_id,
          reason: '切换回原动作',
          video_demo: ex.video_demo,
        };
        const remainingAlts = (ex.alternatives ?? []).filter((a) => a.name !== alternativeName);
        return {
          ...ex,
          name: picked.name,
          card_id: picked.card_id ?? ex.card_id,
          video_demo: picked.video_demo ?? ex.video_demo,
          alternatives: [previousAsAlt, ...remainingAlts],
        };
      });
      return { ...day, exercises: nextExercises };
    });

    if (!changed) return active;

    const updatedRecord: TrainingPlanRecord = {
      ...active,
      payload: {
        ...active.payload,
        days: updatedDays,
      },
      updated_at: new Date().toISOString(),
    };
    this.trainingRepo.saveTrainingPlan(updatedRecord, true);
    return updatedRecord;
  }

  /**
   * In-workout troubleshooting: when user taps "没感觉 / 有痛感" on an exercise,
   * returns matching diagnosis cards & alternative exercises with direct video demo links.
   */
  async troubleshootExercise(exerciseName: string, symptom: string): Promise<{
    diagnoses: Array<{
      card_id: string;
      title: string;
      domain: string;
      summary: string;
      video_demo?: VideoDemoLink;
    }>;
    alternatives: Array<{
      card_id: string;
      title: string;
      cues: string[];
      video_demo?: VideoDemoLink;
    }>;
  }> {
    const diagRes = await this.retriever.search(`${exerciseName} ${symptom} 痛 代偿 诊断 改善`, {
      cardTypes: ['diagnosis'],
      cardTopK: 3,
      chunkTopK: 2,
      claimTopK: 2,
      useVector: false,
    });
    const altRes = await this.retriever.search(`${exerciseName} 替代 退阶 保护关节`, {
      cardTypes: ['exercise'],
      cardTopK: 3,
      chunkTopK: 1,
      claimTopK: 1,
      useVector: false,
    });

    return {
      diagnoses: diagRes.cards.map((c) => ({
        card_id: c.card.card_id,
        title: c.card.title,
        domain: c.card.domain,
        summary: String(
          c.card.payload.symptom ||
            c.card.payload.root_cause ||
            c.card.payload.solution ||
            JSON.stringify(c.card.payload).slice(0, 160),
        ),
        video_demo: resolveCardVideoDemo(this.knowledgeRepo, c.card),
      })),
      alternatives: altRes.cards.map((c) => ({
        card_id: c.card.card_id,
        title: c.card.title,
        cues: extractCuesFromCard(c.card, []),
        video_demo: resolveCardVideoDemo(this.knowledgeRepo, c.card),
      })),
    };
  }
}
