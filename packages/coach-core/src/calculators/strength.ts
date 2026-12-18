import type { WorkoutSessionRecord, WorkoutSetRecord } from '@apexcoach/shared';

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export interface OneRepMaxResult {
  epley_kg: number;
  brzycki_kg: number;
  estimated_1rm_kg: number;
  effective_reps: number;
}

/**
 * Deterministic 1RM estimation combining Epley & Brzycki formulas.
 * When RPE is provided (e.g. RPE 8 => 2 reps in reserve), effective reps = reps + (10 - rpe).
 */
export function estimateOneRepMax(
  weightKg: number,
  reps: number,
  rpe?: number | null,
): OneRepMaxResult {
  const safeWeight = Math.max(0, weightKg);
  const safeReps = Math.max(1, reps);
  const rir = rpe != null && rpe >= 5 && rpe <= 10 ? 10 - rpe : 0;
  const effectiveReps = safeReps + rir;

  if (effectiveReps <= 1) {
    return {
      epley_kg: round1(safeWeight),
      brzycki_kg: round1(safeWeight),
      estimated_1rm_kg: round1(safeWeight),
      effective_reps: 1,
    };
  }

  const epley = safeWeight * (1 + effectiveReps / 30);
  const brzyckiDenom = Math.max(1, 37 - Math.min(effectiveReps, 30));
  const brzycki = (safeWeight * 36) / brzyckiDenom;
  const avg = effectiveReps > 15 ? epley : (epley + brzycki) / 2;

  return {
    epley_kg: round1(epley),
    brzycki_kg: round1(brzycki),
    estimated_1rm_kg: round1(avg),
    effective_reps: round1(effectiveReps),
  };
}

/**
 * Recommend working weight for target reps and RPE, rounded to nearest plate increment (default 2.5kg).
 */
export function recommendWorkingWeight(
  estimated1RmKg: number,
  targetReps: number,
  targetRpe = 8,
  incrementKg = 2.5,
): { recommended_kg: number; exact_kg: number; rir: number } {
  const rir = Math.max(0, Math.min(5, 10 - targetRpe));
  const effectiveReps = Math.max(1, targetReps + rir);
  const exact = estimated1RmKg / (1 + effectiveReps / 30);
  const recommended = Math.max(0, Math.round(exact / incrementKg) * incrementKg);
  return {
    recommended_kg: round1(recommended),
    exact_kg: round1(exact),
    rir: round1(rir),
  };
}

export interface SessionVolumeSummary {
  working_sets: number;
  warmup_sets: number;
  total_tonnage_kg: number;
  by_exercise: Record<
    string,
    {
      exercise_name: string;
      working_sets: number;
      tonnage_kg: number;
      best_est_1rm_kg: number;
      pain_sets: number;
    }
  >;
}

export function calculateSessionVolume(sets: WorkoutSetRecord[]): SessionVolumeSummary {
  let working_sets = 0;
  let warmup_sets = 0;
  let total_tonnage_kg = 0;
  const by_exercise: SessionVolumeSummary['by_exercise'] = {};

  for (const s of sets) {
    if (s.is_warmup) {
      warmup_sets++;
      continue;
    }
    working_sets++;
    const tonnage = s.weight_kg * s.reps;
    total_tonnage_kg += tonnage;

    const est = estimateOneRepMax(s.weight_kg, s.reps, s.rpe).estimated_1rm_kg;
    const entry = by_exercise[s.exercise_key] ?? {
      exercise_name: s.exercise_name,
      working_sets: 0,
      tonnage_kg: 0,
      best_est_1rm_kg: 0,
      pain_sets: 0,
    };
    entry.working_sets += 1;
    entry.tonnage_kg = round1(entry.tonnage_kg + tonnage);
    entry.best_est_1rm_kg = Math.max(entry.best_est_1rm_kg, est);
    if (s.pain_flag) entry.pain_sets += 1;
    by_exercise[s.exercise_key] = entry;
  }

  return {
    working_sets,
    warmup_sets,
    total_tonnage_kg: round1(total_tonnage_kg),
    by_exercise,
  };
}

export function calculateWeeklyVolume(sessions: WorkoutSessionRecord[]): {
  sessions_count: number;
  total_working_sets: number;
  total_tonnage_kg: number;
  sets_by_exercise: Record<string, number>;
} {
  let total_working_sets = 0;
  let total_tonnage_kg = 0;
  const sets_by_exercise: Record<string, number> = {};

  for (const session of sessions) {
    const summary = calculateSessionVolume(session.sets);
    total_working_sets += summary.working_sets;
    total_tonnage_kg += summary.total_tonnage_kg;
    for (const [key, val] of Object.entries(summary.by_exercise)) {
      sets_by_exercise[key] = (sets_by_exercise[key] ?? 0) + val.working_sets;
    }
  }

  return {
    sessions_count: sessions.length,
    total_working_sets,
    total_tonnage_kg: round1(total_tonnage_kg),
    sets_by_exercise,
  };
}
