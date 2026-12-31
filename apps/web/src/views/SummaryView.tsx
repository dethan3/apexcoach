import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  Dumbbell,
} from 'lucide-react';
import { api } from '../api';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { FatLossChallengeBanner } from '../components/FatLossChallengeBanner';
import { showToast } from '../components/Toast';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { readWorkoutDraftDoneSets } from '../hooks/useWorkoutDraft';
import { parseDayLabel, rhythmDayChar } from '../local/dayLabel';
import {
  CARDIO_ACTIVITIES,
  CHALLENGE_DAYS,
  challengeDay,
  getFatLossChallenge,
  isSummaryChallengeHidden,
  setSummaryChallengeHidden,
  type FatLossChallenge,
} from '../local/fatLossChallenge';

interface SummaryCacheEntry {
  todayData: Awaited<ReturnType<typeof api.getToday>>;
  totalSessions: number;
  challenge: FatLossChallenge | null;
}

interface Props {
  userId: string;
  hasProfile: boolean;
  trainingDataRevision: number;
  onStartWorkout: (opts?: { overrideRest?: boolean; dayIndex?: number; planId?: string }) => void;
  onGoToPlans: (opts?: {
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
  }) => void;
  onGoToReviews: () => void;
  onGoToMorningLogs?: () => void;
  onGoToProfile: () => void;
  onOpenChallenge: () => void;
}

