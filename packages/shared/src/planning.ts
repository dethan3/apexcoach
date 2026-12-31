/**
 * Domain models for Training Plans, Nutrition Plans, Workout Logging,
 * Body Metrics, and 10-Day / 4-Week Progress Verification Reports.
 */

import type { ProfileSex } from './schemas.js';

export type VideoOrientation = 'portrait' | 'landscape';

export interface VideoDemoLink {
  video_id: string;
  platform: string;
  creator_name: string;
  video_title: string;
  url: string;
  /** Platform-aware URL (adds ?t=sec for Bilibili/YouTube; original URL for Douyin) */
  jump_url: string;
  publish_date: string;
  start_ts: string;
  end_ts: string;
  citation_tag: string;
  /** Human-readable cue when platform doesn't support deep-link timestamps (e.g. Douyin) */
  timestamp_hint: string;
  /** Detected source aspect orientation so the player auto-matches portrait vs landscape */
  orientation?: VideoOrientation;
}

export function parseTimestampToSeconds(ts: string): number {
  const parts = ts
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return 0;
}

export function buildVideoDemoLink(input: {
  video_id: string;
  platform: string;
  creator_name: string;
  video_title: string;
  url: string;
  publish_date: string;
  start_ts: string;
  end_ts: string;
  orientation?: VideoOrientation;
}): VideoDemoLink {
  const seconds = parseTimestampToSeconds(input.start_ts);
  let jumpUrl = input.url;
  let timestampHint = `建议拖动至 ${input.start_ts}–${input.end_ts}`;

  if (input.url && seconds > 0) {
    const lowerPlatform = input.platform.toLowerCase();
    if (lowerPlatform === 'bilibili' || input.url.includes('bilibili.com')) {
      const sep = input.url.includes('?') ? '&' : '?';
      jumpUrl = `${input.url}${sep}t=${seconds}`;
      timestampHint = `直达 ${input.start_ts} 播放`;
    } else if (
      lowerPlatform === 'youtube' ||
      input.url.includes('youtube.com') ||
      input.url.includes('youtu.be')
    ) {
      const sep = input.url.includes('?') ? '&' : '?';
      jumpUrl = `${input.url}${sep}t=${seconds}s`;
      timestampHint = `直达 ${input.start_ts} 播放`;
    }
  }

  return {
    ...input,
    jump_url: jumpUrl,
    citation_tag: `[${input.publish_date.slice(0, 10)} ${input.start_ts}]`,
    timestamp_hint: timestampHint,
  };
}

// ===== Training Plan =====

export interface PlannedExercise {
  exercise_key: string;
  name: string;
  target_muscle: string;
  sets: number;
  rep_range: string;
  target_rpe: string;
  rest_sec: number;
  progression_rule: string;
  cues: string[];
  card_id?: string;
  video_demo?: VideoDemoLink;
  alternatives?: Array<{
    name: string;
    card_id?: string;
    reason: string;
    video_demo?: VideoDemoLink;
  }>;
}

export interface WarmupItem {
  name: string;
  prescription: string;
  purpose: string;
  card_id?: string;
  video_demo?: VideoDemoLink;
}

export interface PlannedTrainingDay {
  day_index: number;
  day_label: string;
  focus: string;
  warmups: WarmupItem[];
  exercises: PlannedExercise[];
  notes?: string;
}

export interface PlanAssessmentSummary {
  recommended_split_reason: string;
  warmup_duration_min: string;
  initial_intensity: string;
  session_duration_min: number;
  recommended_days_per_week: number;
  equipment_adaptations?: string[];
  focus_areas?: string[];
  coach_note?: string;
  ai_generated?: boolean;
}

export interface CalendarDaySlot {
  date: string; // YYYY-MM-DD
  weekday: number; // 1 (Mon) .. 7 (Sun)
  weekday_label: string; // 周一 .. 周日
  is_today: boolean;
  is_rest_day: boolean;
  completed: boolean;
  day_index: number | null;
  day_label: string | null;
  short_label: string | null;
}

export interface TrainingPlanPayload {
  split_type: string;
  target_level: string;
  weekly_frequency: string;
  training_weekdays?: number[]; // 1=Mon .. 7=Sun
  assessment_summary?: PlanAssessmentSummary;
  safety_guardrails: string[];
  fatigue_rules: string;
  source_card_id?: string;
  days: PlannedTrainingDay[];
}

