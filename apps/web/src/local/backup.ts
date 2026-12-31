import { buildVideoDemoLink } from '@apexcoach/shared';
import { calculateNutritionPlan } from './calculators';
import { BACKUP_KEYS, type LocalBackupPayload, type StoreName } from './idb';

export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

type Row = Record<string, unknown>;
type Check = (value: unknown) => boolean;

function record(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const string: Check = (value) => typeof value === 'string';
const number: Check = (value) => typeof value === 'number' && Number.isFinite(value);
const boolean: Check = (value) => typeof value === 'boolean';
const date: Check = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const timestamp: Check = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const id: Check = (value) => typeof value === 'string' && value.trim().length > 0;
const nullable = (check: Check): Check => (value) => value === null || check(value);
const optional = (check: Check): Check => (value) => value === undefined || check(value);
const list = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);
const choice = (...values: string[]): Check => (value) => typeof value === 'string' && values.includes(value);
const shape = (fields: Record<string, Check>): Check => (value) =>
  record(value) && Object.entries(fields).every(([key, check]) => check(value[key]));

const nullableNumber = nullable(number);
const strings = list(string);
const owner = { user_id: id, created_at: timestamp };
const plan = { ...owner, version: number, title: string, status: choice('active', 'archived'), goal: string, updated_at: timestamp };
const period = choice('10_day', '4_week');
const macros = shape({ calories_kcal: number, carbs_g: number, protein_g: number, fat_g: number });
const meals = list(shape({
  meal_name: string, timing: string, items: list(shape({ food: string, amount_g: number, unit: string })),
  est_carbs_g: number, est_protein_g: number, est_fat_g: number,
}));
const avatar = (value: unknown) => typeof value === 'string' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value);
const challenge = shape({
  userId: id, mode: choice('alongside', 'combined', 'challenge', 'cardio'), startDate: date, planId: nullable(id),
  previousPlanId: optional(nullable(id)), suspendedPlanIds: optional(list(id)), withdrawnOn: optional(nullable(date)),
  cardioSchedule: optional(shape({
    activity: choice('stairs', 'incline_walk', 'brisk_walk', 'jog', 'jump_rope'),
    minutes: (value) => value === 20 || value === 30 || value === 40,
    weekdays: (value) => Array.isArray(value) && value.length > 0 && new Set(value).size === value.length
      && value.every((day) => Number.isInteger(day) && day >= 1 && day <= 7),
  })),
  cardio: (value) => record(value) && Object.entries(value).every(([day, mins]) =>
    date(day) && typeof mins === 'number' && Number.isInteger(mins) && mins >= 1 && mins <= 240),
});
const stores = Object.keys(BACKUP_KEYS) as StoreName[];
const emptyLogFields = {
  weight_kg: null, morning_hr: null, grip_strength_kg: null, hrv_ms: null,
  sleep_hours: null, sleep_quality: null, rpe: null, soreness_notes: '',
  training_summary: '', nutrition_summary: '', notes: '',
} as const;
type NutritionInputs = Parameters<typeof calculateNutritionPlan>[0];
const validNutritionInputs = shape({
  sex: choice('male', 'female', 'private', 'unspecified'),
  weight_kg: number,
  goal: choice('fat_loss', 'bulking', 'recomp', 'strength', 'rehab'),
  weekly_training_hours: number,
  body_type: optional(choice('easy_gain', 'balanced', 'hard_gain')),
});

type VideoSource = Omit<Parameters<typeof buildVideoDemoLink>[0], 'start_ts' | 'end_ts'>;
const sourceFields = ['video_id', 'video_title', 'platform', 'creator_name', 'url', 'publish_date'] as const;

function mapVideoDemos(value: unknown, map: (demo: unknown) => unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => mapVideoDemos(item, map));
  if (!record(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key, key === 'video_demo' ? map(item) : mapVideoDemos(item, map),
  ]));
}

function readVideoSource(value: unknown): VideoSource | undefined {
  if (!record(value) || sourceFields.some((field) => typeof value[field] !== 'string')) return undefined;
  return Object.fromEntries(sourceFields.map((field) => [field, value[field]])) as VideoSource;
}

