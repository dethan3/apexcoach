import type { DailyLogRecord, UserProfileRecord } from '@apexcoach/shared';
import { commitFatLossChallenge, idbDateRange, idbDelete, idbGet, saveChallengeCardio } from './idb';
import { toLocalIsoDate } from './progress';

export const CHALLENGE_TITLE = '年前减脂大作战';
export const CHALLENGE_DAYS = 30;
export const CHALLENGE_ROUNDS = Math.ceil(CHALLENGE_DAYS / 10);
export const CHALLENGE_VIDEO = 'https://www.bilibili.com/video/BV1HCU2zgE6t';
export const CHALLENGE_CARD = 'bilibili_tanchengyi:program:40day_urgent_fat_loss_ppl_and_stairs';

export const CARDIO_ACTIVITIES = {
  stairs: '爬楼',
  incline_walk: '爬坡走',
  brisk_walk: '快走',
  jog: '慢跑',
  jump_rope: '跳绳',
} as const;

export interface CardioSchedule {
  activity: keyof typeof CARDIO_ACTIVITIES;
  weekdays: number[];
  minutes: number;
}

export const DEFAULT_CARDIO_SCHEDULE: CardioSchedule = {
  activity: 'stairs', weekdays: [1, 2, 3, 4, 5, 6], minutes: 30,
};

export type ScheduledCardio = {
  activity: CardioSchedule['activity'];
  minutes: number;
  loggedMinutes: number | null;
  afterStrength: boolean;
};

export interface FatLossChallenge {
  userId: string;
  mode: 'cardio' | 'alongside' | 'combined' | 'challenge';
  startDate: string;
  planId: string | null;
  previousPlanId?: string | null;
  suspendedPlanIds?: string[];
  withdrawnOn?: string | null;
  cardioSchedule?: CardioSchedule;
  cardio: Record<string, number>;
}

const LEGACY_CHALLENGE_PREFIX = 'fat_loss_challenge_40:';

export function fatLossChallengeKey(userId: string) {
  return `fat_loss_challenge_30:${userId}`;
}

function dayTime(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function dateAfter(start: string, offset: number) {
  return new Date(dayTime(start) + offset * 86_400_000).toISOString().slice(0, 10);
}

export function challengeDay(start: string, today = toLocalIsoDate()) {
  return Math.max(0, (dayTime(today) - dayTime(start)) / 86_400_000 + 1);
}

export function scheduledChallengeCardio(enrollment: FatLossChallenge | null, date: string, afterStrength: boolean): ScheduledCardio | null {
  if (!enrollment || enrollment.withdrawnOn || !enrollment.cardioSchedule) return null;
  const day = challengeDay(enrollment.startDate, date);
  if (day < 1 || day > CHALLENGE_DAYS) return null;
  const { activity, weekdays, minutes } = enrollment.cardioSchedule;
  const weekday = new Date(dayTime(date)).getUTCDay() || 7;
  if (!weekdays.includes(weekday)) return null;
  return { activity, minutes, afterStrength, loggedMinutes: enrollment.cardio[date] ?? null };
}

export async function getFatLossChallenge(userId: string) {
  // Purge legacy 40-day challenge record once so everyone starts fresh on the 30-day sprint
  const legacyKey = `${LEGACY_CHALLENGE_PREFIX}${userId}`;
  const legacy = await idbGet<{ value: FatLossChallenge }>('meta', legacyKey);
  if (legacy) {
    await idbDelete('meta', legacyKey).catch(() => {});
    setSummaryChallengeHidden(false);
  }

  const row = await idbGet<{ value: FatLossChallenge }>('meta', fatLossChallengeKey(userId));
  const enrollment = row?.value ?? null;
  if (!enrollment || enrollment.mode === 'cardio') return enrollment;
  return commitFatLossChallenge(fatLossChallengeKey(userId), enrollment, DEFAULT_CARDIO_SCHEDULE, null, CHALLENGE_CARD, 'migrate');
}

export async function joinFatLossChallenge(
  userId: string,
  schedule: CardioSchedule,
  participant?: { displayName: string },
  editing = false,
) {
  const weekdays = [...new Set(schedule.weekdays)].sort((a, b) => a - b);
  if (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)
    || !Object.hasOwn(CARDIO_ACTIVITIES, schedule.activity) || ![20, 30, 40].includes(schedule.minutes)) {
    throw new Error('请选择有效的有氧安排');
  }
  const existingEnrollment = await getFatLossChallenge(userId);
  if (existingEnrollment && challengeDay(existingEnrollment.startDate) > CHALLENGE_DAYS) {
    throw new Error('这期挑战已经结束，仍可查看复盘');
  }
  const previous = await idbGet<UserProfileRecord>('profiles', userId);
  const now = new Date().toISOString();
  const newProfile: UserProfileRecord | null = !previous && participant ? {
    user_id: userId,
    display_name: participant.displayName.trim(),
    sex: 'unspecified',
    age: null,
    height_cm: null,
    weight_kg: null,
    body_fat_pct: null,
    goal: 'fat_loss',
    experience_level: 'beginner',
    equipment: [],
    injuries: [],
    preferences: {},
    created_at: now,
    updated_at: now,
  } : null;
  if (!(previous ?? newProfile)?.display_name) throw new Error('请先填写训练档案');

  const enrollment: FatLossChallenge = {
    userId, mode: 'cardio', startDate: toLocalIsoDate(), planId: null, cardio: {},
  };
  const saved = await commitFatLossChallenge(
    fatLossChallengeKey(userId), enrollment, { ...schedule, weekdays }, newProfile,
    CHALLENGE_CARD, editing ? 'edit' : 'join',
  );
  return { enrollment: saved, profileCreated: newProfile !== null };
}

