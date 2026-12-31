import { beforeEach, describe, expect, it } from 'vitest';
import type { PlannedExercise } from '@apexcoach/shared';
import {
  clearWorkoutDraft,
  computeWorkoutDurationMin,
  createEmptySetRow,
  getWorkoutDraftKey,
  hydrateWorkoutDraft,
  MAX_WORKOUT_DURATION_MIN,
  readWorkoutDraftDoneSets,
  saveWorkoutDraftNow,
} from '../hooks/useWorkoutDraft';
import {
  createWorkoutClock,
  finalizeWorkoutDurationMin,
  recordWorkoutActivity,
  resumeWorkoutClock,
} from '../local/workoutClock';

const planned: PlannedExercise[] = [
  {
    exercise_key: 'bulgarian_split_squat',
    name: '居家保加利亚分腿蹲',
    target_muscle: '股四头肌 / 臀大肌',
    sets: 3,
    rep_range: '10-12',
    target_rpe: '8',
    rest_sec: 90,
    progression_rule: '达标加重量',
    cues: ['骨盆稳定'],
  },
];

const extraExercise: PlannedExercise = {
  exercise_key: 'extra_calf_raise',
  name: '站姿提踵',
  target_muscle: '小腿',
  sets: 2,
  rep_range: '15-20',
  target_rpe: '8',
  rest_sec: 60,
  progression_rule: '慢放顶峰收缩',
  cues: ['全幅度伸展'],
};