function compactBackup(snapshot: LocalBackupPayload) {
  const plans = mapVideoDemos(snapshot.data.training_plans, () => undefined);
  const logs = snapshot.data.daily_logs.map((log) => Object.fromEntries(
    Object.entries(log).filter(([key, value]) => !Object.hasOwn(emptyLogFields, key)
      || emptyLogFields[key as keyof typeof emptyLogFields] !== value),
  ));
  const includedStores = stores.filter((store) => store !== 'nutrition_plans');
  const counts = Object.fromEntries(includedStores.map((store) => [store, snapshot.data[store].length]));
  const sections = { ...snapshot.data, training_plans: plans, daily_logs: logs };
  const data = Object.fromEntries(includedStores.filter((store) => snapshot.data[store].length > 0)
    .map((store) => [store, sections[store]]));
  return {
    app: snapshot.app, schema_version: 4, exported_at: snapshot.exported_at, counts,
    data,
  };
}

function expandBackup(value: Row): Row {
  if (!record(value.counts) || !record(value.data)
    || (value.video_sources !== undefined && !Array.isArray(value.video_sources))) {
    throw new Error('备份内容不完整，当前数据已保留');
  }
  const data: Row = {};
  for (const store of stores) {
    if (value.schema_version === 4 && store === 'nutrition_plans') {
      data[store] = [];
      continue;
    }
    const count = value.counts[store];
    const rows = Object.hasOwn(value.data, store) ? value.data[store] : count === 0 ? [] : undefined;
    if (!Array.isArray(rows) || rows.length !== count) throw new Error('备份记录数量不匹配，当前数据已保留');
    data[store] = rows;
  }
  const sources = (value.video_sources ?? []) as unknown[];
  data.training_plans = mapVideoDemos(data.training_plans, (demo) => {
    if (!Array.isArray(demo)) return demo;
    const [index, start, end] = demo;
    const source = Number.isInteger(index) ? readVideoSource(sources[index as number]) : undefined;
    if (!source || demo.length !== 3 || typeof start !== 'string' || typeof end !== 'string') {
      throw new Error('备份中的动作视频引用不完整，当前数据已保留');
    }
    return buildVideoDemoLink({ ...source, start_ts: start, end_ts: end });
  });
  data.nutrition_plans = (data.nutrition_plans as unknown[]).map((row) => {
    if (!record(row) || !Object.hasOwn(row, 'nutrition_inputs')) return row;
    const { nutrition_inputs, ...metadata } = row;
    if (Object.hasOwn(row, 'payload') || !validNutritionInputs(nutrition_inputs)) {
      throw new Error('备份中的营养方案参数不完整，当前数据已保留');
    }
    return { ...metadata, payload: calculateNutritionPlan(nutrition_inputs as NutritionInputs) };
  });
  data.daily_logs = (data.daily_logs as unknown[]).map((row) => record(row) ? { ...emptyLogFields, ...row } : row);
  return { app: value.app, exported_at: value.exported_at, schema_version: 1, data };
}

