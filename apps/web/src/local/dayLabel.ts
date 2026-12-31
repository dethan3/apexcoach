export interface ParsedDayLabel {
  dayTag: string | null;
  title: string;
  muscles: string[];
}

/**
 * Splits structured day labels like "Day 3：居家下肢与核心（臀 + 腿 + 腹）"
 * into a clean badge ("Day 3"), concise title ("居家下肢与核心"),
 * and target muscle tags (["臀", "腿", "腹"]).
 */
export function parseDayLabel(raw?: string | null): ParsedDayLabel {
  const text = (raw ?? '').trim();
  if (!text) return { dayTag: null, title: '今日训练', muscles: [] };

  let rest = text;
  let dayTag: string | null = null;

  const tagMatch = rest.match(/^(Day\s*\d+|第\s*\d+\s*天)\s*[：:·\-]?\s*/i);
  if (tagMatch) {
    dayTag = tagMatch[1]!.replace(/\s+/g, ' ').trim();
    rest = rest.slice(tagMatch[0].length).trim();
  }

  let muscles: string[] = [];
  const parenMatch = rest.match(/[（(]([^）)]+)[）)]\s*$/);
  if (parenMatch) {
    muscles = parenMatch[1]!
      .split(/\s*[+＋/、·,，]\s*/)
      .map((item) => item.trim())
      .filter(Boolean);
    rest = rest.slice(0, parenMatch.index).trim();
  }

  return {
    dayTag,
    title: rest || text,
    muscles,
  };
}

/**
 * Returns a single Chinese summary character representing the day's strength focus
 * for compact weekly rhythm circles (never uses ambiguous day numbers or overwrites rest days).
 */
export function rhythmDayChar(dayLabel?: string | null, workoutCount = 0): string {
  if (workoutCount > 1) return '多';
  if (!dayLabel) return '休';

  const hasPush = /推/.test(dayLabel);
  const hasPull = /拉/.test(dayLabel);
  const hasLegs = /下肢|腿|臀/.test(dayLabel);
  const hasUpper = /上肢/.test(dayLabel);

  if (hasLegs && (hasPull || hasPush || hasUpper)) return '全';
  if (/全身|综合/.test(dayLabel)) return '全';
  if (hasPush && !hasPull) return '推';
  if (hasPull && !hasPush) return '拉';
  if (hasLegs) return '腿';
  if (hasUpper) return '上';
  if (/胸/.test(dayLabel)) return '胸';
  if (/背/.test(dayLabel)) return '背';
  if (/肩/.test(dayLabel)) return '肩';
  if (/臂|二头|三头/.test(dayLabel)) return '臂';
  if (/核心|腹/.test(dayLabel)) return '核';

  const { title } = parseDayLabel(dayLabel);
  const firstCjk = title.match(/[\u4e00-\u9fa5]/);
  return firstCjk ? firstCjk[0] : '练';
}
