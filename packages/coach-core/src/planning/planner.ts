import crypto from 'node:crypto';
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
  isHomeWorkout?: boolean;
  title?: string;
}

export interface GenerateNutritionPlanOptions {
  weeklyTrainingHours?: number;
  bodyType?: BodyType;
  restDayCarbReduction?: number;
  title?: string;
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
  const cit = card.citations[0]!;
  const video = repo.getVideoById(cit.video_id);
  if (!video) return undefined;
  const src = repo.getSourceMap().get(video.source_id);
  return buildVideoDemoLink({
    video_id: video.video_id,
    platform: src?.platform ?? 'douyin',
    creator_name: src?.creator_name ?? video.source_id,
    video_title: video.title,
    url: video.url,
    publish_date: cit.publish_date || video.publish_date,
    start_ts: cit.start_ts,
    end_ts: cit.end_ts,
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

    const shoulderRehabRes = hasShoulderIssue
      ? await this.retriever.search('卧推肩痛 泡沫轴 冈上肌 弹力带 热身激活', {
          domains: ['rehab'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        })
      : null;
    const shoulderRehabCard = shoulderRehabRes?.cards[0]?.card;
    const shoulderRehabDemo = resolveCardVideoDemo(this.knowledgeRepo, shoulderRehabCard);

    const lowerRehabRes = hasLowerBodyIssue
      ? await this.retriever.search('深蹲 足背屈 腰酸 髋活动度 热身', {
          domains: ['rehab'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        })
      : null;
    const lowerRehabCard = lowerRehabRes?.cards[0]?.card;
    const lowerRehabDemo = resolveCardVideoDemo(this.knowledgeRepo, lowerRehabCard);

    const templateDays = isHome ? HOME_DAYS : GYM_PPL_DAYS;
    const days: PlannedTrainingDay[] = [];

    for (const dayTpl of templateDays) {
      const warmups: WarmupItem[] = [];
      const isPushOrUpper = /推|胸|肩|上肢/.test(dayTpl.day_label);
      const isLegs = /下肢|腿/.test(dayTpl.day_label);

      if (isPushOrUpper) {
        warmups.push({
          name: '弹力带水平外展 + 小幅张力绕肩',
          prescription: '2 组 × 15-20 次',
          purpose: '润滑肩关节囊、激活后束与肩袖外旋',
          card_id: shoulderRehabCard?.card_id,
          video_demo: shoulderRehabDemo,
        });
        if (hasShoulderIssue) {
          warmups.push({
            name: '俯卧胸抵泡沫轴 T/W 字抬手腕 + 龙门架冈上肌 30° 外展',
            prescription: '2-3 组 × 15-20 次',
            purpose: '针对肩部不适护栏：激活肩胛后缩与冈上肌稳定',
            card_id: shoulderRehabCard?.card_id,
            video_demo: shoulderRehabDemo,
          });
        }
      } else if (isLegs) {
        warmups.push({
          name: '髋关节动态打开 + 脚踝背屈松动 + 轻重量单腿激活',
          prescription: '2 组 × 10-12 次/侧',
          purpose: '提升髋膝踝活动度，预防深蹲腰酸与膝代偿',
          card_id: lowerRehabCard?.card_id,
          video_demo: lowerRehabDemo,
        });
      } else {
        warmups.push({
          name: '弹力带沉肩下拉 + 胸椎旋转激活',
          prescription: '2 组 × 15 次',
          purpose: '建立背阔肌神经募集，减少斜方与二头代偿',
        });
      }

      const exercises: PlannedExercise[] = [];
      for (const ex of dayTpl.exercises) {
        const searchRes = await this.retriever.search(ex.search_query, {
          cardTypes: ['exercise'],
          cardTopK: 2,
          chunkTopK: 1,
          claimTopK: 1,
          useVector: false,
        });
        const matchedCard = searchRes.cards[0]?.card;
        const altCard = searchRes.cards[1]?.card;
        const videoDemo = resolveCardVideoDemo(this.knowledgeRepo, matchedCard);
        const cues = extractCuesFromCard(matchedCard, ex.fallback_cues);

        // Adjust sets slightly for beginners
        const adjustedSets =
          profile.experience_level === 'beginner' ? Math.max(3, ex.sets - 1) : ex.sets;

        exercises.push({
          exercise_key: ex.exercise_key,
          name: ex.name,
          target_muscle: ex.target_muscle,
          sets: adjustedSets,
          rep_range: ex.rep_range,
          target_rpe: ex.target_rpe,
          rest_sec: ex.rest_sec,
          progression_rule: ex.progression_rule,
          cues,
          card_id: matchedCard?.card_id,
          video_demo: videoDemo,
          alternatives: altCard
            ? [
                {
                  name: altCard.title,
                  card_id: altCard.card_id,
                  reason: '同部位替代动作（器械繁忙或关节不适时切换）',
                  video_demo: resolveCardVideoDemo(this.knowledgeRepo, altCard),
                },
              ]
            : undefined,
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

    const existingPlans = this.trainingRepo.listTrainingPlans(profile.user_id);
    const nextVersion = existingPlans.length > 0 ? existingPlans[0]!.version + 1 : 1;
    const now = new Date().toISOString();

    const splitType = isHome ? '居家上下肢两日循环' : '科学三分化循环（推/拉/下肢）';
    const weeklyFreq =
      options.daysPerWeek && options.daysPerWeek <= 3
        ? `每周 ${options.daysPerWeek} 练（练 1 休 1 动态恢复）`
        : '推荐练 3 休 1 或每周 4-5 练（遇客观疲劳信号果断插休）';

    const payload: TrainingPlanPayload = {
      split_type: splitType,
      target_level: profile.experience_level,
      weekly_frequency: weeklyFreq,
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

    this.trainingRepo.saveTrainingPlan(record, true);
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

    this.trainingRepo.saveNutritionPlan(record, true);
    return record;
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