describe('workoutDraft persistence & workoutClock', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists and restores extraExercises alongside planned exercise sets and warmups', () => {
    const setsByEx = {
      bulgarian_split_squat: [
        createEmptySetRow({ weight_kg: '20', reps: '12', done: true }),
        createEmptySetRow(),
        createEmptySetRow(),
      ],
      extra_calf_raise: [
        createEmptySetRow({ weight_kg: '10', reps: '18', done: true }),
        createEmptySetRow(),
      ],
    };
    const startedAt = 1_700_000_000_000;
    const savedAt = startedAt + 10 * 60_000;
    const clock = recordWorkoutActivity(createWorkoutClock(startedAt), savedAt);

    saveWorkoutDraftNow(
      'u1',
      'plan_1',
      3,
      setsByEx,
      { 0: true },
      [extraExercise],
      clock,
      savedAt,
    );

    expect(readWorkoutDraftDoneSets('u1', 'plan_1', 3)).toBe(2);

    const hydrated = hydrateWorkoutDraft('u1', 'plan_1', 3, planned, savedAt + 5 * 60_000);
    expect(hydrated.extraExercises).toHaveLength(1);
    expect(hydrated.extraExercises[0]?.exercise_key).toBe('extra_calf_raise');
    expect(hydrated.setsByEx.bulgarian_split_squat?.[0]?.done).toBe(true);
    expect(hydrated.setsByEx.extra_calf_raise?.[0]?.done).toBe(true);
    expect(hydrated.setsByEx.extra_calf_raise?.[0]?.reps).toBe('18');
    expect(hydrated.checkedWarmups[0]).toBe(true);
    expect(hydrated.clock.segmentStartedAt).toBe(startedAt);
    expect(hydrated.clock.accumulatedMs).toBe(0);
    expect(hydrated.clock.lastActivityAt).toBe(savedAt);
  });

  it('excludes overnight idle gaps when resuming a persisted draft the next day', () => {
    const mon2000 = Date.parse('2026-12-28T20:00:00Z');
    const mon2030 = Date.parse('2026-12-28T20:30:00Z');
    const tue2000 = Date.parse('2026-12-29T20:00:00Z');
    const tue2030 = Date.parse('2026-12-29T20:30:00Z');

    const clock = recordWorkoutActivity(createWorkoutClock(mon2000), mon2030);

    saveWorkoutDraftNow(
      'u1',
      'plan_1',
      1,
      {
        bulgarian_split_squat: [
          createEmptySetRow({ weight_kg: '20', reps: '12', done: true }),
          createEmptySetRow(),
          createEmptySetRow(),
        ],
      },
      {},
      [],
      clock,
      mon2030,
    );

    const resumed = hydrateWorkoutDraft('u1', 'plan_1', 1, planned, tue2000);
    expect(resumed.clock.accumulatedMs).toBe(30 * 60_000);
    expect(resumed.clock.segmentStartedAt).toBe(tue2000);
    expect(computeWorkoutDurationMin(resumed.clock, tue2030)).toBe(60);

    // Hard cap prevents runaway numbers
    expect(
      computeWorkoutDurationMin(
        {
          accumulatedMs: 500 * 60_000,
          segmentStartedAt: tue2000,
          lastActivityAt: tue2030,
        },
        tue2030,
      ),
    ).toBe(MAX_WORKOUT_DURATION_MIN);
  });

  it('excludes overnight idle gaps even when TodayView stays mounted continuously', () => {
    const mon2000 = Date.parse('2026-12-28T20:00:00Z');
    const mon2030 = Date.parse('2026-12-28T20:30:00Z');
    const tue2000 = Date.parse('2026-12-29T20:00:00Z');
    const tue2015 = Date.parse('2026-12-29T20:15:00Z');
    const tue2030 = Date.parse('2026-12-29T20:30:00Z');

    // Scenario A: returns to tab / unlocks screen -> resumeWorkoutClock -> logs sets -> finishes
    let clock = createWorkoutClock(mon2000);
    clock = recordWorkoutActivity(clock, mon2030);
    clock = resumeWorkoutClock(clock, tue2000);
    clock = recordWorkoutActivity(clock, tue2015);
    expect(finalizeWorkoutDurationMin(clock, tue2030)).toBe(60);

    // Scenario B: directly logs a set after overnight gap without prior resume event
    let directClock = createWorkoutClock(mon2000);
    directClock = recordWorkoutActivity(directClock, mon2030);
    directClock = recordWorkoutActivity(directClock, tue2000);
    expect(finalizeWorkoutDurationMin(directClock, tue2030)).toBe(60);

    // Scenario C: immediately finishes workout next day without logging additional sets
    let immediateFinishClock = createWorkoutClock(mon2000);
    immediateFinishClock = recordWorkoutActivity(immediateFinishClock, mon2030);
    expect(finalizeWorkoutDurationMin(immediateFinishClock, tue2000)).toBe(30);
  });

  it('preserves legitimate >2h continuous training segments without truncating to idle threshold', () => {
    const mon1800 = Date.parse('2026-12-28T18:00:00Z');
    const mon1915 = Date.parse('2026-12-28T19:15:00Z');
    const mon2030 = Date.parse('2026-12-28T20:30:00Z');
    const tue1800 = Date.parse('2026-12-29T18:00:00Z');
    const tue1830 = Date.parse('2026-12-29T18:30:00Z');

    // 150-min continuous training segment on Day 1 (active every 75 min, no >2h idle gap)
    let clock = createWorkoutClock(mon1800);
    clock = recordWorkoutActivity(clock, mon1915);
    clock = recordWorkoutActivity(clock, mon2030);

    // Persist and restore across overnight gap, then train 30 more minutes on Day 2
    saveWorkoutDraftNow(
      'u1',
      'plan_1',
      1,
      {
        bulgarian_split_squat: [
          createEmptySetRow({ weight_kg: '40', reps: '10', done: true }),
          createEmptySetRow(),
          createEmptySetRow(),
        ],
      },
      {},
      [],
      clock,
      mon2030,
    );

    const resumed = hydrateWorkoutDraft('u1', 'plan_1', 1, planned, tue1800);
    expect(resumed.clock.accumulatedMs).toBe(150 * 60_000);
    expect(resumed.clock.segmentStartedAt).toBe(tue1800);
    expect(computeWorkoutDurationMin(resumed.clock, tue1830)).toBe(180);
  });

  it('does not treat passive draft flush timestamp as workout activity', () => {
    const mon2000 = Date.parse('2026-12-28T20:00:00Z');
    const mon2030 = Date.parse('2026-12-28T20:30:00Z');
    const tue2000 = Date.parse('2026-12-29T20:00:00Z');
    const tue2005 = Date.parse('2026-12-29T20:05:00Z');

    const clock = recordWorkoutActivity(createWorkoutClock(mon2000), mon2030);

    // Passive flush happens the next evening (updatedAt = tue2000), while clock.lastActivityAt stays mon2030
    saveWorkoutDraftNow(
      'u1',
      'plan_1',
      1,
      {
        bulgarian_split_squat: [
          createEmptySetRow({ weight_kg: '20', reps: '12', done: true }),
          createEmptySetRow(),
          createEmptySetRow(),
        ],
      },
      {},
      [],
      clock,
      tue2000,
    );

    const resumed = hydrateWorkoutDraft('u1', 'plan_1', 1, planned, tue2005);
    expect(resumed.clock.accumulatedMs).toBe(30 * 60_000);
    expect(resumed.clock.segmentStartedAt).toBe(tue2005);
    expect(computeWorkoutDurationMin(resumed.clock, tue2005)).toBe(30);
  });

  it('resets invalid done sets back to undone on hydration', () => {
    const setsByEx = {
      bulgarian_split_squat: [
        createEmptySetRow({ weight_kg: '', reps: '', done: true }),
        createEmptySetRow({ weight_kg: '15', reps: '10', done: true }),
        createEmptySetRow(),
      ],
    };
    saveWorkoutDraftNow('u1', 'plan_1', 1, setsByEx, {});

    const hydrated = hydrateWorkoutDraft('u1', 'plan_1', 1, planned);
    expect(hydrated.setsByEx.bulgarian_split_squat?.[0]?.done).toBe(false);
    expect(hydrated.setsByEx.bulgarian_split_squat?.[1]?.done).toBe(true);
  });

  it('hydrates legacy v1 drafts without extraExercises cleanly and supports clearWorkoutDraft', () => {
    const key = getWorkoutDraftKey('u1', 'plan_1', 2)!;
    localStorage.setItem(
      key,
      JSON.stringify({
        setsByEx: {
          bulgarian_split_squat: [
            createEmptySetRow({ weight_kg: '0', reps: '15', done: true }),
            createEmptySetRow(),
            createEmptySetRow(),
          ],
        },
        checkedWarmups: { 0: true },
      }),
    );

    const hydrated = hydrateWorkoutDraft('u1', 'plan_1', 2, planned);
    expect(hydrated.extraExercises).toEqual([]);
    expect(hydrated.setsByEx.bulgarian_split_squat?.[0]?.done).toBe(true);

    clearWorkoutDraft('u1', 'plan_1', 2);
    expect(readWorkoutDraftDoneSets('u1', 'plan_1', 2)).toBe(0);
  });
});
