import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Minus,
  Plus,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import type { LoggedSetRow } from '../../hooks/useWorkoutDraft';
import { validateWorkoutSet } from '../../local/workoutSet';
import { VideoDemoBadge } from '../VideoDemoBadge';
import { RestProgressRing } from '../WorkoutRestTimer';
import { RPE_OPTIONS, stepNumberValue } from './constants';

interface ExerciseTarget {
  last_best_set: string | null;
  last_est_1rm_kg: number | null;
  today_suggestion: string;
}

interface Props {
  exercise: PlannedExercise;
  exerciseIndex: number;
  totalExercises: number;
  rows: LoggedSetRow[];
  target?: ExerciseTarget;
  restPreset: number | null;
  isResting: boolean;
  restSeconds: number;
  restTotal: number;
  onAdjustRest: (deltaSec: number) => void;
  onSkipRest: () => void;
  editingSetKey: string | null;
  invalidSetKey: string | null;
  onSetEditingSetKey: (key: string | null) => void;
  onUpdateSetRow: (
    exKey: string,
    idx: number,
    patch: Partial<LoggedSetRow>,
    restSec?: number,
  ) => void;
  onAddSetRow: (exKey: string) => void;
  onRemoveSetRow: (exKey: string, idx: number) => void;
  onSkipExercise: (exKey: string) => void;
  onRestoreExercise: (exKey: string) => void;
  onSwapExercise: (exKey: string) => void;
  onTroubleshoot: (exName: string) => void;
  onOpenGlossary: () => void;
  onNextExercise: () => void;
}

