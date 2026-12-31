import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlannedExercise, PlannedTrainingDay } from '@apexcoach/shared';
import type { api } from '../api';
import { showToast } from '../components/Toast';
import {
  createWorkoutClock,
  finalizeWorkoutDurationMin,
  recordWorkoutActivity,
  resumeWorkoutClock,
  type WorkoutClock,
} from '../local/workoutClock';
import { validateWorkoutSet } from '../local/workoutSet';
import {
  createEmptySetRow,
  hydrateWorkoutDraft,
  useWorkoutDraftPersistence,
  type LoggedSetRow,
} from './useWorkoutDraft';
import type { useRestTimer } from './useRestTimer';

const COMPOUND_EXERCISE_RE = /深蹲|卧推|硬拉|划船|引体|推举|分腿蹲|罗马尼亚|俯卧撑|双杠|臀推/;

interface UseWorkoutSessionOptions {
  userId: string;
  planId: string | null | undefined;
  nextDay: PlannedTrainingDay | null | undefined;
  initialPlanId: string | null | undefined;
  initialDay: PlannedTrainingDay | null | undefined;
  visible: boolean;
  restTimer: ReturnType<typeof useRestTimer>;
}

export function useWorkoutSession({
  userId,
  planId,
  nextDay,
  initialPlanId,
  initialDay,
  visible,
  restTimer,
}: UseWorkoutSessionOptions) {
  const initialHydrated = useMemo(() => {
    if (!initialDay) {
      return {
        setsByEx: {} as Record<string, LoggedSetRow[]>,
        checkedWarmups: {} as Record<number, boolean>,
        extraExercises: [] as PlannedExercise[],
        clock: createWorkoutClock(),
      };
    }
    return hydrateWorkoutDraft(userId, initialPlanId, initialDay.day_index, initialDay.exercises);
  }, []);

  const [extraExercises, setExtraExercises] = useState<PlannedExercise[]>(
    initialHydrated.extraExercises,
  );
  const [checkedWarmups, setCheckedWarmups] = useState<Record<number, boolean>>(
    initialHydrated.checkedWarmups,
  );
  const [setsByEx, setSetsByEx] = useState<Record<string, LoggedSetRow[]>>(initialHydrated.setsByEx);
  const [editingSetKey, setEditingSetKey] = useState<string | null>(null);
  const [invalidSetKey, setInvalidSetKey] = useState<string | null>(null);

  const clockRef = useRef<WorkoutClock>(initialHydrated.clock);

  const draftPersistence = useWorkoutDraftPersistence(
    userId,
    planId,
    nextDay?.day_index,
    setsByEx,
    checkedWarmups,
    extraExercises,
    clockRef,
  );

  // Flush when hidden; check idle break when returning to Training tab while mounted
  const prevVisibleRef = useRef(visible);
  useEffect(() => {
    if (prevVisibleRef.current && !visible) {
      draftPersistence.flushNow();
    } else if (!prevVisibleRef.current && visible) {
      clockRef.current = resumeWorkoutClock(clockRef.current);
    }
    prevVisibleRef.current = visible;
  }, [visible, draftPersistence]);

  // Also detect overnight/background idle breaks when waking phone while mounted
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        clockRef.current = resumeWorkoutClock(clockRef.current);
      } else {
        draftPersistence.flushNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [draftPersistence]);

  const allExercises = useMemo(
    () => [...(nextDay?.exercises ?? []), ...extraExercises],
    [nextDay?.exercises, extraExercises],
  );

  const liveStats = useMemo(() => {
    const weightByExKey = new Map<string, number>();
    allExercises.forEach((ex, idx) => {
      const weight = idx === 0 || COMPOUND_EXERCISE_RE.test(ex.name) ? 1.3 : 1.0;
      weightByExKey.set(ex.exercise_key, weight);
    });

    let totalSets = 0;
    let doneSets = 0;
    let totalWeight = 0;
    let doneWeight = 0;
    let tonnage = 0;

    for (const [exKey, rows] of Object.entries(setsByEx)) {
      const setWeight = weightByExKey.get(exKey) ?? 1.0;
      for (const r of rows) {
        if (r.skipped) continue;
        totalSets++;
        totalWeight += setWeight;
        if (r.done) {
          const values = validateWorkoutSet(r);
          if (values.valid) {
            doneSets++;
            doneWeight += setWeight;
            tonnage += values.weight_kg * values.reps;
          }
        }
      }
    }

    const warmups = nextDay?.warmups ?? [];
    const warmupCount = warmups.length;
    const warmupDone = warmups.filter((_, i) => checkedWarmups[i]).length;

    const warmupShare = warmupCount > 0 ? 10 : 0;
    const setsShare = 100 - warmupShare;
    const warmupPct = warmupCount > 0 ? (warmupDone / warmupCount) * warmupShare : 0;
    const setsPct = totalWeight > 0 ? (doneWeight / totalWeight) * setsShare : 0;
    const rawPct = warmupPct + setsPct;

    const allDone =
      (totalSets > 0 ? doneSets === totalSets : true) &&
      warmupDone === warmupCount &&
      (totalSets > 0 || warmupCount > 0);
    const pct = allDone
      ? 100
      : rawPct <= 0
        ? 0
        : Math.min(99, Math.max(1, Math.round(rawPct)));

    return { totalSets, doneSets, tonnage: Math.round(tonnage), pct };
  }, [setsByEx, allExercises, nextDay?.warmups, checkedWarmups]);

  const hydrateForDay = useCallback(
    (targetPlanId: string | null | undefined, day: PlannedTrainingDay | null | undefined): number => {
      if (!day) {
        setExtraExercises([]);
        setSetsByEx({});
        setCheckedWarmups({});
        clockRef.current = createWorkoutClock();
        return 0;
      }
      const hydrated = hydrateWorkoutDraft(userId, targetPlanId, day.day_index, day.exercises);
      setExtraExercises(hydrated.extraExercises);
      setSetsByEx(hydrated.setsByEx);
      setCheckedWarmups(hydrated.checkedWarmups);
      clockRef.current = hydrated.clock;
      draftPersistence.resumePersistence();

      const warmups = day.warmups ?? [];
      const hasWarmupSlide = warmups.length > 0;
      const warmupsAllDone =
        hasWarmupSlide && warmups.every((_, idx) => Boolean(hydrated.checkedWarmups[idx]));
      const anySetDone = Object.values(hydrated.setsByEx).some((rows) =>
        rows.some((r) => r.done && !r.skipped),
      );

      if (!hasWarmupSlide || warmupsAllDone || anySetDone) {
        const allForDay = [...day.exercises, ...hydrated.extraExercises];
        const firstPendingEx = allForDay.findIndex((ex) => {
          const rows = hydrated.setsByEx[ex.exercise_key] ?? [];
          return rows.some((r) => !r.done && !r.skipped);
        });
        const exIdx = firstPendingEx >= 0 ? firstPendingEx : 0;
        return exIdx + (hasWarmupSlide ? 1 : 0);
      }
      return 0;
    },
    [userId, draftPersistence],
  );

  function updateSetRow(
    exKey: string,
    idx: number,
    patch: Partial<LoggedSetRow>,
    restSec?: number,
  ) {
    const currentRows = setsByEx[exKey] ?? [];
    const current = currentRows[idx];
    if (!current) return;

    if (patch.done) {
      if (restTimer.restEndAt !== null && Date.now() < restTimer.restEndAt) return;
      if (!validateWorkoutSet({ ...current, ...patch }).valid) {
        setInvalidSetKey(`${exKey}:${idx}`);
        return;
      }
      setInvalidSetKey(null);
    }

    const rows = [...currentRows];
    const updated = { ...current, ...patch };
    rows[idx] = updated;
    if (patch.done && idx + 1 < rows.length) {
      const next = rows[idx + 1]!;
      if (!next.weight_kg && updated.weight_kg) {
        rows[idx + 1] = {
          ...next,
          weight_kg: updated.weight_kg,
          reps: next.reps || updated.reps,
        };
      }
    }
    const nextSetsByEx = { ...setsByEx, [exKey]: rows };
    clockRef.current = recordWorkoutActivity(clockRef.current);
    setSetsByEx(nextSetsByEx);

    if (patch.done || patch.skipped) {
      draftPersistence.flushNow({ setsByEx: nextSetsByEx });
    }

    const hasRemainingSets =
      allExercises.length > 0
        ? allExercises.some((exercise) => {
            const exRows = nextSetsByEx[exercise.exercise_key] ?? [];
            return exRows.some((row) => !row.done && !row.skipped);
          })
        : true;

    if (patch.done && restSec !== undefined) {
      if (hasRemainingSets) {
        const exName = allExercises.find((e) => e.exercise_key === exKey)?.name.split('（')[0];
        restTimer.start(restTimer.restPreset ?? restSec, exName);
      } else {
        restTimer.skip();
      }
    }

    if ((patch.done || patch.skipped) && nextDay) {
      setEditingSetKey(null);
    }
  }

  function toggleWarmup(idx: number, checked: boolean) {
    clockRef.current = recordWorkoutActivity(clockRef.current);
    const nextWarmups = { ...checkedWarmups, [idx]: checked };
    setCheckedWarmups(nextWarmups);
    draftPersistence.flushNow({ checkedWarmups: nextWarmups });
  }

  function completeAllWarmups() {
    if (!nextDay) return;
    clockRef.current = recordWorkoutActivity(clockRef.current);
    const nextChecked: Record<number, boolean> = { ...checkedWarmups };
    nextDay.warmups.forEach((_, idx) => {
      nextChecked[idx] = true;
    });
    setCheckedWarmups(nextChecked);
    draftPersistence.flushNow({ checkedWarmups: nextChecked });
  }

  function skipWholeExercise(exKey: string): number | null {
    clockRef.current = recordWorkoutActivity(clockRef.current);
    setEditingSetKey(null);
    const currentRows = setsByEx[exKey] ?? [];
    const nextSetsByEx: Record<string, LoggedSetRow[]> = {
      ...setsByEx,
      [exKey]: currentRows.map((r) => (r.done ? r : { ...r, done: false, skipped: true })),
    };
    setSetsByEx(nextSetsByEx);
    draftPersistence.flushNow({ setsByEx: nextSetsByEx });
    showToast('已跳过该动作', 'info');

    if (nextDay) {
      const list = allExercises;
      const curIdx = list.findIndex((e) => e.exercise_key === exKey);
      const nextIdx = list.findIndex(
        (e, i) => i > curIdx && (nextSetsByEx[e.exercise_key] ?? []).some((r) => !r.done && !r.skipped),
      );
      if (nextIdx !== -1) {
        const offset = nextDay.warmups.length > 0 ? 1 : 0;
        return nextIdx + offset;
      }
    }
    return null;
  }

  function restoreSkippedExercise(exKey: string) {
    clockRef.current = recordWorkoutActivity(clockRef.current);
    const nextSetsByEx: Record<string, LoggedSetRow[]> = {
      ...setsByEx,
      [exKey]: (setsByEx[exKey] ?? []).map((r) => (r.skipped ? { ...r, skipped: false } : r)),
    };
    setSetsByEx(nextSetsByEx);
    draftPersistence.flushNow({ setsByEx: nextSetsByEx });
  }

  function addSetRow(exKey: string) {
    clockRef.current = recordWorkoutActivity(clockRef.current);
    const rows = setsByEx[exKey] ?? [];
    const last = rows[rows.length - 1];
    const nextSetsByEx: Record<string, LoggedSetRow[]> = {
      ...setsByEx,
      [exKey]: [
        ...rows,
        createEmptySetRow({
          weight_kg: last?.weight_kg ?? '',
          reps: last?.reps ?? '',
          rpe: last?.rpe ?? '8',
        }),
      ],
    };
    setSetsByEx(nextSetsByEx);
  }

  function removeSetRow(exKey: string, idx: number) {
    const rows = setsByEx[exKey] ?? [];
    if (rows.length <= 1) return;
    clockRef.current = recordWorkoutActivity(clockRef.current);
    setSetsByEx({
      ...setsByEx,
      [exKey]: rows.filter((_, i) => i !== idx),
    });
  }

  function addExtraExercise(exercise: PlannedExercise): number {
    clockRef.current = recordWorkoutActivity(clockRef.current);
    const hasWarmupSlide = (nextDay?.warmups.length ?? 0) > 0;
    const newSlideIndex = allExercises.length + (hasWarmupSlide ? 1 : 0);
    const nextExtras = [...extraExercises, exercise];
    const nextSets: Record<string, LoggedSetRow[]> = {
      ...setsByEx,
      [exercise.exercise_key]: Array.from({ length: exercise.sets }, () => createEmptySetRow()),
    };
    setExtraExercises(nextExtras);
    setSetsByEx(nextSets);
    draftPersistence.flushNow({ setsByEx: nextSets, extraExercises: nextExtras });
    showToast(`已添加「${exercise.name}」`, 'success');
    return newSlideIndex;
  }

  function getSetsForSubmission():
    | { ok: true; sets: Parameters<typeof api.logWorkout>[0]['sets'] }
    | { ok: false; errorSlideIdx?: number } {
    for (const [exIdx, exercise] of allExercises.entries()) {
      const invalidIdx = (setsByEx[exercise.exercise_key] ?? []).findIndex(
        (row) => row.done && !row.skipped && !validateWorkoutSet(row).valid,
      );
      if (invalidIdx < 0) continue;
      const key = `${exercise.exercise_key}:${invalidIdx}`;
      setEditingSetKey(key);
      setInvalidSetKey(key);
      const offset = (nextDay?.warmups.length ?? 0) > 0 ? 1 : 0;
      showToast(`请检查「${exercise.name}」第 ${invalidIdx + 1} 组`, 'error');
      return { ok: false, errorSlideIdx: exIdx + offset };
    }

    const flatSets: Parameters<typeof api.logWorkout>[0]['sets'] = [];
    for (const ex of allExercises) {
      const rows = setsByEx[ex.exercise_key] ?? [];
      rows.forEach((row, idx) => {
        if (!row.done || row.skipped) return;
        const values = validateWorkoutSet(row);
        if (values.valid) {
          flatSets.push({
            exercise_key: ex.exercise_key,
            exercise_name: ex.name,
            set_number: idx + 1,
            weight_kg: values.weight_kg,
            reps: values.reps,
            rpe: row.rpe ? Number(row.rpe) : null,
            pain_flag: row.pain_flag,
          });
        }
      });
    }

    if (flatSets.length === 0) {
      showToast('请至少完成 1 组训练后再提交', 'error');
      return { ok: false };
    }
    return { ok: true, sets: flatSets };
  }

  function getDurationMin(): number {
    return finalizeWorkoutDurationMin(clockRef.current);
  }

  function markSubmitted() {
    draftPersistence.markCleared();
    clockRef.current = createWorkoutClock();
  }

  return {
    setsByEx,
    checkedWarmups,
    extraExercises,
    allExercises,
    liveStats,
    editingSetKey,
    invalidSetKey,
    setEditingSetKey,
    setInvalidSetKey,
    hydrateForDay,
    updateSetRow,
    toggleWarmup,
    completeAllWarmups,
    skipWholeExercise,
    restoreSkippedExercise,
    addSetRow,
    removeSetRow,
    addExtraExercise,
    getSetsForSubmission,
    getDurationMin,
    markSubmitted,
    flushDraft: draftPersistence.flushNow,
  };
}
