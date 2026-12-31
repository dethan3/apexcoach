import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  ChevronRight,
  HelpCircle,
  MoreHorizontal,
  Plus,
  SkipForward,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import type { LoggedSetRow } from '../../hooks/useWorkoutDraft';
import { validateWorkoutSet } from '../../local/workoutSet';
import { BottomSheet } from '../BottomSheet';
import { VideoDemoBadge } from '../VideoDemoBadge';
import { RestProgressRing } from '../WorkoutRestTimer';
import { RPE_OPTIONS } from './constants';
import { WorkoutSetStepper } from './WorkoutSetStepper';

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
  const [menuOpen, setMenuOpen] = useState(false);

  const completedInEx = rows.filter((r) => r.done).length;
  const allSkipped = rows.length > 0 && rows.every((r) => r.skipped);
  const firstPendingIdx = rows.findIndex((r) => !r.done && !r.skipped);
  const activeSetIdx =
    editingSetKey && editingSetKey.startsWith(`${ex.exercise_key}:`)
      ? Number(editingSetKey.split(':')[1])
      : firstPendingIdx;

  const restRatio = Math.min(1, Math.max(0, restSeconds / Math.max(1, restTotal)));
  const restUrgent = restSeconds > 0 && restSeconds <= 5;
  const restTimeLabel = `${Math.floor(restSeconds / 60)}:${String(restSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="w-full min-w-0 shrink-0 snap-center px-0.5">
      <div className="apple-card overflow-hidden">
        <div className="p-6">
          {/* 1. Pure Calm Header: Title + 1-line subtitle + 2 quiet icon buttons */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-[20px] font-bold leading-snug tracking-tight text-fg">
                {ex.name}
              </h3>
              <p className="mt-1 text-[13px] text-muted tabular-nums">
                {completedInEx}/{rows.length} 组 · 目标 {ex.rep_range} 次
                {target?.last_best_set ? ` · 上次 ${target.last_best_set}` : ''}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <VideoDemoBadge
                demo={ex.video_demo}
                cardId={ex.card_id}
                exerciseName={ex.name}
                cues={ex.cues}
                iconOnly
              />
              <button
                type="button"
                aria-label="动作详情与选项"
                onClick={() => setMenuOpen(true)}
                className="flex size-9 items-center justify-center rounded-full bg-raised text-subtle transition active:scale-90 hover:text-fg"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 2. Serene Set Logger — Zero visual clutter */}
          <div className="mt-6">
            {allSkipped ? (
              <div className="flex items-center justify-between rounded-xl bg-raised px-4 py-4 text-[14px]">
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
              <div className="space-y-5">
                {/* Whisper-quiet Completed Sets List */}
                {rows.some((r, i) => (r.done || r.skipped) && i !== activeSetIdx) && (
                  <div className="divide-y divide-contrast/[0.06] border-y border-contrast/[0.06]">
                    {rows.map((row, rIdx) => {
                      if (rIdx === activeSetIdx || (!row.done && !row.skipped)) return null;
                      return (
                        <button
                          key={rIdx}
                          type="button"
                          onClick={() => onSetEditingSetKey(`${ex.exercise_key}:${rIdx}`)}
                          className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left text-[14px] transition active:opacity-70"
                        >
                          <div className="flex items-center gap-3 tabular-nums">
                            <span
                              className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                row.skipped
                                  ? 'bg-raised text-faint'
                                  : 'bg-[#CCFF00] text-black'
                              }`}
                            >
                              {row.skipped ? '—' : '✓'}
                            </span>
                            <span className="text-[13px] text-muted">第 {rIdx + 1} 组</span>
                            {row.skipped ? (
                              <span className="text-[13px] text-faint">跳过</span>
                            ) : (
                              <span className="font-semibold text-fg">
                                {row.weight_kg || '0'} kg × {row.reps || '0'}
                                {row.pain_flag && (
                                  <span className="ml-2 text-[12px] font-medium text-danger">
                                    不适
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                          <span className="text-[12px] text-faint">修改</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Active Set Focal Block */}
                {activeSetIdx >= 0 && rows[activeSetIdx] && (() => {
                  const row = rows[activeSetIdx]!;
                  const values =
                    invalidSetKey === `${ex.exercise_key}:${activeSetIdx}`
                      ? validateWorkoutSet(row)
                      : undefined;
                  const error = values?.valid === false ? values : undefined;

                  return (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold text-muted tabular-nums">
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
                              row.pain_flag ? 'text-danger' : 'text-faint hover:text-muted'
                            }`}
                          >
                            <AlertCircle className="size-3.5" aria-hidden="true" />
                            <span>{row.pain_flag ? '有不适' : '不适'}</span>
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

                      {/* Generous Hero Weight & Reps Touch Tiles */}
                      <div className="grid grid-cols-2 gap-3">
                        <WorkoutSetStepper
                          label="重量 (kg)"
                          ariaLabel="重量（kg）"
                          value={row.weight_kg}
                          step={2.5}
                          inputStep="0.5"
                          min={0}
                          inputMode="decimal"
                          decrementLabel="减少 2.5 公斤"
                          incrementLabel="增加 2.5 公斤"
                          invalid={error?.field === 'weight_kg'}
                          onChange={(weight_kg) =>
                            onUpdateSetRow(ex.exercise_key, activeSetIdx, { weight_kg })
                          }
                        />
                        <WorkoutSetStepper
                          label="次数"
                          ariaLabel="次数"
                          value={row.reps}
                          step={1}
                          min={1}
                          inputMode="numeric"
                          decrementLabel="减少 1 次"
                          incrementLabel="增加 1 次"
                          invalid={error?.field === 'reps'}
                          onChange={(reps) =>
                            onUpdateSetRow(ex.exercise_key, activeSetIdx, { reps })
                          }
                        />
                      </div>

                      {/* Lightweight RPE Selector */}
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
                              className={`min-h-8 rounded-lg text-[12px] font-semibold transition ${
                                active ? 'bg-surface text-fg' : 'text-muted hover:text-fg'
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

                      {/* Single Full-Width Primary CTA */}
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
                        className={`flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px] transition ${
                          isResting ? 'bg-raised font-semibold text-muted' : 'volt-btn'
                        }`}
                      >
                        <Check className="size-4 stroke-[2.6]" />
                        <span>{isResting ? '组间休息中…' : `完成第 ${activeSetIdx + 1} 组`}</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Footer Controls: Explicit choices when exercise done; ultra-quiet links while active */}
                {activeSetIdx < 0 ? (
                  <div className="space-y-3 pt-1">
                    <div className="text-center text-[13px] text-muted">本动作全部组已完成</div>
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
                  <div className="flex items-center justify-between pt-0.5 text-[13px]">
                    <button
                      type="button"
                      onClick={() => onAddSetRow(ex.exercise_key)}
                      className="inline-flex items-center gap-1 text-muted transition hover:text-fg"
                    >
                      <Plus className="size-3.5" />
                      <span>追加一组</span>
                    </button>
                    {exIdx < totalExercises - 1 && (
                      <button
                        type="button"
                        onClick={onNextExercise}
                        className="inline-flex items-center gap-0.5 font-medium text-muted transition hover:text-fg"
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

        {/* Fused bottom rest extension */}
        <div aria-hidden={!isResting} data-open={isResting} className="rest-inline-drawer">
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
                    <span className="text-[12px] text-white/60">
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

      {/* Progressive-Disclosure Exercise Detail & Actions Sheet */}
      {menuOpen && (
        <BottomSheet
          title={ex.name.split('（')[0] ?? ex.name}
          onClose={() => setMenuOpen(false)}
          desktopCentered
          swipeToClose
        >
          <div className="subtle-scroll safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-4">
            {/* Metadata & Coaching Reference */}
            <div className="space-y-3 rounded-[18px] bg-raised p-4 text-[13px]">
              <div className="flex items-center justify-between text-muted tabular-nums">
                <span>目标肌群：{ex.target_muscle}</span>
                <span>建议间歇 {restPreset ?? ex.rest_sec}s</span>
              </div>
              {target ? (
                <p className="leading-relaxed text-fg">{target.today_suggestion}</p>
              ) : (
                <p className="leading-relaxed text-subtle">
                  首次试重选「做完 {ex.rep_range} 次还能留 2 次余量」的重量即可。
                </p>
              )}
              {ex.cues.length > 0 && (
                <ul className="list-disc space-y-1 border-t border-contrast/[0.06] pt-3 pl-4 text-muted">
                  {ex.cues.map((cue, i) => (
                    <li key={i}>{cue}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Clean Vertical Action List */}
            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {ex.alternatives && ex.alternatives.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSwapExercise(ex.exercise_key);
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06]"
                >
                  <ArrowLeftRight className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1">更换平替动作</span>
                  <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTroubleshoot(ex.name);
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06]"
              >
                <Stethoscope className="size-4 text-danger" aria-hidden="true" />
                <span className="flex-1">痛感与排障</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGlossary();
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06]"
              >
                <HelpCircle className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">新手术语速查</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              {!allSkipped && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSkipExercise(ex.exercise_key);
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-danger transition active:bg-contrast/[0.06]"
                >
                  <SkipForward className="size-4" aria-hidden="true" />
                  <span className="flex-1">跳过本动作</span>
                </button>
              )}
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
