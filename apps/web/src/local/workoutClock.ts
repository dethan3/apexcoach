/**
 * Pure workout active-duration clock.
 * Strictly separates:
 * - DRAFT_IDLE_BREAK_MS (2h): idle gap threshold used ONLY to detect long breaks/overnight pauses
 * - MAX_WORKOUT_DURATION_MIN (240m): final sanity cap applied ONLY when computing total workout minutes
 */

export const DRAFT_IDLE_BREAK_MS = 2 * 60 * 60 * 1000;
export const MAX_WORKOUT_DURATION_MIN = 240;

export interface WorkoutClock {
  /** Sum of prior active training segments (milliseconds) */
  accumulatedMs: number;
  /** Start timestamp of the current active training segment */
  segmentStartedAt: number;
  /** Last timestamp of an actual workout interaction (NOT passive draft flushes) */
  lastActivityAt: number;
}

export function createWorkoutClock(now = Date.now()): WorkoutClock {
  return {
    accumulatedMs: 0,
    segmentStartedAt: now,
    lastActivityAt: now,
  };
}

/**
 * Restores a persisted clock and detects long idle breaks without truncating
 * legitimate continuous training segments that exceeded the idle threshold.
 */
export function restoreWorkoutClock(
  persisted: Partial<WorkoutClock> & { startedAt?: number; updatedAt?: number },
  now = Date.now(),
): WorkoutClock {
  const prevAccum =
    typeof persisted.accumulatedMs === 'number' && Number.isFinite(persisted.accumulatedMs)
      ? Math.max(0, persisted.accumulatedMs)
      : 0;
  const prevStart =
    typeof persisted.segmentStartedAt === 'number' && Number.isFinite(persisted.segmentStartedAt)
      ? persisted.segmentStartedAt
      : typeof persisted.startedAt === 'number' && Number.isFinite(persisted.startedAt)
        ? persisted.startedAt
        : now;
  const prevActivity =
    typeof persisted.lastActivityAt === 'number' && Number.isFinite(persisted.lastActivityAt)
      ? persisted.lastActivityAt
      : typeof persisted.updatedAt === 'number' && Number.isFinite(persisted.updatedAt)
        ? persisted.updatedAt
        : prevStart;

  return resumeWorkoutClock(
    {
      accumulatedMs: prevAccum,
      segmentStartedAt: prevStart,
      lastActivityAt: Math.max(prevStart, prevActivity),
    },
    now,
  );
}

/**
 * Checks whether the session sat idle longer than DRAFT_IDLE_BREAK_MS while
 * mounted, backgrounded, or closed. If so, folds the previous active segment
 * cleanly into accumulatedMs and starts a fresh segment at `now`.
 */
export function resumeWorkoutClock(clock: WorkoutClock, now = Date.now()): WorkoutClock {
  const idleGap = Math.max(0, now - clock.lastActivityAt);
  if (idleGap > DRAFT_IDLE_BREAK_MS) {
    const priorSegmentMs = Math.max(0, clock.lastActivityAt - clock.segmentStartedAt);
    return {
      accumulatedMs: clock.accumulatedMs + priorSegmentMs,
      segmentStartedAt: now,
      lastActivityAt: now,
    };
  }
  return clock;
}

/**
 * Records an actual workout action (completing/editing a set, toggling warmup,
 * adding/skipping an exercise). Automatically splits across long idle gaps even
 * if the page stayed mounted the entire time.
 */
export function recordWorkoutActivity(clock: WorkoutClock, now = Date.now()): WorkoutClock {
  const resumed = resumeWorkoutClock(clock, now);
  return {
    ...resumed,
    lastActivityAt: Math.max(resumed.lastActivityAt, now),
  };
}

/**
 * Computes final active workout duration in minutes.
 * If the user returns after an overnight/long break and immediately submits
 * without logging new sets, excludes the idle gap rather than counting it.
 */
export function finalizeWorkoutDurationMin(clock: WorkoutClock, now = Date.now()): number {
  const idleGap = Math.max(0, now - clock.lastActivityAt);
  const currentSegmentMs =
    idleGap > DRAFT_IDLE_BREAK_MS
      ? Math.max(0, clock.lastActivityAt - clock.segmentStartedAt)
      : Math.max(0, now - clock.segmentStartedAt);
  const totalMin = Math.round((clock.accumulatedMs + currentSegmentMs) / 60_000);
  return Math.min(MAX_WORKOUT_DURATION_MIN, Math.max(1, totalMin));
}
