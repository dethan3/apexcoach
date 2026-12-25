import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  HelpCircle,
  Timer,
  Trophy,
} from 'lucide-react';
import { api } from '../api';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { FeatureList } from '../components/FeatureList';
import { showToast } from '../components/Toast';
import { WorkoutRestSettings } from '../components/WorkoutRestTimer';
import { WorkoutExerciseCard } from '../components/workout/WorkoutExerciseCard';
import {
  BeginnerGlossaryModal,
  ExerciseSwapModal,
  FinishWorkoutModal,
  TroubleshootModal,
} from '../components/workout/WorkoutModals';
import { WorkoutRestDayCard } from '../components/workout/WorkoutRestDayCard';
import { WorkoutWarmupSection } from '../components/workout/WorkoutWarmupSection';
import { useRestTimer } from '../hooks/useRestTimer';
import {
  clearWorkoutDraft,
  hydrateWorkoutDraft,
  saveWorkoutDraftNow,
  useWorkoutDraftPersistence,
  type LoggedSetRow,
} from '../hooks/useWorkoutDraft';
import { toLocalIsoDate } from '../local/progress';
import { validateWorkoutSet } from '../local/workoutSet';

interface Props {
  userId: string;
  hasProfile: boolean;
  visible: boolean;
  trainingDataRevision: number;
  intent?: {
    overrideRest?: boolean;
    dayIndex?: number;
    planId?: string;
    nonce: number;
  };
  onGoToProfile: () => void;
  onGoToChallenge: () => void;
  onGoToMorningLogs?: () => void;
  onGoToPlans: (opts?: {
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
  }) => void;
}