export interface TrainingPlanRecord {
  plan_id: string;
  user_id: string;
  version: number;
  title: string;
  status: 'active' | 'archived';
  goal: string;
  split_type: string;
  payload: TrainingPlanPayload;
  created_at: string;
  updated_at: string;
}

// ===== Nutrition Plan =====

export interface MacroTargets {
  calories_kcal: number;
  carbs_g: number;
  protein_g: number;
  fat_g: number;
  carbs_per_kg: number;
  protein_per_kg: number;
  fat_per_kg: number;
}

export interface MealFoodItem {
  food: string;
  amount_g: number;
  unit: string;
  note?: string;
}

export interface PlannedMeal {
  meal_name: string;
  timing: string;
  items: MealFoodItem[];
  est_carbs_g: number;
  est_protein_g: number;
  est_fat_g: number;
}

export interface NutritionPlanPayload {
  weight_kg: number;
  sex: ProfileSex;
  goal: 'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab';
  weekly_training_hours: number;
  training_day: MacroTargets;
  rest_day: MacroTargets;
  high_carb_refeed_day?: MacroTargets;
  meals: PlannedMeal[];
  rest_day_meals?: PlannedMeal[];
  high_carb_meals?: PlannedMeal[];
  hydration_liters: [number, number] | null;
  hydration_cutoff: string;
  daily_salt_g: number | null;
  preworkout_salt_g: number | null;
  vegetables_g: [number, number];
  supplements: Array<{ name: string; dosage: string; timing: string; note: string }>;
  execution_rules?: Array<{ title: string; detail: string; citation?: string }>;
  citations: string[];
}

export interface NutritionPlanRecord {
  plan_id: string;
  user_id: string;
  version: number;
  title: string;
  status: 'active' | 'archived';
  goal: string;
  payload: NutritionPlanPayload;
  created_at: string;
  updated_at: string;
}

// ===== Workout Execution & Logging =====

export interface WorkoutSetRecord {
  set_id: string;
  session_id: string;
  exercise_key: string;
  exercise_name: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  rpe: number | null;
  is_warmup: boolean;
  pain_flag: boolean;
  notes: string;
}

export interface WorkoutSessionRecord {
  session_id: string;
  user_id: string;
  plan_id: string | null;
  day_index: number | null;
  day_label: string;
  session_date: string; // YYYY-MM-DD
  duration_min: number | null;
  overall_rpe: number | null;
  total_tonnage_kg: number;
  pain_reported: boolean;
  notes: string;
  created_at: string;
  sets: WorkoutSetRecord[];
}

// ===== Body Metrics =====

export interface BodyMetricRecord {
  metric_id: string;
  user_id: string;
  measured_date: string; // YYYY-MM-DD
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  notes: string;
  created_at: string;
}

// ===== Progress Verification Reports (10-Day / 4-Week) =====

export type FatigueTrafficLight = 'green' | 'yellow' | 'red';

export interface FatigueAssessment {
  light: FatigueTrafficLight;
  headline: string;
  morning_hr_avg: number | null;
  morning_hr_latest: number | null;
  morning_hr_delta: number | null;
  avg_sleep_hours: number | null;
  avg_rpe: number | null;
  grip_drop_pct: number | null;
  reasons: string[];
  recommendation: string;
}

export interface ExerciseProgressSummary {
  exercise_key: string;
  exercise_name: string;
  sessions_count: number;
  first_est_1rm: number;
  latest_est_1rm: number;
  best_est_1rm: number;
  delta_1rm_kg: number;
  delta_1rm_pct: number;
  pain_occurrences: number;
  progression_status: 'progressing' | 'plateau' | 'regressing' | 'pain_flag';
}

export interface ReviewReportPayload {
  period_type: '10_day' | '4_week';
  start_date: string;
  end_date: string;
  sessions_completed: number;
  total_tonnage_kg: number;
  weight_trend: {
    start_avg_kg: number | null;
    end_avg_kg: number | null;
    delta_kg: number | null;
    weekly_rate_pct: number | null;
    verdict: string;
  };
  fatigue: FatigueAssessment;
  exercise_progress: ExerciseProgressSummary[];
  pain_alerts: string[];
  prescriptions: string[];
  ai_summary?: string;
}

export interface ReviewReportRecord {
  report_id: string;
  user_id: string;
  period_type: '10_day' | '4_week';
  start_date: string;
  end_date: string;
  payload: ReviewReportPayload;
  created_at: string;
}
