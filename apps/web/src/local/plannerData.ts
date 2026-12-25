export interface SwapCandidate {
  name: string;
  search_query: string;
  req: 'barbell' | 'cable' | 'dumbbell' | 'band' | 'bodyweight';
  reason: string;
  cues: string[];
}

export interface ExerciseBlueprint {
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

export interface DayBlueprint {
  day_index: number;
  day_label: string;
  focus: string;
  exercises: ExerciseBlueprint[];
}

export const SWAP_LIBRARY: Record<string, SwapCandidate[]> = {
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

export const GYM_PPL_DAYS: DayBlueprint[] = [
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

export const UPPER_LOWER_DAYS: DayBlueprint[] = [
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

export const HOME_DAYS: DayBlueprint[] = [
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

export const HOME_PPL_DAYS: DayBlueprint[] = [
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