export function SummaryView({
  userId,
  hasProfile,
  trainingDataRevision,
  onStartWorkout,
  onGoToPlans,
  onGoToReviews,
  onGoToMorningLogs,
  onGoToProfile,
  onOpenChallenge,
}: Props) {
  const { data: summaryData, loading } = useCachedQuery<SummaryCacheEntry>({
    cacheKey: `summary:${userId}`,
    query: async () => {
      const [todayData, totalSessions, challenge] = await Promise.all([
        api.getToday(userId),
        api.countWorkoutSessions(userId),
        getFatLossChallenge(userId),
      ]);
      return { todayData, totalSessions, challenge };
    },
    deps: [userId, trainingDataRevision],
    onError: (err) => showToast(err instanceof Error ? err.message : '加载摘要失败', 'error'),
  });
  const todayData = summaryData?.todayData ?? null;
  const totalSessions = summaryData?.totalSessions ?? 0;
  const challenge = summaryData?.challenge ?? null;
  const [challengeHidden, setChallengeHidden] = useState(() => isSummaryChallengeHidden());
  const [fatigueOpen, setFatigueOpen] = useState(false);
  const [selectedSlotDate, setSelectedSlotDate] = useState<string | null>(null);

  function dismissChallenge() {
    setSummaryChallengeHidden(true);
    setChallengeHidden(true);
    showToast('已在摘要页隐藏，可在「规划」中随时查看', 'info');
  }

  const todayLog = todayData?.recent_logs.find(
    (log) => log.log_date === todayData.preview.today_date,
  );

  const weightSummary = useMemo(() => {
    const logs = (todayData?.recent_logs ?? []).filter((l) => l.weight_kg != null);
    const latest = logs[0]?.weight_kg ?? null;
    const prev = logs[1]?.weight_kg ?? null;
    const delta = latest != null && prev != null ? Math.round((latest - prev) * 10) / 10 : null;
    return { latest, delta };
  }, [todayData]);

  const weeklyStats = useMemo(() => {
    const cal = todayData?.preview.weekly_calendar ?? [];
    const scheduled = cal.reduce((sum, day) => sum + day.workouts.length, 0);
    const completed = cal.reduce(
      (sum, day) => sum + day.workouts.filter((workout) => workout.completed).length,
      0,
    );
    return { cal, scheduled, completed };
  }, [todayData]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="h-48 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-16 animate-pulse rounded-[20px] bg-surface" />
        <div className="grid grid-cols-2 gap-3.5">
          <div className="h-28 animate-pulse rounded-[20px] bg-surface" />
          <div className="h-28 animate-pulse rounded-[20px] bg-surface" />
        </div>
      </div>
    );
  }

  const challengeDayNum =
    challenge && !challenge.withdrawnOn ? challengeDay(challenge.startDate) : 0;
  const challengeBadgeLabel =
    challengeDayNum > 0 && challengeDayNum <= CHALLENGE_DAYS
      ? `限时活动 · 第 ${challengeDayNum}/${CHALLENGE_DAYS} 天`
      : '限时活动';

  const cardioCard =
    !challengeHidden && todayData?.preview.today_cardio ? (
      <ChallengeCardioCard
        cardio={todayData.preview.today_cardio}
        badgeLabel={challengeBadgeLabel}
        onOpen={onOpenChallenge}
        onDismiss={dismissChallenge}
      />
    ) : null;

  if (!todayData?.preview.has_active_plan) {
    const todayLabel = new Intl.DateTimeFormat('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date());

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="apple-card p-6 sm:p-7">
          <div className="text-[13px] text-muted">{todayLabel}</div>
          <Calendar className="mt-5 size-6 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-[24px] font-bold tracking-tight text-fg">还没有训练计划</h2>
          <p className="mt-1.5 text-[14px] text-muted">
            {cardioCard ? '当前仅有临时有氧，等你添加一份力量计划' : '按目标和器械，生成你的每周训练计划'}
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

        {onGoToMorningLogs && (
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className="apple-card flex min-h-14 w-full items-center justify-between px-5 text-left text-[15px] font-semibold text-fg transition active:bg-raised"
          >
            <span>晨起记录</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
        )}

        {!challengeHidden && !cardioCard && (
          <FatLossChallengeBanner
            enrollment={challenge}
            onOpen={onOpenChallenge}
            onDismiss={dismissChallenge}
          />
        )}
      </div>
    );
  }

  const {
    fatigue,
    next_day,
    today_workouts,
    is_today_rest_day,
    today_completed,
    today_date,
    today_weekday_label,
  } = todayData.preview;

  const todayFormatted = today_date
    ? `${Number(today_date.slice(5, 7))}月${Number(today_date.slice(8, 10))}日 ${today_weekday_label}`
    : '';

  const fatigueDotClass =
    fatigue.light === 'green'
      ? 'bg-emerald-400'
      : fatigue.light === 'yellow'
        ? 'bg-[#FF9F0A]'
        : 'bg-[#FF453A]';

  const fatigueShortLabel =
    fatigue.light === 'green'
      ? '状态良好'
      : fatigue.light === 'yellow'
        ? '建议减量'
        : '优先恢复';

  const parsedNextDay = parseDayLabel(next_day?.day_label);
  const totalExSets = next_day?.exercises.reduce((sum, ex) => sum + ex.sets, 0) ?? 0;
  const draftDoneSets =
    !today_completed && today_workouts.length <= 1
      ? readWorkoutDraftDoneSets(userId, todayData.preview.plan_id, next_day?.day_index)
      : 0;

  const activeMacro = is_today_rest_day
    ? todayData.nutrition_plan?.payload.rest_day
    : todayData.nutrition_plan?.payload.training_day;

  const macroKcal = activeMacro
    ? {
        protein: activeMacro.protein_g * 4,
        carbs: activeMacro.carbs_g * 4,
        fat: activeMacro.fat_g * 9,
      }
    : null;
  const macroTotalKcal = macroKcal
    ? Math.max(1, macroKcal.protein + macroKcal.carbs + macroKcal.fat)
    : 1;

  const displayWeight = todayLog?.weight_kg ?? weightSummary.latest;
  const weightSubtext =
    todayLog?.weight_kg != null
      ? weightSummary.delta != null && weightSummary.delta !== 0
        ? `今日已记 · ${weightSummary.delta > 0 ? '+' : ''}${weightSummary.delta.toFixed(1)}`
        : '今日已记'
      : displayWeight != null
        ? '今日未记'
        : '点击记录';

  const selectedSlot = selectedSlotDate
    ? weeklyStats.cal.find((slot) => slot.date === selectedSlotDate) ?? null
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* 1. Hero Card — Always first, structured Day tag + clean title + muscle tags */}
      <section className="apple-card p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
          <div className="flex items-center gap-2">
            <span>{todayFormatted}</span>
            {!is_today_rest_day && today_workouts.length <= 1 && parsedNextDay.dayTag && (
              <span className="rounded-md bg-raised px-1.5 py-0.5 text-[11px] font-semibold text-subtle">
                {parsedNextDay.dayTag}
              </span>
            )}
          </div>

          {today_completed ? (
            <span className="inline-flex items-center gap-1 font-semibold text-success">
              <Check className="size-3.5 stroke-[2.5]" />
              <span>已完成</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setFatigueOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full py-0.5 text-[12px] font-medium text-subtle transition hover:text-fg"
              aria-expanded={fatigueOpen}
            >
              <span className={`size-2 rounded-full ${fatigueDotClass}`} aria-hidden="true" />
              <span>{fatigueShortLabel}</span>
            </button>
          )}
        </div>

        {fatigueOpen && !today_completed && (
          <p className="mt-2.5 text-[12px] leading-relaxed text-muted">
            {fatigue.headline}
            {fatigue.reasons[0] ? `：${fatigue.reasons[0]}` : ''}
          </p>
        )}

        {is_today_rest_day && !today_completed ? (
          <div className="mt-5">
            <h2 className="text-[24px] font-bold tracking-tight text-fg sm:text-[26px]">
              {cardioCard ? '力量休息日' : '今日休息'}
            </h2>
            <p className="mt-1.5 text-[14px] text-muted">恢复体力，状态好可随时加练</p>
            <button
              type="button"
              onClick={() => onStartWorkout({ overrideRest: true })}
              className="volt-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px]"
            >
              <Dumbbell className="size-4" aria-hidden="true" />
              <span>提前开练</span>
            </button>
          </div>
        ) : today_workouts.length > 1 ? (
          <div className="mt-5">
            <h2 className="text-[24px] font-bold tracking-tight text-fg">
              今日 {today_workouts.length} 套训练
            </h2>
            <div className="mt-4 divide-y divide-contrast/[0.06]">
              {today_workouts.map((workout) => {
                const parsed = parseDayLabel(workout.day_label);
                return (
                  <button
                    key={workout.plan_id}
                    type="button"
                    onClick={() =>
                      onStartWorkout({ planId: workout.plan_id, dayIndex: workout.day_index })
                    }
                    className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left transition active:opacity-70"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[16px] font-semibold text-fg">
                        {workout.plan_title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-muted">
                        {parsed.dayTag && (
                          <span className="rounded bg-raised px-1.5 py-0.5 text-[11px] font-medium text-subtle">
                            {parsed.dayTag}
                          </span>
                        )}
                        <span className="truncate">{parsed.title}</span>
                      </div>
                    </div>
                    {workout.completed && (
                      <span className="ml-auto shrink-0 text-[13px] font-medium text-success">
                        已练
                      </span>
                    )}
                    <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <h2 className="text-[24px] font-bold leading-snug tracking-tight text-fg sm:text-[26px]">
              {parsedNextDay.title}
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {parsedNextDay.muscles.map((muscle) => (
                <span
                  key={muscle}
                  className="rounded-md bg-raised px-2 py-0.5 text-[12px] font-medium text-subtle"
                >
                  {muscle}
                </span>
              ))}
              {next_day && (
                <span
                  className={`text-[13px] text-muted tabular-nums ${
                    parsedNextDay.muscles.length > 0 ? 'ml-1' : ''
                  }`}
                >
                  {next_day.exercises.length} 个动作 · {totalExSets} 组
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onStartWorkout()}
              className="volt-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px]"
            >
              <span>
                {today_completed
                  ? '继续训练'
                  : draftDoneSets > 0
                    ? `继续训练 · 已完 ${draftDoneSets}/${totalExSets} 组`
                    : '开始训练'}
              </span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* Temporary challenge cardio (clearly labeled + dismissible on Summary) */}
      {cardioCard}

      {/* 2. Weekly Rhythm — Single-character training focus, never overwrites rest days */}
      {weeklyStats.cal.length > 0 && (
        <section className="px-1">
          <div className="mb-3.5 flex items-baseline justify-between">
            <h3 className="text-[13px] font-medium text-muted">本周节奏</h3>
            <span className="text-[13px] text-muted tabular-nums">
              {weeklyStats.completed}/{weeklyStats.scheduled}
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {weeklyStats.cal.map((slot) => {
              const hasStrength = slot.workouts.length > 0;
              const strengthDone =
                hasStrength && slot.workouts.every((workout) => workout.completed);
              const char = hasStrength
                ? rhythmDayChar(slot.day_label, slot.workouts.length)
                : '休';
              const isSelected = selectedSlotDate === slot.date;
              const showCardioDot = !challengeHidden && Boolean(slot.cardio);

              return (
                <button
                  key={slot.date}
                  type="button"
                  onClick={() => setSelectedSlotDate(isSelected ? null : slot.date)}
                  className="flex flex-col items-center gap-1.5 rounded-xl py-1 transition active:scale-95"
                  aria-pressed={isSelected}
                >
                  <span
                    className={`text-[12px] ${
                      slot.is_today ? 'font-semibold text-fg' : 'text-muted'
                    }`}
                  >
                    {slot.weekday_label.replace('周', '')}
                  </span>
                  <div
                    className={`flex size-9 items-center justify-center rounded-full text-[13px] font-semibold transition ${
                      strengthDone
                        ? 'bg-[#CCFF00] text-black'
                        : slot.is_today
                          ? 'bg-surface text-accent ring-1.5 ring-accent'
                          : isSelected
                            ? 'bg-fg text-canvas'
                            : hasStrength
                              ? 'bg-surface text-fg/85'
                              : 'text-faint'
                    }`}
                  >
                    {strengthDone ? <Check className="size-4 stroke-[2.6]" /> : char}
                  </div>
                  <span className="flex h-1.5 items-center justify-center">
                    {showCardioDot && (
                      <span
                        className={`size-1 rounded-full ${
                          slot.cardio?.loggedMinutes != null ? 'bg-[#30D158]' : 'bg-accent/70'
                        }`}
                        title="限时有氧安排"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedSlot && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3 text-[13px]">
              <div className="min-w-0">
                <span className="font-semibold text-fg">{selectedSlot.weekday_label}</span>
                <span className="mx-1.5 text-faint">·</span>
                {selectedSlot.workouts.length > 0 ? (
                  <span className="text-subtle">
                    {selectedSlot.workouts
                      .map((w) => {
                        const p = parseDayLabel(w.day_label);
                        return p.dayTag ? `${p.dayTag} ${p.title}` : p.title;
                      })
                      .join(' / ')}
                  </span>
                ) : (
                  <span className="text-muted">
                    力量休息
                    {!challengeHidden && selectedSlot.cardio
                      ? ` · 限时有氧 ${CARDIO_ACTIVITIES[selectedSlot.cardio.activity]} ${selectedSlot.cardio.minutes} 分钟`
                      : ''}
                  </span>
                )}
              </div>
              {selectedSlot.workouts[0] && (
                <button
                  type="button"
                  onClick={() =>
                    onStartWorkout({
                      planId: selectedSlot.workouts[0]!.plan_id,
                      dayIndex: selectedSlot.workouts[0]!.day_index,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-accent"
                >
                  <span>去练</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. Pure 2-Column Bento — Big Hero Number + 1-line Quiet Context */}
      <div className="grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={onGoToMorningLogs}
          className="apple-card flex flex-col justify-between p-5 text-left transition active:bg-raised"
        >
          <div className="flex items-center justify-between text-[13px] text-muted">
            <span>体重</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </div>
          <div className="mt-4 tabular-nums">
            <span className="text-[30px] font-bold leading-none tracking-tight text-fg">
              {displayWeight != null ? displayWeight.toFixed(1) : '--'}
            </span>
            <span className="ml-1 text-[13px] font-medium text-muted">kg</span>
          </div>
          <div className="mt-2.5 text-[12px] text-muted tabular-nums">{weightSubtext}</div>
        </button>

        <button
          type="button"
          onClick={() =>
            onGoToPlans({
              subTab: 'nutrition',
              macroMode: is_today_rest_day ? 'rest_day' : 'training_day',
            })
          }
          className="apple-card flex flex-col justify-between p-5 text-left transition active:bg-raised"
        >
          <div className="flex items-center justify-between text-[13px] text-muted">
            <span>{is_today_rest_day ? '休息日热量' : '今日热量'}</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </div>
          <div className="mt-4 tabular-nums">
            <span className="text-[30px] font-bold leading-none tracking-tight text-fg">
              {activeMacro ? activeMacro.calories_kcal.toLocaleString() : '--'}
            </span>
            <span className="ml-1 text-[13px] font-medium text-muted">kcal</span>
          </div>
          {activeMacro && macroKcal ? (
            <div className="mt-2.5 space-y-1.5">
              <div
                className="flex h-[3px] w-full overflow-hidden rounded-full bg-raised"
                aria-hidden="true"
              >
                <div
                  className="bg-[#CCFF00]"
                  style={{ width: `${(macroKcal.protein / macroTotalKcal) * 100}%` }}
                />
                <div
                  className="bg-sky-400"
                  style={{ width: `${(macroKcal.carbs / macroTotalKcal) * 100}%` }}
                />
                <div
                  className="bg-amber-400"
                  style={{ width: `${(macroKcal.fat / macroTotalKcal) * 100}%` }}
                />
              </div>
              <div className="text-[12px] text-muted tabular-nums">
                蛋白 {activeMacro.protein_g}g
              </div>
            </div>
          ) : (
            <div className="mt-2.5 text-[12px] text-muted">查看饮食</div>
          )}
        </button>
      </div>

      {/* 4. Quiet Single-Row History Entry */}
      <button
        type="button"
        onClick={onGoToReviews}
        className="apple-card flex min-h-14 w-full items-center justify-between px-5 text-left transition active:bg-raised"
      >
        <span className="text-[15px] font-semibold text-fg">历史与复盘</span>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-muted tabular-nums">
          <span>累计 {totalSessions} 次</span>
          <ChevronRight className="size-4 text-faint" aria-hidden="true" />
        </span>
      </button>

      {/* 5. Quiet Temporary Challenge Entry (only if not hidden and no active cardio card today) */}
      {!challengeHidden && !cardioCard && (
        <FatLossChallengeBanner
          enrollment={challenge}
          onOpen={onOpenChallenge}
          onDismiss={dismissChallenge}
        />
      )}
    </div>
  );
}