export function TodayView({
  userId,
  hasProfile,
  visible,
  trainingDataRevision,
  intent,
  onGoToProfile,
  onGoToChallenge,
  onGoToMorningLogs,
  onGoToPlans,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [workoutSelection, setWorkoutSelection] = useState<{ dayIndex?: number; planId?: string }>(
    {},
  );
  const loadRequest = useRef(0);
  const [overrideRestDay, setOverrideRestDay] = useState(false);
  const [checkedWarmups, setCheckedWarmups] = useState<Record<number, boolean>>({});
  const [setsByEx, setSetsByEx] = useState<Record<string, LoggedSetRow[]>>({});
  const [restSettingsOpen, setRestSettingsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Awaited<ReturnType<typeof api.logWorkout>> | null>(null);
  const currentTrainingDataRevision = useRef(trainingDataRevision);
  const startedAtRef = useRef<number>(Date.now());

  const [troubleTarget, setTroubleTarget] = useState<string | null>(null);
  const [troubleLoading, setTroubleLoading] = useState(false);
  const [troubleData, setTroubleData] = useState<
    Awaited<ReturnType<typeof api.troubleshootExercise>> | null
  >(null);

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [swapTargetEx, setSwapTargetEx] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [activeExIdx, setActiveExIdx] = useState<number>(0);
  const [editingSetKey, setEditingSetKey] = useState<string | null>(null);
  const [invalidSetKey, setInvalidSetKey] = useState<string | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const restTimer = useRestTimer(userId);

  function scrollToExercise(idx: number) {
    const el = carouselRef.current;
    setActiveExIdx(idx);
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
  }

  function handleCarouselScroll() {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeExIdx) setActiveExIdx(idx);
  }

  async function loadToday(selection = workoutSelection) {
    const request = ++loadRequest.current;
    setLoading(true);
    try {
      const res = await api.getToday(userId, selection.dayIndex, selection.planId);
      if (request !== loadRequest.current) return;
      setData(res);
      if (res.preview.next_day) {
        const hydrated = hydrateWorkoutDraft(
          userId,
          res.preview.plan_id,
          res.preview.next_day.day_index,
          res.preview.next_day.exercises,
        );
        setSetsByEx(hydrated.setsByEx);
        setCheckedWarmups(hydrated.checkedWarmups);
        setActiveExIdx(0);
      }
    } catch (err) {
      if (request === loadRequest.current) {
        showToast(err instanceof Error ? err.message : '加载今日训练失败，请稍后重试', 'error');
      }
    } finally {
      if (request === loadRequest.current) setLoading(false);
    }
  }

  useEffect(() => {
    const selection = { dayIndex: intent?.dayIndex, planId: intent?.planId };
    setWorkoutSelection(selection);
    setOverrideRestDay(Boolean(intent?.overrideRest));
    void loadToday(selection);
  }, [userId, intent?.nonce]);

  useEffect(() => {
    if (currentTrainingDataRevision.current === trainingDataRevision) return;
    currentTrainingDataRevision.current = trainingDataRevision;
    let active = true;
    const request = loadRequest.current;
    void api
      .getToday(userId, workoutSelection.dayIndex, workoutSelection.planId)
      .then((updated) => {
        if (active && request === loadRequest.current) setData(updated);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [trainingDataRevision, workoutSelection, userId]);

  useWorkoutDraftPersistence(
    userId,
    data?.preview.plan_id,
    data?.preview.next_day?.day_index,
    setsByEx,
    checkedWarmups,
  );

  function chooseWorkout(planId: string, dayIndex: number) {
    if (
      data?.preview.plan_id === planId &&
      data.preview.next_day?.day_index === dayIndex &&
      !data.preview.is_today_rest_day
    ) {
      return;
    }
    const selection = { planId, dayIndex };
    setWorkoutSelection(selection);
    setEditingSetKey(null);
    setInvalidSetKey(null);
    void loadToday(selection);
  }

  const liveStats = useMemo(() => {
    let totalSets = 0;
    let doneSets = 0;
    let tonnage = 0;
    for (const rows of Object.values(setsByEx)) {
      for (const r of rows) {
        totalSets++;
        if (r.done && !r.skipped) {
          const values = validateWorkoutSet(r);
          if (values.valid) {
            doneSets++;
            tonnage += values.weight_kg * values.reps;
          }
        }
      }
    }
    const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
    return { totalSets, doneSets, tonnage: Math.round(tonnage), pct };
  }, [setsByEx]);

  async function handleSwapExercise(exKey: string, altName: string) {
    if (!data?.preview.next_day) return;
    setSwapping(true);
    try {
      await api.swapExercise(userId, {
        plan_id: data.preview.plan_id ?? undefined,
        day_index: data.preview.next_day.day_index,
        exercise_key: exKey,
        alternative_name: altName,
      });
      setSwapTargetEx(null);
      showToast(`已切换为：${altName}`, 'success');
      await loadToday();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换失败，请重试', 'error');
    } finally {
      setSwapping(false);
    }
  }

  async function handleTroubleshoot(exName: string) {
    setTroubleTarget(exName);
    setTroubleLoading(true);
    setTroubleData(null);
    try {
      const res = await api.troubleshootExercise(exName, '发力感差或关节不适痛感');
      setTroubleData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '排障查询失败，请重试', 'error');
    } finally {
      setTroubleLoading(false);
    }
  }

  function updateSetRow(
    exKey: string,
    idx: number,
    patch: Partial<LoggedSetRow>,
    restSec?: number,
  ) {
    if (patch.done) {
      if (restTimer.restEndAt !== null && Date.now() < restTimer.restEndAt) return;
      const current = setsByEx[exKey]?.[idx];
      if (!current) return;
      if (!validateWorkoutSet({ ...current, ...patch }).valid) {
        setInvalidSetKey(`${exKey}:${idx}`);
        return;
      }
      setInvalidSetKey(null);
    }

    setSetsByEx((prev) => {
      const rows = [...(prev[exKey] ?? [])];
      const updated = { ...rows[idx]!, ...patch };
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
      const nextSetsByEx = { ...prev, [exKey]: rows };
      if (patch.done || patch.skipped) {
        saveWorkoutDraftNow(
          userId,
          data?.preview.plan_id,
          data?.preview.next_day?.day_index,
          nextSetsByEx,
          checkedWarmups,
        );
      }
      return nextSetsByEx;
    });

    const hasRemainingSets = data?.preview.next_day
      ? data.preview.next_day.exercises.some((exercise) => {
          const rows = setsByEx[exercise.exercise_key] ?? [];
          return rows.some((row, rowIdx) => {
            if (exercise.exercise_key === exKey && rowIdx === idx) {
              return !(patch.done ?? row.done) && !(patch.skipped ?? row.skipped);
            }
            return !row.done && !row.skipped;
          });
        })
      : true;

    if (patch.done && restSec !== undefined) {
      if (hasRemainingSets) {
        const exName = data?.preview.next_day?.exercises
          .find((e) => e.exercise_key === exKey)
          ?.name.split('（')[0];
        restTimer.start(restTimer.restPreset ?? restSec, exName);
      } else {
        restTimer.skip();
      }
    }

    if ((patch.done || patch.skipped) && data?.preview.next_day) {
      setEditingSetKey(null);
    }
  }

  function skipWholeExercise(exKey: string) {
    setEditingSetKey(null);
    setSetsByEx((prev) => {
      const rows = prev[exKey] ?? [];
      return {
        ...prev,
        [exKey]: rows.map((r) => (r.done ? r : { ...r, done: false, skipped: true })),
      };
    });
    showToast('已跳过该动作', 'info');
    if (data?.preview.next_day) {
      const list = data.preview.next_day.exercises;
      const curIdx = list.findIndex((e) => e.exercise_key === exKey);
      const nextIdx = list.findIndex(
        (e, i) => i > curIdx && (setsByEx[e.exercise_key] ?? []).some((r) => !r.done && !r.skipped),
      );
      if (nextIdx !== -1) {
        window.setTimeout(() => scrollToExercise(nextIdx), 200);
      }
    }
  }

  function restoreSkippedExercise(exKey: string) {
    setSetsByEx((prev) => ({
      ...prev,
      [exKey]: (prev[exKey] ?? []).map((r) => (r.skipped ? { ...r, skipped: false } : r)),
    }));
  }

  function addSetRow(exKey: string) {
    setSetsByEx((prev) => {
      const rows = prev[exKey] ?? [];
      const last = rows[rows.length - 1];
      return {
        ...prev,
        [exKey]: [
          ...rows,
          {
            weight_kg: last?.weight_kg ?? '',
            reps: last?.reps ?? '',
            rpe: last?.rpe ?? '8',
            pain_flag: false,
            done: false,
          },
        ],
      };
    });
  }

  function removeSetRow(exKey: string, idx: number) {
    setSetsByEx((prev) => {
      const rows = prev[exKey] ?? [];
      if (rows.length <= 1) return prev;
      return { ...prev, [exKey]: rows.filter((_, i) => i !== idx) };
    });
  }

  function buildValidFlatSets(): Parameters<typeof api.logWorkout>[0]['sets'] {
    if (!data?.preview.next_day) return [];
    const flatSets: Parameters<typeof api.logWorkout>[0]['sets'] = [];
    for (const ex of data.preview.next_day.exercises) {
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
    return flatSets;
  }

  function getSetsForSubmission() {
    const exercises = data?.preview.next_day?.exercises ?? [];
    for (const [exIdx, exercise] of exercises.entries()) {
      const invalidIdx = (setsByEx[exercise.exercise_key] ?? []).findIndex(
        (row) => row.done && !row.skipped && !validateWorkoutSet(row).valid,
      );
      if (invalidIdx < 0) continue;
      const key = `${exercise.exercise_key}:${invalidIdx}`;
      setEditingSetKey(key);
      setInvalidSetKey(key);
      scrollToExercise(exIdx);
      showToast(`请检查「${exercise.name}」第 ${invalidIdx + 1} 组`, 'error');
      return null;
    }

    const flatSets = buildValidFlatSets();
    if (flatSets.length === 0) {
      showToast('请至少完成 1 组训练后再提交', 'error');
      return null;
    }
    return flatSets;
  }

  function requestFinishWorkout() {
    if (getSetsForSubmission()) setFinishConfirmOpen(true);
  }

  async function handleConfirmFinishWorkout() {
    if (!data?.preview.next_day) return;
    const flatSets = getSetsForSubmission();
    if (!flatSets) {
      setFinishConfirmOpen(false);
      return;
    }

    const durationMin = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 60000));
    setSubmitting(true);
    try {
      const res = await api.logWorkout({
        user_id: userId,
        plan_id: data.preview.plan_id,
        day_index: data.preview.next_day.day_index,
        day_label: data.preview.next_day.day_label,
        duration_min: durationMin,
        sets: flatSets,
      });
      clearWorkoutDraft(userId, data.preview.plan_id, data.preview.next_day.day_index);
      setFinishConfirmOpen(false);
      restTimer.skip();
      setWorkoutSelection({});
      setFeedback(res);
      showToast('本次训练已保存，PR 与容量已更新', 'success');
      startedAtRef.current = Date.now();
      await loadToday({});
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败，请重试', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-64 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const cardioCard = data?.preview.today_cardio && (
    <ChallengeCardioCard cardio={data.preview.today_cardio} onOpen={onGoToChallenge} />
  );

  if (!data?.preview.has_active_plan) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        {cardioCard}
        <section className="apple-card p-5 sm:p-6">
          {cardioCard && (
            <div className="mb-2 text-[12px] font-semibold text-accent">
              基础训练计划 · 暂未添加
            </div>
          )}
          <h2 className="text-[22px] font-bold tracking-tight text-fg">
            {cardioCard ? '添加基础训练计划' : '还没有训练计划'}
          </h2>
          <p className="mt-1 text-[14px] text-muted">
            {cardioCard
              ? '当前仅有有氧，添加计划即可逐组记录'
              : '等你添加一份计划，这里显示今日动作'}
          </p>
          <div className="mt-4 border-t border-contrast/[0.06] pt-2">
            <FeatureList
              features={[
                {
                  icon: Dumbbell,
                  title: '记录重量与次数',
                  description: '逐组录入，自动对照上次',
                },
                {
                  icon: Activity,
                  title: '组间休息计时',
                  description: '完成一组自动倒计时',
                },
                {
                  icon: ArrowLeftRight,
                  title: '随时换平替',
                  description: '器械被占一键替换',
                },
              ]}
            />
          </div>
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-4 inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-[14px]"
          >
            {hasProfile ? '添加训练计划' : '创建训练计划'}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
      </div>
    );
  }

  const { fatigue, next_day, exercise_targets } = data.preview;
  const today = toLocalIsoDate();
  const todayLog = data.recent_logs.find((log) => log.log_date === today);
  const showRestDayView =
    data.preview.is_today_rest_day && !overrideRestDay && workoutSelection.dayIndex == null;
  const multipleRoutines = new Set(data.preview.available_days.map((day) => day.plan_id)).size > 1;
  const todayFormatted = data.preview.today_date
    ? `${Number(data.preview.today_date.slice(5, 7))}月${Number(data.preview.today_date.slice(8, 10))}日 ${data.preview.today_weekday_label}`
    : '';
  const fatigueDotClass =
    fatigue.light === 'green'
      ? 'bg-emerald-400'
      : fatigue.light === 'yellow'
        ? 'bg-[#FF9F0A]'
        : 'bg-[#FF453A]';

  const showRestDock = !showRestDayView && restTimer.isResting;
  const swapExerciseTarget =
    swapTargetEx && next_day
      ? next_day.exercises.find((e) => e.exercise_key === swapTargetEx) ?? null
      : null;

  return (
    <div className="space-y-5">
      {cardioCard}

      {/* Post-Workout PR Summary */}
      {feedback && (
        <div className="apple-card p-4">
          <div className="flex items-center gap-2.5 text-[15px] font-bold text-accent">
            <Trophy className="size-4 shrink-0" />
            <span>{feedback.summary_message}</span>
          </div>
          {feedback.pain_alerts.length > 0 && (
            <div className="mt-2 space-y-1 text-[12px] text-warning">
              {feedback.pain_alerts.map((a, i) => (
                <div key={i}>⚠ {a}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {showRestDayView ? (
        <WorkoutRestDayCard
          todayFormatted={todayFormatted}
          hasCardio={Boolean(cardioCard)}
          availableDays={data.preview.available_days ?? []}
          multipleRoutines={multipleRoutines}
          onStartNextWorkout={() => setOverrideRestDay(true)}
          onSelectDay={(planId, dayIndex) => {
            setOverrideRestDay(true);
            chooseWorkout(planId, dayIndex);
          }}
          onGoToMorningLogs={onGoToMorningLogs}
          onGoToRestNutrition={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'rest_day' })}
        />
      ) : (
        <>
          {data.preview.is_today_rest_day && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-2.5 text-[13px]">
              <span className="text-muted">休息日提前加练</span>
              <button
                type="button"
                onClick={() => {
                  setOverrideRestDay(false);
                  setWorkoutSelection({});
                  void loadToday({});
                }}
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-fg"
              >
                <ChevronLeft className="size-3.5" />
                <span>返回选练</span>
              </button>
            </div>
          )}

          {/* Compact Focused Workout Header */}
          <section className="apple-card p-5">
            <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
              <div className="flex items-center gap-2">
                {todayFormatted && <span>{todayFormatted}</span>}
                <span className="inline-flex items-center gap-1.5 text-subtle">
                  <span className={`size-1.5 rounded-full ${fatigueDotClass}`} />
                  <span>{fatigue.headline}</span>
                </span>
                {data.preview.today_completed && (
                  <span className="font-semibold text-success">· 已打卡</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setRestSettingsOpen(true)}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-muted transition hover:text-fg"
              >
                <Timer className="size-3.5" aria-hidden="true" />
                <span>{restTimer.restPreset === null ? '按计划' : `${restTimer.restPreset}s`}</span>
              </button>
            </div>

            <div className="mt-2.5">
              {multipleRoutines && (
                <p className="text-[12px] font-semibold text-accent">{data.preview.plan_title}</p>
              )}
              <h1 className="text-[22px] font-bold tracking-tight text-fg">
                {next_day?.day_label}
              </h1>
              <p className="mt-0.5 text-[13px] text-muted">{next_day?.focus}</p>
            </div>

            {/* Clean Progress Bar + Inline Metrics */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-[13px] tabular-nums">
                <span className="font-semibold text-fg">
                  已完成 {liveStats.doneSets} / {liveStats.totalSets} 组
                </span>
                <span className="font-medium text-muted">
                  容量 {liveStats.tonnage.toLocaleString()} kg
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                <div
                  className="h-full rounded-full bg-[#CCFF00] transition-[width] duration-300"
                  style={{ width: `${liveStats.pct}%` }}
                />
              </div>
            </div>

            {/* Compact Day Switcher (if multiple days) */}
            {data.preview.available_days && data.preview.available_days.length > 1 && (
              <div className="no-scrollbar mt-4 flex max-w-full items-center gap-1.5 overflow-x-auto">
                {data.preview.available_days.map((d) => {
                  const isCurrent =
                    d.plan_id === data.preview.plan_id && d.day_index === next_day?.day_index;
                  return (
                    <button
                      key={`${d.plan_id}:${d.day_index}`}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => chooseWorkout(d.plan_id, d.day_index)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                        isCurrent ? 'bg-fg text-canvas' : 'bg-raised text-muted hover:text-fg'
                      }`}
                    >
                      {multipleRoutines ? `${d.plan_title} · ` : ''}
                      {d.day_label.split('（')[0]}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quiet Quick Links Row */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-contrast/[0.06] pt-3 text-[13px]">
              {onGoToMorningLogs && (
                <button
                  type="button"
                  onClick={onGoToMorningLogs}
                  className="font-medium text-muted transition hover:text-fg"
                >
                  晨起状态 ·{' '}
                  <span className={todayLog ? 'text-success' : 'text-subtle'}>
                    {todayLog ? '已记' : '未记'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'training_day' })}
                className="font-medium text-muted tabular-nums transition hover:text-fg"
              >
                今日热量 ·{' '}
                <span className="text-subtle">
                  {data.nutrition_plan?.payload.training_day.calories_kcal ?? '--'} kcal
                </span>
              </button>
              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="inline-flex items-center gap-1 font-medium text-muted transition hover:text-fg"
              >
                <HelpCircle className="size-3.5" />
                <span>术语指南</span>
              </button>
            </div>
          </section>

          {next_day && (
            <WorkoutWarmupSection
              warmups={next_day.warmups}
              checkedWarmups={checkedWarmups}
              onToggleWarmup={(idx, checked) =>
                setCheckedWarmups((p) => ({ ...p, [idx]: checked }))
              }
            />
          )}

          {/* Exercise Carousel */}
          {next_day && (
            <section className="min-w-0 max-w-full space-y-3">
              {/* Exercise Stepper Strip */}
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                  {next_day.exercises.map((ex, idx) => {
                    const rows = setsByEx[ex.exercise_key] ?? [];
                    const doneCount = rows.filter((r) => r.done).length;
                    const allDone = doneCount === rows.length && rows.length > 0;
                    const active = activeExIdx === idx;
                    return (
                      <button
                        key={ex.exercise_key}
                        type="button"
                        onClick={() => scrollToExercise(idx)}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                          active
                            ? 'bg-fg text-canvas'
                            : allDone
                              ? 'bg-surface text-accent'
                              : 'bg-surface text-muted hover:text-fg'
                        }`}
                      >
                        <span className="tabular-nums">0{idx + 1}</span>
                        <span className="max-w-[7em] truncate">{ex.name.split('（')[0]}</span>
                        {allDone && <Check className="size-3 stroke-[2.8]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="hidden shrink-0 items-center gap-1 sm:flex">
                  <button
                    type="button"
                    disabled={activeExIdx <= 0}
                    onClick={() => scrollToExercise(Math.max(0, activeExIdx - 1))}
                    aria-label="上一个动作"
                    className="flex size-8 items-center justify-center rounded-full bg-surface text-subtle transition hover:text-fg disabled:opacity-30"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="min-w-[2.4rem] text-center text-[12px] font-semibold tabular-nums text-muted">
                    {activeExIdx + 1}/{next_day.exercises.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeExIdx >= next_day.exercises.length - 1}
                    onClick={() =>
                      scrollToExercise(Math.min(next_day.exercises.length - 1, activeExIdx + 1))
                    }
                    aria-label="下一个动作"
                    className="flex size-8 items-center justify-center rounded-full bg-surface text-subtle transition hover:text-fg disabled:opacity-30"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              {/* Horizontal Scroll-Snap Carousel */}
              <div
                ref={carouselRef}
                onScroll={handleCarouselScroll}
                className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
              >
                {next_day.exercises.map((ex, exIdx) => (
                  <WorkoutExerciseCard
                    key={ex.exercise_key}
                    exercise={ex}
                    exerciseIndex={exIdx}
                    totalExercises={next_day.exercises.length}
                    rows={setsByEx[ex.exercise_key] ?? []}
                    target={exercise_targets[ex.exercise_key]}
                    restPreset={restTimer.restPreset}
                    isResting={showRestDock}
                    restSeconds={restTimer.restSeconds}
                    restTotal={restTimer.restTotal}
                    onAdjustRest={restTimer.adjust}
                    onSkipRest={restTimer.skip}
                    editingSetKey={editingSetKey}
                    invalidSetKey={invalidSetKey}
                    onSetEditingSetKey={setEditingSetKey}
                    onUpdateSetRow={updateSetRow}
                    onAddSetRow={addSetRow}
                    onRemoveSetRow={removeSetRow}
                    onSkipExercise={skipWholeExercise}
                    onRestoreExercise={restoreSkippedExercise}
                    onSwapExercise={setSwapTargetEx}
                    onTroubleshoot={handleTroubleshoot}
                    onOpenGlossary={() => setGlossaryOpen(true)}
                    onNextExercise={() => scrollToExercise(exIdx + 1)}
                  />
                ))}
              </div>

              {next_day.exercises.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 sm:hidden">
                  {next_day.exercises.map((ex, idx) => (
                    <button
                      key={ex.exercise_key}
                      type="button"
                      aria-label={`切换到第 ${idx + 1} 个动作`}
                      onClick={() => scrollToExercise(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        activeExIdx === idx ? 'w-5 bg-[#CCFF00]' : 'w-1.5 bg-contrast/20'
                      }`}
                    />
                  ))}
                </div>
              )}

              <button
                onClick={requestFinishWorkout}
                disabled={submitting}
                className="volt-btn min-h-13 w-full rounded-full text-[15px] disabled:opacity-50"
              >
                {submitting
                  ? '正在保存训练...'
                  : `完成本次训练 · ${liveStats.doneSets} 组 · ${liveStats.tonnage.toLocaleString()} kg`}
              </button>
            </section>
          )}
        </>
      )}

      {restSettingsOpen && (
        <WorkoutRestSettings
          preset={restTimer.restPreset}
          onSave={(seconds) => {
            restTimer.savePreset(seconds);
            setRestSettingsOpen(false);
          }}
          onClose={() => setRestSettingsOpen(false)}
        />
      )}

      {finishConfirmOpen && (
        <FinishWorkoutModal
          validSetsCount={buildValidFlatSets().length}
          doneSets={liveStats.doneSets}
          totalSets={liveStats.totalSets}
          tonnage={liveStats.tonnage}
          submitting={submitting}
          onClose={() => setFinishConfirmOpen(false)}
          onConfirm={handleConfirmFinishWorkout}
        />
      )}

      {swapExerciseTarget && (
        <ExerciseSwapModal
          exercise={swapExerciseTarget}
          swapping={swapping}
          onSelect={handleSwapExercise}
          onClose={() => setSwapTargetEx(null)}
        />
      )}

      {troubleTarget && (
        <TroubleshootModal
          exerciseName={troubleTarget}
          loading={troubleLoading}
          data={troubleData}
          onClose={() => setTroubleTarget(null)}
        />
      )}

      {glossaryOpen && <BeginnerGlossaryModal onClose={() => setGlossaryOpen(false)} />}
    </div>
  );
}
