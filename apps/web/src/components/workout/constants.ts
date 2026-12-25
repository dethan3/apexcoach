export const BEGINNER_GLOSSARY = [
  {
    term: 'RPE（自觉疲劳度 1–10）',
    plain:
      '衡量这组有多累：RPE 8 = 做完感觉还能再标准做 2 次（卧推/深蹲/硬拉等主项守住 RPE 8 最安全）；RPE 9 = 还能做 1 次；RPE 10 = 彻底做不动。',
  },
  {
    term: '第一组到底放多少公斤？（试重法则）',
    plain:
      '杠铃动作先从空杆（20kg）试起；固定器械/下拉从 2–3 片配重试起；哑铃男生约 6–10kg、女生约 2.5–5kg 起步。找到「做完目标次数后还能留 2 次余量」的重量即可，第一周宁轻勿重。',
  },
  {
    term: '1RM（估算最大单次重量）',
    plain:
      '理论上拼尽全力只能做 1 次的重量。系统会自动按你的重量和次数估算，用来追踪你有没有变强，新手不需要亲自去测极限重量。',
  },
  {
    term: '稳定力竭 vs 借力硬凑',
    plain:
      '保持身体不晃、不耸肩、不塌腰的前提下，推/拉速度明显变慢甚至抬不起来就停组，绝不靠甩身体凑次数。',
  },
  {
    term: '髋铰链（硬拉 / 俯身核心）',
    plain:
      '想象双手提着东西，用屁股往后推去关身后的一扇门——背部全程保持一条直线不弯腰，大腿后侧有明显拉扯感。',
  },
  {
    term: '足背屈受限 / 脚跟垫片',
    plain:
      '深蹲蹲下去时如果脚后跟容易翘起或屁股容易眨眼，直接在双脚后跟各垫一块 2.5kg 小杠铃片，立刻就能稳很多。',
  },
] as const;

export const RPE_OPTIONS = [
  { val: '7', label: '轻松', sub: '7' },
  { val: '8', label: '刚好', sub: '8' },
  { val: '9', label: '吃力', sub: '9' },
  { val: '10', label: '极限', sub: '10' },
] as const;

export function stepNumberValue(raw: string, delta: number, min = 0): string {
  const num = Number(raw);
  const base = Number.isFinite(num) && raw !== '' ? num : 0;
  const next = Math.max(min, Math.round((base + delta) * 10) / 10);
  return String(next);
}
