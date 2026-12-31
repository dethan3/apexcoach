import { describe, expect, it } from 'vitest';
import { validateBackup } from '../local/backup';
import { calculateSessionVolume, estimateOneRepMax } from '../local/calculators';
import { parseDayLabel, rhythmDayChar } from '../local/dayLabel';
import {
  getViewCache,
  getViewCacheVersion,
  invalidateViewCache,
  setViewCache,
} from '../local/viewCache';
import { validateWorkoutSet } from '../local/workoutSet';

describe('parseDayLabel & rhythmDayChar', () => {
  it('splits structured day labels into tag, clean title, and muscle list', () => {
    expect(parseDayLabel('Day 3：居家下肢与核心（臀 + 腿 + 腹）')).toEqual({
      dayTag: 'Day 3',
      title: '居家下肢与核心',
      muscles: ['臀', '腿', '腹'],
    });
    expect(parseDayLabel('Day 1：推日（胸 + 肩 + 三头）')).toEqual({
      dayTag: 'Day 1',
      title: '推日',
      muscles: ['胸', '肩', '三头'],
    });
  });

  it('produces unambiguous single-character rhythm icons', () => {
    expect(rhythmDayChar('Day 1：推日（胸 + 肩 + 三头）', 1)).toBe('推');
    expect(rhythmDayChar('Day 2：居家上肢拉（背 + 二头 + 后束）', 1)).toBe('拉');
    expect(rhythmDayChar('Day 3：居家下肢与核心（臀 + 腿 + 腹）', 1)).toBe('腿');
    expect(rhythmDayChar('Day 2：居家拉 + 下肢 + 核心', 1)).toBe('全');
    expect(rhythmDayChar(null, 0)).toBe('休');
    expect(rhythmDayChar('Day 1：推日', 2)).toBe('多');
  });
});

describe('workoutSet & calculators', () => {
  it('validates workout set inputs accurately', () => {
    expect(validateWorkoutSet({ weight_kg: '60', reps: '8' })).toEqual({
      valid: true,
      weight_kg: 60,
      reps: 8,
    });
    expect(validateWorkoutSet({ weight_kg: '0', reps: '12' })).toEqual({
      valid: true,
      weight_kg: 0,
      reps: 12,
    });
    expect(validateWorkoutSet({ weight_kg: '-5', reps: '8' }).valid).toBe(false);
    expect(validateWorkoutSet({ weight_kg: '40', reps: '0' }).valid).toBe(false);
  });

  it('computes Epley 1RM and session volume', () => {
    expect(estimateOneRepMax(100, 1).estimated_1rm_kg).toBe(100);
    expect(estimateOneRepMax(100, 5).epley_kg).toBeCloseTo(116.7, 1);

    const vol = calculateSessionVolume([
      {
        set_id: 's1',
        session_id: 'sess1',
        exercise_key: 'bench',
        exercise_name: '平板卧推',
        set_number: 1,
        weight_kg: 80,
        reps: 8,
        rpe: 8,
        is_warmup: false,
        pain_flag: false,
        notes: '',
      },
      {
        set_id: 's2',
        session_id: 'sess1',
        exercise_key: 'bench',
        exercise_name: '平板卧推',
        set_number: 0,
        weight_kg: 40,
        reps: 10,
        rpe: 5,
        is_warmup: true,
        pain_flag: false,
        notes: '',
      },
    ]);
    expect(vol.working_sets).toBe(1);
    expect(vol.total_tonnage_kg).toBe(640);
  });
});

describe('backup validation', () => {
  it('accepts valid v1 backup containing 30-day challenge meta', () => {
    const payload = {
      schema_version: 1,
      exported_at: '2026-12-31T00:00:00.000Z',
      app: 'ApexCoach',
      data: {
        profiles: [],
        training_plans: [],
        nutrition_plans: [],
        workout_sessions: [],
        daily_logs: [],
        body_metrics: [],
        review_reports: [],
        meta: [
          {
            key: 'fat_loss_challenge_30:local_user',
            value: {
              userId: 'local_user',
              mode: 'cardio',
              startDate: '2026-12-31',
              planId: null,
              cardio: { '2026-12-31': 30 },
              cardioSchedule: { activity: 'stairs', weekdays: [1, 2, 3, 4, 5, 6], minutes: 30 },
            },
          },
        ],
      },
    };
    expect(() => validateBackup(payload)).not.toThrow();
  });

  it('rejects invalid backup payloads', () => {
    expect(() => validateBackup({ app: 'OtherApp' })).toThrow();
  });
});

describe('viewCache version guard', () => {
  it('blocks stale in-flight writes after cache invalidation', () => {
    invalidateViewCache();
    const staleVersion = getViewCacheVersion();
    invalidateViewCache();
    const freshVersion = getViewCacheVersion();

    expect(freshVersion).toBeGreaterThan(staleVersion);
    expect(setViewCache('summary:u1', { stale: true }, staleVersion)).toBe(false);
    expect(getViewCache('summary:u1')).toBeUndefined();

    expect(setViewCache('summary:u1', { fresh: true }, freshVersion)).toBe(true);
    expect(getViewCache('summary:u1')).toEqual({ fresh: true });
  });
});
