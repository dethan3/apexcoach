import { useEffect, useRef } from 'react';
import type { PlannedExercise } from '@apexcoach/shared';
import { validateWorkoutSet } from '../local/workoutSet';

export interface LoggedSetRow {
  weight_kg: string;
  reps: string;
  rpe: string;
  pain_flag: boolean;
  done: boolean;
  skipped?: boolean;
}

export function getWorkoutDraftKey(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
): string | null {
  if (!planId || dayIndex == null) return null;
  return `apexcoach_workout_draft_${userId}_${planId}_${dayIndex}`;
}

export function saveWorkoutDraftNow(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  setsByEx: Record<string, LoggedSetRow[]>,
  checkedWarmups: Record<number, boolean>,
) {
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (!draftKey || Object.keys(setsByEx).length === 0) return;
  try {
    localStorage.setItem(draftKey, JSON.stringify({ setsByEx, checkedWarmups }));
  } catch {
    // ignore storage quota errors
  }
}

export function hydrateWorkoutDraft(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  exercises: PlannedExercise[],
): {
  setsByEx: Record<string, LoggedSetRow[]>;
  checkedWarmups: Record<number, boolean>;
} {
  const init: Record<string, LoggedSetRow[]> = {};
  for (const ex of exercises) {
    init[ex.exercise_key] = Array.from({ length: ex.sets }, () => ({
      weight_kg: '',
      reps: '',
      rpe: '8',
      pain_flag: false,
      done: false,
    }));
  }

  let restoredWarmups: Record<number, boolean> = {};
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (draftKey) {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          setsByEx?: Record<string, LoggedSetRow[]>;
          checkedWarmups?: Record<number, boolean>;
        };
        if (parsed.setsByEx) {
          for (const key of Object.keys(init)) {
            if (Array.isArray(parsed.setsByEx[key]) && parsed.setsByEx[key]!.length > 0) {
              init[key] = parsed.setsByEx[key]!.map((row) =>
                row.done && !validateWorkoutSet(row).valid ? { ...row, done: false } : row,
              );
            }
          }
        }
        if (parsed.checkedWarmups) {
          restoredWarmups = parsed.checkedWarmups;
        }
      }
    } catch {
      // ignore corrupted draft
    }
  }

  return { setsByEx: init, checkedWarmups: restoredWarmups };
}

export function clearWorkoutDraft(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
) {
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (!draftKey) return;
  try {
    localStorage.removeItem(draftKey);
  } catch {
    // ignore storage errors
  }
}

/**
 * Persists workout sets and warmup checklist with debounced writes while typing,
 * and flushes immediately on unmount / tab switch so completed sets are never lost.
 */
export function useWorkoutDraftPersistence(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  setsByEx: Record<string, LoggedSetRow[]>,
  checkedWarmups: Record<number, boolean>,
  delayMs = 250,
) {
  const latestRef = useRef({ userId, planId, dayIndex, setsByEx, checkedWarmups });
  latestRef.current = { userId, planId, dayIndex, setsByEx, checkedWarmups };

  useEffect(() => {
    const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
    if (!draftKey || Object.keys(setsByEx).length === 0) return;

    const timer = window.setTimeout(() => {
      saveWorkoutDraftNow(userId, planId, dayIndex, setsByEx, checkedWarmups);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [userId, planId, dayIndex, setsByEx, checkedWarmups, delayMs]);

  // Always flush latest draft synchronously on unmount (e.g. switching tabs right after finishing a set)
  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveWorkoutDraftNow(cur.userId, cur.planId, cur.dayIndex, cur.setsByEx, cur.checkedWarmups);
    };
  }, []);
}
