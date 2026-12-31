import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  HelpCircle,
  MoreHorizontal,
  Plus,
  Square,
  Timer,
} from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import { api } from '../api';
import { BottomSheet } from '../components/BottomSheet';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { showToast } from '../components/Toast';
import { WorkoutRestSettings } from '../components/WorkoutRestTimer';
import { AddExerciseSheet } from '../components/workout/AddExerciseSheet';
import { HoldToFinishButton } from '../components/workout/HoldToFinishButton';
import { WorkoutExerciseCard } from '../components/workout/WorkoutExerciseCard';
import {
  BeginnerGlossaryModal,
  ExerciseSwapModal,
  FinishWorkoutModal,
  TroubleshootModal,
} from '../components/workout/WorkoutModals';
import { WorkoutRestDayCard } from '../components/workout/WorkoutRestDayCard';
import { WorkoutSummarySheet } from '../components/workout/WorkoutSummarySheet';
import { WorkoutWarmupSection } from '../components/workout/WorkoutWarmupSection';
import { useRestTimer } from '../hooks/useRestTimer';
import { useWorkoutSession } from '../hooks/useWorkoutSession';
import { parseDayLabel } from '../local/dayLabel';
import { toLocalIsoDate } from '../local/progress';
import { getViewCache, getViewCacheVersion, setViewCache } from '../local/viewCache';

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
  const defaultCacheKey = `today:${userId}:${intent?.planId ?? ''}:${intent?.dayIndex ?? ''}`;
  const initialCached = getViewCache<Awaited<ReturnType<typeof api.getToday>>>(defaultCacheKey);
  const [loading, setLoading] = useState(!initialCached);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(
    initialCached ?? null,
  );
  const latestDataRef = useRef(data);
  latestDataRef.current = data;
  const [workoutSelection, setWorkoutSelection] = useState<{ dayIndex?: number; planId?: string }>(
    {},
  );
  const loadRequest = useRef(0);

  useEffect(() => {
    return () => {
      loadRequest.current += 1;
    };
  }, []);
  const [overrideRestDay, setOverrideRestDay] = useState(false);
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [workoutMenuOpen, setWorkoutMenuOpen] = useState(false);
  const [restSettingsOpen, setRestSettingsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Awaited<ReturnType<typeof api.logWorkout>> | null>(null);
  const currentTrainingDataRevision = useRef(trainingDataRevision);

  const [troubleTarget, setTroubleTarget] = useState<string | null>(null);
  const [troubleLoading, setTroubleLoading] = useState(false);
  const [troubleData, setTroubleData] = useState<
    Awaited<ReturnType<typeof api.troubleshootExercise>> | null
  >(null);

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [swapTargetEx, setSwapTargetEx] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [carouselHeight, setCarouselHeight] = useState<number | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const restTimer = useRestTimer(userId);
  const session = useWorkoutSession({
    userId,
    planId: data?.preview.plan_id,
    nextDay: data?.preview.next_day,
    initialPlanId: initialCached?.preview.plan_id,
    initialDay: initialCached?.preview.next_day,
    visible,
    restTimer,
  });
  const { setsByEx, checkedWarmups, allExercises, liveStats } = session;

  function scrollToSlide(idx: number, behavior: ScrollBehavior = 'smooth') {
    const el = carouselRef.current;
    setActiveSlideIdx(idx);
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior });
  }

  function handleCarouselScroll() {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeSlideIdx) setActiveSlideIdx(idx);
  }

  async function loadToday(selection = workoutSelection, retryDepth = 0) {
    const request = ++loadRequest.current;
    const cacheVersion = getViewCacheVersion();
    const key = `today:${userId}:${selection.planId ?? ''}:${selection.dayIndex ?? ''}`;
    if (!getViewCache(key)) setLoading(true);
    try {
      const res = await api.getToday(userId, selection.dayIndex, selection.planId);
      if (request !== loadRequest.current) return;
      if (cacheVersion !== getViewCacheVersion()) {
        if (retryDepth < 2) {
          await loadToday(selection, retryDepth + 1);
        }
        return;
      }
      setData(res);
      setViewCache(key, res, cacheVersion);
      const initialSlide = session.hydrateForDay(res.preview.plan_id, res.preview.next_day);
      setActiveSlideIdx(initialSlide);
      window.requestAnimationFrame(() => scrollToSlide(initialSlide, 'instant'));
    } catch (err) {
      if (request === loadRequest.current) {
        showToast(err instanceof Error ? err.message : '加载今日训练失败，请稍后重试', 'error');
      }
    } finally {
      if (request === loadRequest.current) setLoading(false);
    }
  }

  useEffect(() => {
    session.flushDraft();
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
    const cacheVersion = getViewCacheVersion();
    const key = `today:${userId}:${workoutSelection.planId ?? ''}:${workoutSelection.dayIndex ?? ''}`;
    void api
      .getToday(userId, workoutSelection.dayIndex, workoutSelection.planId)
      .then((updated) => {
        if (!active || request !== loadRequest.current) return;
        if (cacheVersion !== getViewCacheVersion()) {
          void loadToday(workoutSelection);
          return;
        }
        const prev = latestDataRef.current;
        const prevPlanId = prev?.preview.plan_id ?? null;
        const prevDayIdx = prev?.preview.next_day?.day_index ?? null;
        const prevExSig = (prev?.preview.next_day?.exercises ?? [])
          .map((e) => e.exercise_key)
          .join(',');
        const nextPlanId = updated.preview.plan_id ?? null;
        const nextDayIdx = updated.preview.next_day?.day_index ?? null;
        const nextExSig = (updated.preview.next_day?.exercises ?? [])
          .map((e) => e.exercise_key)
          .join(',');
        const workoutChanged =
          prevPlanId !== nextPlanId || prevDayIdx !== nextDayIdx || prevExSig !== nextExSig;

        if (workoutChanged) {
          session.flushDraft();
        }
        setData(updated);
        setViewCache(key, updated, cacheVersion);
        if (workoutChanged) {
          const nextSlide = session.hydrateForDay(
            updated.preview.plan_id,
            updated.preview.next_day,
          );
          setActiveSlideIdx(nextSlide);
          window.requestAnimationFrame(() => scrollToSlide(nextSlide, 'instant'));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [trainingDataRevision, workoutSelection, userId]);

  function chooseWorkout(planId: string, dayIndex: number) {
    if (
      data?.preview.plan_id === planId &&
      data.preview.next_day?.day_index === dayIndex &&
      !data.preview.is_today_rest_day
    ) {
      return;
    }
    session.flushDraft();
    const selection = { planId, dayIndex };
    setWorkoutSelection(selection);
    session.setEditingSetKey(null);
    session.setInvalidSetKey(null);
    void loadToday(selection);
  }

  useEffect(() => {
    if (!visible || loading) return;
    const container = carouselRef.current;
    if (!container) return;
    const slideEl = container.children[activeSlideIdx] as HTMLElement | undefined;
    const cardEl = (slideEl?.firstElementChild as HTMLElement | null) ?? slideEl;
    if (!cardEl) return;

    const measure = () => {
      const h = Math.ceil(cardEl.getBoundingClientRect().height);
      if (h > 40) setCarouselHeight(h + 4);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cardEl);
    return () => ro.disconnect();
  }, [
    visible,
    loading,
    activeSlideIdx,
    allExercises.length,
    data?.preview.plan_id,
    data?.preview.next_day?.day_index,
    overrideRestDay,
  ]);

  async function handleSwapExercise(exKey: string, altName: string) {
    if (!data?.preview.next_day) return;
    session.flushDraft();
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

  function handleSkipExercise(exKey: string) {
    const nextSlide = session.skipWholeExercise(exKey);
    if (nextSlide !== null) {
      window.setTimeout(() => scrollToSlide(nextSlide), 200);
    }
  }

  function handleAddExtraExercise(exercise: PlannedExercise) {
    const newSlideIndex = session.addExtraExercise(exercise);
    window.setTimeout(() => scrollToSlide(newSlideIndex), 120);
  }

  function requestFinishWorkout() {
    const check = session.getSetsForSubmission();
    if (check.ok) {
      setFinishConfirmOpen(true);
    } else if (check.errorSlideIdx !== undefined) {
      scrollToSlide(check.errorSlideIdx);
    }
  }

  async function handleConfirmFinishWorkout() {
    if (!data?.preview.next_day) return;
    const check = session.getSetsForSubmission();
    if (!check.ok) {
      setFinishConfirmOpen(false);
      if (check.errorSlideIdx !== undefined) scrollToSlide(check.errorSlideIdx);
      return;
    }

    const durationMin = session.getDurationMin();
    setSubmitting(true);
    try {
      const res = await api.logWorkout({
        user_id: userId,
        plan_id: data.preview.plan_id,
        day_index: data.preview.next_day.day_index,
        day_label: data.preview.next_day.day_label,
        duration_min: durationMin,
        sets: check.sets,
      });
      session.markSubmitted();
      setFinishConfirmOpen(false);
      restTimer.skip();
      setWorkoutSelection({});
      setFeedback(res);
      showToast('本次训练已保存，PR 与容量已更新', 'success');
      await loadToday({});
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败，请重试', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="h-24 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-72 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const cardioCard = data?.preview.today_cardio ? (
    <ChallengeCardioCard
      cardio={data.preview.today_cardio}
      badgeLabel={data.preview.today_cardio.afterStrength ? '限时活动 · 练后有氧' : '限时活动'}
      onOpen={onGoToChallenge}
    />
  ) : null;

  if (!data?.preview.has_active_plan) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="apple-card p-6 sm:p-7">
          <h2 className="text-[24px] font-bold tracking-tight text-fg">
            {cardioCard ? '添加力量训练计划' : '还没有训练计划'}
          </h2>
          <p className="mt-1.5 text-[14px] text-muted">
            {cardioCard
              ? '当前仅有限时有氧，添加计划即可逐组记录'
              : '按目标和器械生成计划，这里显示今日动作'}
          </p>
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px]"
          >
            <span>{hasProfile ? '添加训练计划' : '创建训练计划'}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
        {cardioCard}
      </div>
    );
  }

  const { fatigue, next_day, exercise_targets } = data.preview;
  const parsedDay = parseDayLabel(next_day?.day_label);
  const today = toLocalIsoDate();
  const todayLog = data.recent_logs.find((log) => log.log_date === today);
  const showRestDayView =
    data.preview.is_today_rest_day && !overrideRestDay && workoutSelection.dayIndex == null;
  const multipleRoutines = new Set(data.preview.available_days.map((day) => day.plan_id)).size > 1;
  const todayFormatted = data.preview.today_date
    ? `${Number(data.preview.today_date.slice(5, 7))}月${Number(data.preview.today_date.slice(8, 10))}日 ${data.preview.today_weekday_label}`
    : '';
  const fatigueDotClass =
    fatigue.light === 'yellow' ? 'bg-[#FF9F0A]' : 'bg-[#FF453A]';
  const fatigueShortLabel = fatigue.light === 'yellow' ? '建议减量' : '优先恢复';

  const showRestDock = !showRestDayView && restTimer.isResting;
  const swapExerciseTarget =
    swapTargetEx && next_day
      ? next_day.exercises.find((e) => e.exercise_key === swapTargetEx) ?? null
      : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {showRestDayView ? (
        <>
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
          {cardioCard}
        </>
      ) : (
        <>
          {data.preview.is_today_rest_day && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-2.5 text-[13px]">
              <span className="text-muted">休息日提前加练</span>
              <button
                type="button"
                onClick={() => {
                  session.flushDraft();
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

          {/* Naked Minimal Canvas Header — Structured Day tag + clean single-line title */}
          <div className="space-y-3 px-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {(parsedDay.dayTag || multipleRoutines) && (
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    {parsedDay.dayTag && (
                      <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-subtle">
                        {parsedDay.dayTag}
                      </span>
                    )}
                    {multipleRoutines && (
                      <span className="text-[12px] font-medium text-accent">
                        {data.preview.plan_title}
                      </span>
                    )}
                  </div>
                )}
                <h1 className="text-[22px] font-bold leading-snug tracking-tight text-fg sm:text-[24px]">
                  {parsedDay.title}
                </h1>
                {(parsedDay.muscles.length > 0 ||
                  liveStats.tonnage > 0 ||
                  fatigue.light !== 'green') && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] text-muted tabular-nums">
                    {parsedDay.muscles.map((muscle) => (
                      <span
                        key={muscle}
                        className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-subtle"
                      >
                        {muscle}
                      </span>
                    ))}
                    {liveStats.tonnage > 0 && (
                      <span className={parsedDay.muscles.length > 0 ? 'ml-0.5' : ''}>
                        {liveStats.tonnage.toLocaleString()} kg
                      </span>
                    )}
                    {fatigue.light !== 'green' && (
                      <span className="inline-flex items-center gap-1 text-subtle">
                        <span className={`size-1.5 rounded-full ${fatigueDotClass}`} />
                        <span>{fatigueShortLabel}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="训练选项"
                onClick={() => setWorkoutMenuOpen(true)}
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-subtle transition active:scale-90 hover:text-fg"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Unified Same-Row Weighted Progress Bar (6px track + sets & %) */}
            <div className="flex items-center gap-3 pt-0.5">
              <div
                role="progressbar"
                aria-valuenow={liveStats.pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="本次训练进度"
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-contrast/10"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${liveStats.pct}%` }}
                />
              </div>
              <span className="shrink-0 text-[12px] font-semibold text-muted tabular-nums">
                {liveStats.doneSets}/{liveStats.totalSets} 组 · {liveStats.pct}%
              </span>
            </div>
          </div>

          {/* Unified Workout Carousel (Slide 0 = Warmup Card when present, Slides 1..N = Exercises) */}
          {next_day && (() => {
            const hasWarmups = next_day.warmups.length > 0;
            const warmupOffset = hasWarmups ? 1 : 0;
            const warmupsAllDone =
              hasWarmups && next_day.warmups.every((_, idx) => Boolean(checkedWarmups[idx]));
            const totalSlides = warmupOffset + allExercises.length;
            const allWorkingSetsDone =
              liveStats.totalSets > 0 && liveStats.doneSets >= liveStats.totalSets;

            function completeWarmupsAndStart() {
              session.completeAllWarmups();
              scrollToSlide(1);
            }

            return (
              <section className="min-w-0 max-w-full space-y-4">
                {/* Quiet Stepper Strip: [ 热身 ] + [ 01 .. N ] + [ + ] */}
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                    {hasWarmups && (
                      <button
                        type="button"
                        onClick={() => scrollToSlide(0)}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                          activeSlideIdx === 0
                            ? 'bg-fg text-canvas'
                            : warmupsAllDone
                              ? 'bg-surface text-accent'
                              : 'bg-surface text-fg hover:text-fg'
                        }`}
                      >
                        <Flame className="size-3" aria-hidden="true" />
                        <span>热身</span>
                        {warmupsAllDone && <Check className="size-3 stroke-[2.8]" />}
                      </button>
                    )}

                    {allExercises.map((ex, idx) => {
                      const slideIdx = idx + warmupOffset;
                      const rows = setsByEx[ex.exercise_key] ?? [];
                      const doneCount = rows.filter((r) => r.done).length;
                      const allDone = doneCount === rows.length && rows.length > 0;
                      const active = activeSlideIdx === slideIdx;
                      return (
                        <button
                          key={ex.exercise_key}
                          type="button"
                          onClick={() => scrollToSlide(slideIdx)}
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                            active
                              ? 'bg-fg text-canvas'
                              : allDone
                                ? 'bg-surface text-accent'
                                : 'bg-surface text-muted hover:text-fg'
                          }`}
                        >
                          <span className="tabular-nums">0{idx + 1}</span>
                          <span className="max-w-[6.5em] truncate">{ex.name.split('（')[0]}</span>
                          {allDone && <Check className="size-3 stroke-[2.8]" />}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      aria-label="临时加练动作"
                      onClick={() => setAddExerciseOpen(true)}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-muted transition active:scale-90 hover:text-fg"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="hidden shrink-0 items-center gap-1 sm:flex">
                    <button
                      type="button"
                      disabled={activeSlideIdx <= 0}
                      onClick={() => scrollToSlide(Math.max(0, activeSlideIdx - 1))}
                      aria-label="上一项"
                      className="flex size-8 items-center justify-center rounded-full bg-surface text-subtle transition hover:text-fg disabled:opacity-30"
                    >
                      <ChevronLeft className="size-4" />
                    </button>
                    <span className="min-w-[2.4rem] text-center text-[12px] font-semibold tabular-nums text-muted">
                      {activeSlideIdx + 1}/{totalSlides}
                    </span>
                    <button
                      type="button"
                      disabled={activeSlideIdx >= totalSlides - 1}
                      onClick={() => scrollToSlide(Math.min(totalSlides - 1, activeSlideIdx + 1))}
                      aria-label="下一项"
                      className="flex size-8 items-center justify-center rounded-full bg-surface text-subtle transition hover:text-fg disabled:opacity-30"
                    >
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                </div>

                {/* Horizontal Scroll-Snap Carousel — dynamically tracks active card height */}
                <div
                  ref={carouselRef}
                  onScroll={handleCarouselScroll}
                  style={carouselHeight != null ? { height: `${carouselHeight}px` } : undefined}
                  className="no-scrollbar flex items-start snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth transition-[height] duration-200 ease-out"
                >
                  {hasWarmups && (
                    <WorkoutWarmupSection
                      warmups={next_day.warmups}
                      checkedWarmups={checkedWarmups}
                      onToggleWarmup={session.toggleWarmup}
                      onCompleteAllAndStart={completeWarmupsAndStart}
                      onSkipToWorkout={() => scrollToSlide(1)}
                    />
                  )}

                  {allExercises.map((ex, exIdx) => (
                    <WorkoutExerciseCard
                      key={ex.exercise_key}
                      exercise={ex}
                      exerciseIndex={exIdx}
                      totalExercises={allExercises.length}
                      rows={setsByEx[ex.exercise_key] ?? []}
                      target={exercise_targets[ex.exercise_key]}
                      restPreset={restTimer.restPreset}
                      isResting={showRestDock}
                      restSeconds={restTimer.restSeconds}
                      restTotal={restTimer.restTotal}
                      onAdjustRest={restTimer.adjust}
                      onSkipRest={restTimer.skip}
                      editingSetKey={session.editingSetKey}
                      invalidSetKey={session.invalidSetKey}
                      onSetEditingSetKey={session.setEditingSetKey}
                      onUpdateSetRow={session.updateSetRow}
                      onAddSetRow={session.addSetRow}
                      onRemoveSetRow={session.removeSetRow}
                      onSkipExercise={handleSkipExercise}
                      onRestoreExercise={session.restoreSkippedExercise}
                      onSwapExercise={setSwapTargetEx}
                      onTroubleshoot={handleTroubleshoot}
                      onOpenGlossary={() => setGlossaryOpen(true)}
                      onNextExercise={() => scrollToSlide(exIdx + 1 + warmupOffset)}
                    />
                  ))}
                </div>

                {totalSlides > 1 && (
                  <div className="flex items-center justify-center gap-1.5 sm:hidden">
                    {Array.from({ length: totalSlides }, (_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={
                          hasWarmups && idx === 0
                            ? '切换到练前热身'
                            : `切换到第 ${idx + 1 - warmupOffset} 个动作`
                        }
                        onClick={() => scrollToSlide(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          activeSlideIdx === idx ? 'w-5 bg-[#CCFF00]' : 'w-1.5 bg-contrast/20'
                        }`}
                      />
                    ))}
                  </div>
                )}

                {/* 3-State Finish Control: Hidden at 0 sets -> 1.2s Hold-to-Finish mid-workout -> Single Volt CTA when all sets done */}
                {allWorkingSetsDone ? (
                  <button
                    type="button"
                    onClick={requestFinishWorkout}
                    disabled={submitting}
                    className="volt-btn min-h-13 w-full rounded-full text-[15px] disabled:opacity-50"
                  >
                    {submitting
                      ? '正在保存训练...'
                      : `完成本次训练 · ${liveStats.doneSets} 组 · ${liveStats.tonnage.toLocaleString()} kg`}
                  </button>
                ) : liveStats.doneSets > 0 ? (
                  <HoldToFinishButton
                    doneSets={liveStats.doneSets}
                    totalSets={liveStats.totalSets}
                    tonnage={liveStats.tonnage}
                    disabled={submitting}
                    onHoldComplete={requestFinishWorkout}
                  />
                ) : null}
              </section>
            );
          })()}
          {cardioCard}
        </>
      )}

      {workoutMenuOpen && (
        <BottomSheet
          title="训练选项"
          onClose={() => setWorkoutMenuOpen(false)}
          desktopCentered
          swipeToClose
        >
          <div className="subtle-scroll safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-4">
            {data.preview.available_days && data.preview.available_days.length > 1 && (
              <div>
                <div className="mb-2 px-1 text-[13px] font-semibold text-muted">切换训练日</div>
                <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
                  {data.preview.available_days.map((d) => {
                    const isCurrent =
                      d.plan_id === data.preview.plan_id && d.day_index === next_day?.day_index;
                    const parsed = parseDayLabel(d.day_label);
                    return (
                      <button
                        key={`${d.plan_id}:${d.day_index}`}
                        type="button"
                        onClick={() => {
                          setWorkoutMenuOpen(false);
                          chooseWorkout(d.plan_id, d.day_index);
                        }}
                        className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[15px]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {parsed.dayTag && (
                            <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-subtle">
                              {parsed.dayTag}
                            </span>
                          )}
                          <span
                            className={`truncate ${isCurrent ? 'font-semibold text-fg' : 'text-subtle'}`}
                          >
                            {multipleRoutines ? `${d.plan_title} · ` : ''}
                            {parsed.title}
                          </span>
                        </span>
                        {isCurrent && <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              <button
                type="button"
                onClick={() => {
                  setWorkoutMenuOpen(false);
                  setRestSettingsOpen(true);
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg"
              >
                <Timer className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">组间休息时长</span>
                <span className="text-[13px] text-muted">
                  {restTimer.restPreset === null ? '按计划' : `${restTimer.restPreset} 秒`}
                </span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkoutMenuOpen(false);
                  setAddExerciseOpen(true);
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg"
              >
                <Plus className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">临时加练动作</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              {onGoToMorningLogs && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkoutMenuOpen(false);
                    onGoToMorningLogs();
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg"
                >
                  <Activity className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1">晨起状态</span>
                  <span className={`text-[13px] ${todayLog ? 'text-success' : 'text-muted'}`}>
                    {todayLog ? '已记录' : '未记录'}
                  </span>
                  <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setWorkoutMenuOpen(false);
                  onGoToPlans({ subTab: 'nutrition', macroMode: 'training_day' });
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg"
              >
                <Flame className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">今日热量参考</span>
                <span className="text-[13px] text-muted tabular-nums">
                  {data.nutrition_plan?.payload.training_day.calories_kcal ?? '--'} kcal
                </span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkoutMenuOpen(false);
                  setGlossaryOpen(true);
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg"
              >
                <HelpCircle className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">新手术语速查</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              {liveStats.doneSets > 0 && liveStats.doneSets < liveStats.totalSets && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkoutMenuOpen(false);
                    requestFinishWorkout();
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-danger"
                >
                  <Square className="size-4" aria-hidden="true" />
                  <span className="flex-1">提前结束本次训练</span>
                  <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </BottomSheet>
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
          validSetsCount={liveStats.doneSets}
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

      {addExerciseOpen && (
        <AddExerciseSheet
          onAdd={handleAddExtraExercise}
          onClose={() => setAddExerciseOpen(false)}
        />
      )}

      {feedback && (
        <WorkoutSummarySheet result={feedback} onClose={() => setFeedback(null)} />
      )}
    </div>
  );
}