export function WorkoutExerciseCard({
  exercise: ex,
  exerciseIndex: exIdx,
  totalExercises,
  rows,
  target,
  restPreset,
  isResting,
  restSeconds,
  restTotal,
  onAdjustRest,
  onSkipRest,
  editingSetKey,
  invalidSetKey,
  onSetEditingSetKey,
  onUpdateSetRow,
  onAddSetRow,
  onRemoveSetRow,
  onSkipExercise,
  onRestoreExercise,
  onSwapExercise,
  onTroubleshoot,
  onOpenGlossary,
  onNextExercise,
}: Props) {
  const [cuesExpanded, setCuesExpanded] = useState(false);

  const completedInEx = rows.filter((r) => r.done).length;
  const isAllDone = completedInEx === rows.length && rows.length > 0;
  const exTonnage = Math.round(
    rows.reduce((acc, r) => {
      const w = Number(r.weight_kg);
      const reps = Number(r.reps);
      return r.done && Number.isFinite(w) && Number.isFinite(reps) ? acc + w * reps : acc;
    }, 0),
  );

  const allSkipped = rows.length > 0 && rows.every((r) => r.skipped);
  const firstPendingIdx = rows.findIndex((r) => !r.done && !r.skipped);
  const activeSetIdx =
    editingSetKey && editingSetKey.startsWith(`${ex.exercise_key}:`)
      ? Number(editingSetKey.split(':')[1])
      : firstPendingIdx;
  const remainingAfterActive = rows.filter(
    (r, i) => !r.done && !r.skipped && i !== activeSetIdx,
  ).length;

  const restRatio = Math.min(1, Math.max(0, restSeconds / Math.max(1, restTotal)));
  const restUrgent = restSeconds > 0 && restSeconds <= 5;
  const restTimeLabel = `${Math.floor(restSeconds / 60)}:${String(restSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="w-full min-w-0 shrink-0 snap-center px-0.5">
      <div className="apple-card overflow-hidden">
        <div className="p-5">
        {/* 1. Clean Header — Plain typography, zero pill soup */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-[13px] font-semibold text-muted tabular-nums">
                0{exIdx + 1}
              </span>
              <h3 className="break-words text-[19px] font-bold tracking-tight text-fg">
                {ex.name}
              </h3>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted tabular-nums">
              <span>{ex.target_muscle}</span>
              <span className="text-faint">·</span>
              <span>
                {completedInEx}/{rows.length} 组 × {ex.rep_range} 次
              </span>
              <span className="text-faint">·</span>
              <span>间歇 {restPreset ?? ex.rest_sec}s</span>
              {exTonnage > 0 && (
                <>
                  <span className="text-faint">·</span>
                  <span className="text-fg font-medium">{exTonnage} kg</span>
                </>
              )}
            </div>
          </div>

          {isAllDone && (
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-black">
              <Check className="size-4 stroke-[2.8]" aria-label="已完成" />
            </span>
          )}
        </div>

        {/* 2. Lightweight Tool Strip — Quiet ghost actions instead of loud pills */}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-contrast/[0.06] pb-3.5 text-[13px]">
          <VideoDemoBadge demo={ex.video_demo} cardId={ex.card_id} compact />
          {ex.alternatives && ex.alternatives.length > 0 && (
            <button
              type="button"
              onClick={() => onSwapExercise(ex.exercise_key)}
              className="inline-flex items-center gap-1.5 font-medium text-muted transition hover:text-fg"
            >
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              <span>换平替</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onTroubleshoot(ex.name)}
            className="inline-flex items-center gap-1.5 font-medium text-muted transition hover:text-danger"
          >
            <Stethoscope className="size-3.5" aria-hidden="true" />
            <span>痛感排障</span>
          </button>
        </div>

        {/* 3. Concise Coach Cue & Target — No bordered boxes */}
        <div className="mt-3.5 space-y-1.5 text-[13px] leading-relaxed">
          {target ? (
            <p className="text-subtle">
              <span className="font-semibold text-fg">参考：</span>
              {target.today_suggestion}
            </p>
          ) : (
            <p className="text-muted">
              首次试重留 2 次余量（RPE 8）·{' '}
              <button
                type="button"
                onClick={onOpenGlossary}
                className="font-medium text-accent hover:underline"
              >
                查看试重法
              </button>
            </p>
          )}

          {ex.cues.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setCuesExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-muted transition hover:text-fg"
              >
                <span>{cuesExpanded ? '收起动作要领' : `要领：${ex.cues[0]}`}</span>
                {ex.cues.length > 1 && (
                  <ChevronDown
                    className={`size-3.5 shrink-0 transition-transform ${
                      cuesExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
              {cuesExpanded && ex.cues.length > 1 && (
                <ul className="mt-1.5 space-y-1 pl-3 text-[12px] text-muted list-disc">
                  {ex.cues.map((cue, i) => (
                    <li key={i}>{cue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* 4. Flat Set Logger — Zero nested borders, Hero 28px Weight × Reps */}
        <div className="mt-5">
          {allSkipped ? (
            <div className="flex items-center justify-between rounded-xl bg-raised px-4 py-3.5 text-[13px]">
              <span className="text-muted">已跳过本动作</span>
              <button
                type="button"
                onClick={() => onRestoreExercise(ex.exercise_key)}
                className="font-semibold text-accent"
              >
                恢复练习
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Completed / Skipped sets as clean Apple-style hairline rows */}
              {rows.some((r, i) => (r.done || r.skipped) && i !== activeSetIdx) && (
                <div className="divide-y divide-contrast/[0.06] border-y border-contrast/[0.06]">
                  {rows.map((row, rIdx) => {
                    if (rIdx === activeSetIdx || (!row.done && !row.skipped)) return null;
                    const rpeLabel = RPE_OPTIONS.find((o) => o.val === row.rpe)?.label ?? row.rpe;
                    return (
                      <button
                        key={rIdx}
                        type="button"
                        onClick={() => onSetEditingSetKey(`${ex.exercise_key}:${rIdx}`)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 py-2.5 text-left text-[14px] transition active:opacity-70"
                      >
                        <div className="flex items-center gap-3 tabular-nums">
                          <span
                            className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              row.skipped
                                ? 'bg-raised text-faint'
                                : 'bg-[#CCFF00] text-black'
                            }`}
                          >
                            {row.skipped ? '—' : '✓'}
                          </span>
                          <span className="text-[13px] font-medium text-muted">
                            第 {rIdx + 1} 组
                          </span>
                          {row.skipped ? (
                            <span className="text-[13px] text-faint">已跳过</span>
                          ) : (
                            <span className="font-semibold text-fg">
                              {row.weight_kg || '0'} kg × {row.reps || '0'}
                              <span className="ml-2 text-[12px] font-normal text-muted">
                                {rpeLabel}
                              </span>
                              {row.pain_flag && (
                                <span className="ml-2 text-[12px] font-medium text-danger">
                                  不适
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[12px] text-faint">修改</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Active Set Input Block — Pure L2 borderless controls, large readable numbers */}
              {activeSetIdx >= 0 && rows[activeSetIdx] && (() => {
                const row = rows[activeSetIdx]!;
                const values =
                  invalidSetKey === `${ex.exercise_key}:${activeSetIdx}`
                    ? validateWorkoutSet(row)
                    : undefined;
                const error = values?.valid === false ? values : undefined;

                return (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-fg tabular-nums">
                        第 {activeSetIdx + 1} / {rows.length} 组
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                              pain_flag: !row.pain_flag,
                            })
                          }
                          className={`inline-flex items-center gap-1 text-[12px] font-medium transition ${
                            row.pain_flag ? 'text-danger' : 'text-muted hover:text-fg'
                          }`}
                        >
                          <AlertCircle className="size-3.5" aria-hidden="true" />
                          <span>{row.pain_flag ? '已标不适' : '标记不适'}</span>
                        </button>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              onSetEditingSetKey(null);
                              onRemoveSetRow(ex.exercise_key, activeSetIdx);
                            }}
                            aria-label="删除本组"
                            className="text-faint transition hover:text-danger"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Hero Weight & Reps Touch Tiles */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div
                        className={`rounded-xl bg-raised p-3 ${
                          error?.field === 'weight_kg' ? 'ring-1 ring-danger' : ''
                        }`}
                      >
                        <div className="text-center text-[12px] font-medium text-muted">
                          重量 (kg)
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            aria-label="减少 2.5 公斤"
                            onClick={() =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                weight_kg: stepNumberValue(row.weight_kg, -2.5, 0),
                              })
                            }
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-fg transition active:scale-90"
                          >
                            <Minus className="size-4" />
                          </button>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.5"
                            aria-label="重量（kg）"
                            aria-invalid={error?.field === 'weight_kg'}
                            value={row.weight_kg}
                            onChange={(e) =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                weight_kg: e.target.value,
                              })
                            }
                            placeholder="0"
                            className="w-full min-w-0 bg-transparent text-center text-[26px] font-bold leading-none text-fg tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            aria-label="增加 2.5 公斤"
                            onClick={() =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                weight_kg: stepNumberValue(row.weight_kg, 2.5, 0),
                              })
                            }
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-fg transition active:scale-90"
                          >
                            <Plus className="size-4" />
                          </button>
                        </div>
                      </div>

                      <div
                        className={`rounded-xl bg-raised p-3 ${
                          error?.field === 'reps' ? 'ring-1 ring-danger' : ''
                        }`}
                      >
                        <div className="text-center text-[12px] font-medium text-muted">次数</div>
                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            aria-label="减少 1 次"
                            onClick={() =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                reps: stepNumberValue(row.reps, -1, 0),
                              })
                            }
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-fg transition active:scale-90"
                          >
                            <Minus className="size-4" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            aria-label="次数"
                            aria-invalid={error?.field === 'reps'}
                            value={row.reps}
                            onChange={(e) =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                reps: e.target.value,
                              })
                            }
                            placeholder="0"
                            className="w-full min-w-0 bg-transparent text-center text-[26px] font-bold leading-none text-fg tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            aria-label="增加 1 次"
                            onClick={() =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, {
                                reps: stepNumberValue(row.reps, 1, 0),
                              })
                            }
                            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-fg transition active:scale-90"
                          >
                            <Plus className="size-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Unified iOS Segmented Control for RPE */}
                    <div
                      role="group"
                      aria-label="体感强度"
                      className="grid grid-cols-4 gap-1 rounded-xl bg-raised p-1"
                    >
                      {RPE_OPTIONS.map((opt) => {
                        const active = row.rpe === opt.val;
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onUpdateSetRow(ex.exercise_key, activeSetIdx, { rpe: opt.val })
                            }
                            className={`min-h-9 rounded-lg text-[13px] font-semibold transition ${
                              active ? 'bg-fg text-canvas' : 'text-muted hover:text-fg'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {error && (
                      <p role="alert" className="text-[13px] font-medium text-danger">
                        {error.message}
                      </p>
                    )}

                    {/* Primary CTA Row */}
                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onSkipExercise(ex.exercise_key)}
                        className="min-h-12 rounded-full bg-raised text-[14px] font-semibold text-muted transition active:scale-[0.97] hover:text-fg"
                      >
                        跳过
                      </button>
                      <button
                        type="button"
                        disabled={isResting}
                        onClick={() =>
                          onUpdateSetRow(
                            ex.exercise_key,
                            activeSetIdx,
                            { done: true, skipped: false },
                            ex.rest_sec,
                          )
                        }
                        className={`col-span-2 inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full text-[15px] transition ${
                          isResting ? 'bg-raised font-semibold text-muted' : 'volt-btn'
                        }`}
                      >
                        <Check className="size-4 stroke-[2.6]" />
                        <span>{isResting ? '休息中...' : `完成第 ${activeSetIdx + 1} 组`}</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Footer Actions: explicit clear controls when all sets are done, subtle links while in progress */}
              {activeSetIdx < 0 ? (
                <div className="space-y-2.5 pt-1">
                  <div className="text-[13px] font-medium text-muted">
                    本动作已完成 · 可追加一组或切换下一动作
                  </div>
                  <div className={exIdx < totalExercises - 1 ? 'grid grid-cols-2 gap-2.5' : 'flex'}>
                    <button
                      type="button"
                      onClick={() => onAddSetRow(ex.exercise_key)}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-raised text-[14px] font-semibold text-fg transition active:scale-[0.97]"
                    >
                      <Plus className="size-4" />
                      <span>追加一组</span>
                    </button>
                    {exIdx < totalExercises - 1 && (
                      <button
                        type="button"
                        onClick={onNextExercise}
                        className="volt-btn inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-full text-[14px]"
                      >
                        <span>下一动作</span>
                        <ChevronRight className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-1 text-[13px]">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onAddSetRow(ex.exercise_key)}
                      className="inline-flex items-center gap-1 font-medium text-muted transition hover:text-fg"
                    >
                      <Plus className="size-3.5" />
                      <span>追加一组</span>
                    </button>
                    {remainingAfterActive > 0 && (
                      <span className="text-faint tabular-nums">余 {remainingAfterActive} 组</span>
                    )}
                  </div>
                  {exIdx < totalExercises - 1 && (
                    <button
                      type="button"
                      onClick={onNextExercise}
                      className="inline-flex items-center gap-0.5 font-semibold text-accent"
                    >
                      <span>下一动作</span>
                      <ChevronRight className="size-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Fused bottom rest extension — extends the Exercise Card smoothly by one pill height */}
        <div
          aria-hidden={!isResting}
          data-open={isResting}
          className="rest-inline-drawer"
        >
          <div className="overflow-hidden">
            <div className="relative bg-[#0a0a0c] px-4 py-3 text-white">
              <div className="absolute inset-x-0 top-0 h-[2px] bg-white/10">
                <div
                  className={`h-full motion-safe:transition-[width,background-color] motion-safe:duration-300 ${
                    restUrgent ? 'bg-[#FF9F0A]' : 'bg-[#CCFF00]'
                  }`}
                  style={{ width: `${restRatio * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <RestProgressRing progress={restRatio} urgent={restUrgent} size={24} />
                  <div className="flex items-baseline gap-2">
                    <span
                      role={isResting ? 'timer' : undefined}
                      className={`text-[18px] font-bold leading-none tabular-nums ${
                        restUrgent ? 'text-[#FF9F0A]' : 'text-white'
                      }`}
                    >
                      {restTimeLabel}
                    </span>
                    <span className="text-[12px] font-medium text-white/60">
                      {restUrgent ? '准备下一组' : '组间休息'}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold">
                  <button
                    type="button"
                    tabIndex={isResting ? 0 : -1}
                    onClick={() => onAdjustRest(-15)}
                    className="min-h-9 rounded-full bg-white/12 px-2.5 text-white transition active:scale-95"
                  >
                    −15s
                  </button>
                  <button
                    type="button"
                    tabIndex={isResting ? 0 : -1}
                    onClick={() => onAdjustRest(30)}
                    className="min-h-9 rounded-full bg-white/12 px-2.5 text-white transition active:scale-95"
                  >
                    +30s
                  </button>
                  <button
                    type="button"
                    tabIndex={isResting ? 0 : -1}
                    onClick={onSkipRest}
                    className="min-h-9 rounded-full bg-[#CCFF00] px-3 font-bold text-black transition active:scale-95"
                  >
                    跳过
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