export async function recordChallengeCardio(enrollment: FatLossChallenge, minutes: number) {
  const today = toLocalIsoDate();
  const day = challengeDay(enrollment.startDate, today);
  if (day < 1 || day > CHALLENGE_DAYS || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    throw new Error('请填写今天实际完成的分钟数');
  }
  return saveChallengeCardio(fatLossChallengeKey(enrollment.userId), today, minutes);
}

export async function getChallengeProgress(enrollment: FatLossChallenge) {
  const today = toLocalIsoDate();
  const lastDate = dateAfter(enrollment.startDate, CHALLENGE_DAYS - 1);
  const end = enrollment.withdrawnOn ?? today;
  const through = end < lastDate ? end : lastDate;
  const logs = await idbDateRange<DailyLogRecord>('daily_logs', enrollment.userId, enrollment.startDate, through);
  const rounds = Array.from({ length: CHALLENGE_ROUNDS }, (_, index) => {
    const from = dateAfter(enrollment.startDate, index * 10);
    const to = dateAfter(from, 9);
    const entries = Object.entries(enrollment.cardio)
      .filter(([date]) => date >= from && date <= to && date <= through);
    const weighIns = logs.filter((entry) => entry.log_date >= from && entry.log_date <= to && entry.weight_kg != null);
    const weightChange = weighIns.length >= 2 ? weighIns.at(-1)!.weight_kg! - weighIns[0]!.weight_kg! : null;
    return { from, days: entries.length, cardio: entries.reduce((total, [, minutes]) => total + minutes, 0), weightChange };
  });
  return {
    today, day: challengeDay(enrollment.startDate, today), lastDate, rounds,
    morningRecordedToday: logs.some((entry) => entry.log_date === today),
    cardioToday: enrollment.cardio[today],
  };
}

const SUMMARY_CHALLENGE_HIDDEN_KEY = 'apexcoach_fat_loss_summary_hidden';
const LEGACY_BANNER_HIDDEN_KEY = 'apexcoach_fat_loss_banner_hidden';

export function isSummaryChallengeHidden(): boolean {
  try {
    return (
      localStorage.getItem(SUMMARY_CHALLENGE_HIDDEN_KEY) === '1' ||
      localStorage.getItem(LEGACY_BANNER_HIDDEN_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function setSummaryChallengeHidden(hidden: boolean): void {
  try {
    if (hidden) {
      localStorage.setItem(SUMMARY_CHALLENGE_HIDDEN_KEY, '1');
      localStorage.setItem(LEGACY_BANNER_HIDDEN_KEY, '1');
    } else {
      localStorage.removeItem(SUMMARY_CHALLENGE_HIDDEN_KEY);
      localStorage.removeItem(LEGACY_BANNER_HIDDEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}