const validateRow: Record<StoreName, Check> = {
  profiles: shape({
    ...owner, updated_at: timestamp, display_name: string, sex: choice('male', 'female', 'private', 'unspecified'),
    age: nullableNumber, height_cm: nullableNumber, weight_kg: nullableNumber, body_fat_pct: nullableNumber,
    goal: string, experience_level: string, equipment: strings, injuries: strings, preferences: record,
  }),
  training_plans: shape({
    ...plan, split_type: string,
    payload: shape({
      split_type: string, safety_guardrails: strings, fatigue_rules: string, training_weekdays: optional(list(number)),
      days: list(shape({
        day_index: number, day_label: string, focus: string,
        warmups: list(shape({ name: string, prescription: string, purpose: string })),
        exercises: list(shape({
          exercise_key: id, name: string, sets: number, rest_sec: number, cues: strings,
          alternatives: optional(list(shape({ name: string }))),
        })),
      })),
    }),
  }),
  nutrition_plans: shape({
    ...plan,
    payload: shape({
      training_day: macros, rest_day: macros, high_carb_refeed_day: optional(macros),
      meals, rest_day_meals: optional(meals), high_carb_meals: optional(meals),
      supplements: list(shape({ name: string, dosage: string, timing: string, note: string })),
      citations: strings,
    }),
  }),
  workout_sessions: shape({
    ...owner, session_date: date, day_label: string, duration_min: nullableNumber,
    overall_rpe: nullableNumber, total_tonnage_kg: number, pain_reported: boolean,
    sets: list(shape({
      set_id: id, session_id: id, exercise_key: id, exercise_name: string, set_number: number,
      weight_kg: number, reps: number, rpe: nullableNumber, is_warmup: boolean, pain_flag: boolean, notes: string,
    })),
  }),
  daily_logs: shape({
    ...owner, log_date: date, weight_kg: nullableNumber, sleep_hours: nullableNumber,
    morning_hr: nullableNumber, grip_strength_kg: nullableNumber,
  }),
  body_metrics: shape({
    ...owner, measured_date: date, weight_kg: nullableNumber, body_fat_pct: nullableNumber,
    waist_cm: nullableNumber, chest_cm: nullableNumber, arm_cm: nullableNumber, thigh_cm: nullableNumber, notes: string,
  }),
  review_reports: shape({
    ...owner, period_type: period, start_date: date, end_date: date,
    payload: shape({
      period_type: period, start_date: date, end_date: date, sessions_completed: number, total_tonnage_kg: number,
      weight_trend: shape({ verdict: string, delta_kg: nullableNumber }),
      fatigue: shape({ light: choice('green', 'yellow', 'red'), headline: string, reasons: strings }),
      exercise_progress: list(shape({
        exercise_key: id, exercise_name: string, sessions_count: number, latest_est_1rm: number, delta_1rm_kg: number,
      })),
      pain_alerts: strings, prescriptions: strings,
    }),
  }),
  meta: (value) => record(value) && Object.hasOwn(value, 'value') && (
    value.key !== 'local_account' || shape({
      ...owner, username: id, display_name: string, role: choice('member', 'admin'),
      last_login_at: nullable(timestamp), avatar_data_url: optional(nullable(avatar)),
    })(value.value)
  ) && (
    typeof value.key !== 'string' ||
    (!value.key.startsWith('fat_loss_challenge_30:') && !value.key.startsWith('fat_loss_challenge_40:')) ||
    challenge(value.value)
  ),
};

export function validateBackup(value: unknown): LocalBackupPayload {
  if (record(value) && value.app === 'ApexCoach' && (value.schema_version === 2 || value.schema_version === 3 || value.schema_version === 4)) {
    value = expandBackup(value);
  }
  if (!record(value) || value.app !== 'ApexCoach' || value.schema_version !== 1 || !timestamp(value.exported_at) || !record(value.data)) {
    throw new Error('请选择 ApexCoach 导出的有效备份文件');
  }

  for (const store of stores) {
    const rows = Object.hasOwn(value.data, store) ? value.data[store] : undefined;
    const seen = new Set<string>();
    if (!Array.isArray(rows)) throw new Error('备份内容不完整，当前数据已保留');
    for (const row of rows) {
      const key: unknown = record(row) && row[BACKUP_KEYS[store]];
      if (typeof key !== 'string' || !key.trim() || seen.has(key) || !validateRow[store](row)) {
        throw new Error('备份含有无效或重复的记录，当前数据已保留');
      }
      seen.add(key);
    }
  }
  return value as unknown as LocalBackupPayload;
}

export async function readBackup(file: Blob): Promise<LocalBackupPayload> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件超过 50 MB');
  let value: unknown;
  try {
    value = JSON.parse(await file.text());
  } catch {
    throw new Error('无法读取备份文件，当前数据已保留');
  }
  return validateBackup(value);
}

export function backupBlob(snapshot: LocalBackupPayload) {
  const file = new Blob([JSON.stringify(compactBackup(snapshot))], { type: 'application/json' });
  if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件超过 50 MB');
  return file;
}

export function backupFileName(timestamp: string) {
  return `apexcoach-backup-${new Date(timestamp).toISOString().replace(/[:.]/g, '-')}.json`;
}
