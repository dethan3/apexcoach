import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import type { PlannedExercise } from '@apexcoach/shared';
import {
  createWorkoutClock,
  DRAFT_IDLE_BREAK_MS,
  finalizeWorkoutDurationMin,
  MAX_WORKOUT_DURATION_MIN,
  restoreWorkoutClock,
  type WorkoutClock,
} from '../local/workoutClock';
import { validateWorkoutSet } from '../local/workoutSet';

export { DRAFT_IDLE_BREAK_MS, MAX_WORKOUT_DURATION_MIN };

export interface LoggedSetRow {
  weight_kg: string;
  reps: string;
  rpe: string;
  pain_flag: boolean;
  done: boolean;
  skipped?: boolean;
}

export interface WorkoutDraft {
  version: 2;
  setsByEx: Record<string, LoggedSetRow[]>;
  checkedWarmups: Record<number, boolean>;
  extraExercises: PlannedExercise[];
  startedAt: number;
  accumulatedMs: number;
  lastActivityAt: number;
  updatedAt: number;
}

export function createEmptySetRow(seed?: Partial<LoggedSetRow>): LoggedSetRow {
  return {
    weight_kg: seed?.weight_kg ?? '',
    reps: seed?.reps ?? '',
    rpe: seed?.rpe ?? '8',
    pain_flag: seed?.pain_flag ?? false,
    done: seed?.done ?? false,
    ...(seed?.skipped ? { skipped: true } : {}),
  };
}

export function getWorkoutDraftKey(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
): string | null {
  if (!planId || dayIndex == null) return null;
  return `apexcoach_workout_draft_${userId}_${planId}_${dayIndex}`;
}

export function computeWorkoutDurationMin(
  clock: WorkoutClock,
  now = Date.now(),
): number {
  return finalizeWorkoutDurationMin(clock, now);
}

export function saveWorkoutDraftNow(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  setsByEx: Record<string, LoggedSetRow[]>,
  checkedWarmups: Record<number, boolean>,
  extraExercises: PlannedExercise[] = [],
  clock: WorkoutClock = createWorkoutClock(),
  now = Date.now(),
) {
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (!draftKey || Object.keys(setsByEx).length === 0) return;
  const payload: WorkoutDraft = {
    version: 2,
    setsByEx,
    checkedWarmups,
    extraExercises,
    startedAt: clock.segmentStartedAt,
    accumulatedMs: Math.max(0, clock.accumulatedMs),
    lastActivityAt: clock.lastActivityAt,
    updatedAt: now,
  };
  try {
    localStorage.setItem(draftKey, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function sanitizeDraftRows(rows: LoggedSetRow[]): LoggedSetRow[] {
  return rows.map((row) =>
    row.done && !validateWorkoutSet(row).valid ? { ...row, done: false } : row,
  );
}

export function hydrateWorkoutDraft(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  exercises: PlannedExercise[],
  now = Date.now(),
): {
  setsByEx: Record<string, LoggedSetRow[]>;
  checkedWarmups: Record<number, boolean>;
  extraExercises: PlannedExercise[];
  clock: WorkoutClock;
} {
  const init: Record<string, LoggedSetRow[]> = {};
  const plannedKeys = new Set<string>();
  for (const ex of exercises) {
    plannedKeys.add(ex.exercise_key);
    init[ex.exercise_key] = Array.from({ length: ex.sets }, () => createEmptySetRow());
  }

  let restoredWarmups: Record<number, boolean> = {};
  let restoredExtras: PlannedExercise[] = [];
  let restoredClock: WorkoutClock = createWorkoutClock(now);

  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (draftKey) {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WorkoutDraft> & {
          setsByEx?: Record<string, LoggedSetRow[]>;
          checkedWarmups?: Record<number, boolean>;
        };

        if (Array.isArray(parsed.extraExercises)) {
          const seenExtra = new Set<string>();
          restoredExtras = parsed.extraExercises.filter((ex): ex is PlannedExercise => {
            if (!ex || typeof ex.exercise_key !== 'string' || !ex.exercise_key) return false;
            if (plannedKeys.has(ex.exercise_key) || seenExtra.has(ex.exercise_key)) return false;
            seenExtra.add(ex.exercise_key);
            return true;
          });
          for (const extra of restoredExtras) {
            init[extra.exercise_key] = Array.from({ length: Math.max(1, extra.sets || 3) }, () =>
              createEmptySetRow(),
            );
          }
        }

        if (parsed.setsByEx) {
          for (const key of Object.keys(init)) {
            if (Array.isArray(parsed.setsByEx[key]) && parsed.setsByEx[key]!.length > 0) {
              init[key] = sanitizeDraftRows(parsed.setsByEx[key]!);
            }
          }
        }
        if (parsed.checkedWarmups) {
          restoredWarmups = parsed.checkedWarmups;
        }

        restoredClock = restoreWorkoutClock(
          {
            accumulatedMs: parsed.accumulatedMs,
            startedAt: parsed.startedAt,
            lastActivityAt: parsed.lastActivityAt,
            updatedAt: parsed.updatedAt,
          },
          now,
        );
      }
    } catch {
      // ignore corrupted draft
    }
  }

  return {
    setsByEx: init,
    checkedWarmups: restoredWarmups,
    extraExercises: restoredExtras,
    clock: restoredClock,
  };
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

export function readWorkoutDraftDoneSets(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
): number {
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  if (!draftKey) return 0;
  try {
    const raw = localStorage.getItem(draftKey);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { setsByEx?: Record<string, LoggedSetRow[]> };
    if (!parsed.setsByEx) return 0;
    let count = 0;
    for (const rows of Object.values(parsed.setsByEx)) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (row?.done && !row?.skipped) count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

export interface DraftFlushOverride {
  setsByEx?: Record<string, LoggedSetRow[]>;
  checkedWarmups?: Record<number, boolean>;
  extraExercises?: PlannedExercise[];
}

/**
 * Single authoritative workout draft persistence controller:
 * - Debounces saves while typing
 * - Exposes flushNow() so callers never call saveWorkoutDraftNow inside React state updaters
 * - Reads clockRef without mutating lastActivityAt (passive flushes never count as workout activity)
 */
export function useWorkoutDraftPersistence(
  userId: string,
  planId: string | null | undefined,
  dayIndex: number | undefined,
  setsByEx: Record<string, LoggedSetRow[]>,
  checkedWarmups: Record<number, boolean>,
  extraExercises: PlannedExercise[],
  clockRef: MutableRefObject<WorkoutClock>,
  delayMs = 250,
) {
  const draftKey = getWorkoutDraftKey(userId, planId, dayIndex);
  const timerRef = useRef<number | null>(null);
  const suppressedKeyRef = useRef<string | null>(null);
  const latestRef = useRef({
    userId,
    planId,
    dayIndex,
    draftKey,
    setsByEx,
    checkedWarmups,
    extraExercises,
  });
  latestRef.current = {
    userId,
    planId,
    dayIndex,
    draftKey,
    setsByEx,
    checkedWarmups,
    extraExercises,
  };

  useEffect(() => {
    if (suppressedKeyRef.current && suppressedKeyRef.current !== draftKey) {
      suppressedKeyRef.current = null;
    }
  }, [draftKey]);

  const flushNow = useCallback(
    (override?: DraftFlushOverride) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const cur = latestRef.current;
      if (!cur.draftKey || suppressedKeyRef.current === cur.draftKey) return;
      const nextSets = override?.setsByEx ?? cur.setsByEx;
      if (Object.keys(nextSets).length === 0) return;
      saveWorkoutDraftNow(
        cur.userId,
        cur.planId,
        cur.dayIndex,
        nextSets,
        override?.checkedWarmups ?? cur.checkedWarmups,
        override?.extraExercises ?? cur.extraExercises,
        clockRef.current,
      );
    },
    [clockRef],
  );

  useEffect(() => {
    if (!draftKey || Object.keys(setsByEx).length === 0) return;
    if (suppressedKeyRef.current === draftKey) return;

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (suppressedKeyRef.current === draftKey) return;
      saveWorkoutDraftNow(
        userId,
        planId,
        dayIndex,
        setsByEx,
        checkedWarmups,
        extraExercises,
        clockRef.current,
      );
    }, delayMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [draftKey, userId, planId, dayIndex, setsByEx, checkedWarmups, extraExercises, clockRef, delayMs]);

  useEffect(() => {
    return () => {
      flushNow();
    };
  }, [flushNow]);

  const markCleared = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const cur = latestRef.current;
    suppressedKeyRef.current = cur.draftKey;
    clearWorkoutDraft(cur.userId, cur.planId, cur.dayIndex);
  }, []);

  const resumePersistence = useCallback(() => {
    suppressedKeyRef.current = null;
  }, []);

  return { flushNow, markCleared, resumePersistence };
}
