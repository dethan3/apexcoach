import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  Moon,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../api';
import { ChallengePromoPage } from '../components/challenge/ChallengePromoPage';
import {
  ChallengeExitSheet,
  ChallengeScheduleSheet,
  ChallengeStrengthSheet,
  DURATION_PRESETS,
  cleanPlanName,
  openChallengeVideo,
} from '../components/challenge/ChallengeSheets';
import { showToast } from '../components/Toast';
import {
  CARDIO_ACTIVITIES,
  CHALLENGE_DAYS,
  CHALLENGE_ROUNDS,
  CHALLENGE_TITLE,
  DEFAULT_CARDIO_SCHEDULE,
  challengeDay,
  fatLossChallengeKey,
  getChallengeProgress,
  getFatLossChallenge,
  joinFatLossChallenge,
  recordChallengeCardio,
  setSummaryChallengeHidden,
  type CardioSchedule,
  type FatLossChallenge,
  type ScheduledCardio,
} from '../local/fatLossChallenge';
import { exitFatLossChallenge } from '../local/idb';
import { toLocalIsoDate } from '../local/progress';

interface Props {
  userId: string;
  hasProfile: boolean;
  startSignup: boolean;
  onProfileReady: () => void;
  onProgressChanged: () => void;
  onMorning: () => void;
  onGoToToday?: () => void;
}

export function FatLossChallengeView({
  userId,
  hasProfile,
  startSignup,
  onProfileReady,
  onProgressChanged,
  onMorning,
  onGoToToday,
}: Props) {
  const [enrollment, setEnrollment] = useState<FatLossChallenge | null>(null);
  const [progress, setProgress] = useState<Awaited<ReturnType<typeof getChallengeProgress>> | null>(
    null,
  );
  const [todayCardio, setTodayCardio] = useState<ScheduledCardio | null>(null);
  const [plans, setPlans] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(startSignup && !hasProfile);
  const [strengthSheetOpen, setStrengthSheetOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [schedule, setSchedule] = useState<CardioSchedule>(DEFAULT_CARDIO_SCHEDULE);
  const [name, setName] = useState('');
  const [selectedMinutes, setSelectedMinutes] = useState<number | 'custom'>(30);
  const [customMinutes, setCustomMinutes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getFatLossChallenge(userId)
      .then((joined) => {
        if (!active) return;
        setEnrollment(joined);
        if (joined?.cardioSchedule) {
          setSchedule(joined.cardioSchedule);
          const preset = DURATION_PRESETS.find((m) => m === joined.cardioSchedule!.minutes);
          setSelectedMinutes(preset ?? 'custom');
          if (!preset) setCustomMinutes(String(joined.cardioSchedule.minutes));
        }
      })
      .catch(() => {
        if (active) showToast('无法读取挑战状态，请稍后重试', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!enrollment) return;
    let active = true;
    void Promise.all([getChallengeProgress(enrollment), api.getToday(userId)])
      .then(([result, today]) => {
        if (!active) return;
        setProgress(result);
        setTodayCardio(today.preview.today_cardio);
        const targetMin =
          result.cardioToday ??
          today.preview.today_cardio?.minutes ??
          enrollment.cardioSchedule?.minutes ??
          30;
        if (DURATION_PRESETS.includes(targetMin as (typeof DURATION_PRESETS)[number])) {
          setSelectedMinutes(targetMin);
          setCustomMinutes('');
        } else {
          setSelectedMinutes('custom');
          setCustomMinutes(String(targetMin));
        }
      })
      .catch(() => {
        if (active) showToast('无法读取今日挑战进度', 'error');
      });
    return () => {
      active = false;
    };
  }, [enrollment, userId]);

  useEffect(() => {
    if (!hasProfile) return;
    let active = true;
    void api
      .getPlans(userId)
      .then((result) => {
        if (active) setPlans(result);
      })
      .catch(() => {
        if (active) showToast('无法读取训练计划', 'error');
      });
    return () => {
      active = false;
    };
  }, [hasProfile, userId]);

  const savedStrength =
    plans?.training_history.filter((plan) => plan.status === 'archived' && !plan.challenge) ?? [];
  const activePlans = plans?.training_plans ?? [];
  const enrolled = Boolean(enrollment && !enrollment.withdrawnOn);
  const ended = Boolean(enrollment && challengeDay(enrollment.startDate) > CHALLENGE_DAYS);

  const totals = useMemo(() => {
    if (!progress) return { days: 0, minutes: 0 };
    return progress.rounds.reduce(
      (acc, r) => ({ days: acc.days + r.days, minutes: acc.minutes + r.cardio }),
      { days: 0, minutes: 0 },
    );
  }, [progress]);

  async function addStrength(choice: { planId: string } | { home: boolean }) {
    if (busy) return;
    setBusy(true);
    try {
      if ('planId' in choice) {
        await api.setTrainingPlanScheduled(userId, choice.planId, true);
      } else {
        await api.generatePlans(userId, {
          days_per_week: 3,
          training_weekdays: [1, 3, 5],
          split_preference: 'ppl',
          is_home_workout: choice.home,
          strength_only: true,
        });
      }
      onProgressChanged();
      const [updatedPlans, today] = await Promise.all([api.getPlans(userId), api.getToday(userId)]);
      setPlans(updatedPlans);
      setTodayCardio(today.preview.today_cardio);
      setStrengthSheetOpen(false);
      showToast('力量训练计划已启用', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法添加训练计划，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !schedule.weekdays.length || (!hasProfile && !name.trim())) return;
    setBusy(true);
    try {
      const result = await joinFatLossChallenge(
        userId,
        schedule,
        hasProfile ? undefined : { displayName: name },
        enrolled,
      );
      setSummaryChallengeHidden(false);
      setEnrollment(result.enrollment);
      setScheduleSheetOpen(false);
      if (result.profileCreated) onProfileReady();
      onProgressChanged();
      showToast(enrolled ? '有氧排期已更新' : `${CHALLENGE_DAYS} 天减脂大作战已开启`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmExit() {
    setBusy(true);
    try {
      setEnrollment(await exitFatLossChallenge(fatLossChallengeKey(userId), toLocalIsoDate()));
      setExitOpen(false);
      setScheduleSheetOpen(false);
      onProgressChanged();
      showToast('已退出本次挑战', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '退出失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  const effectiveMinutes =
    selectedMinutes === 'custom' ? Number(customMinutes) : selectedMinutes;

  async function submitCardio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment || !enrolled || busy) return;
    if (!Number.isInteger(effectiveMinutes) || effectiveMinutes < 1 || effectiveMinutes > 240) {
      showToast('请输入 1–240 分钟之间的有效时长', 'error');
      return;
    }
    setBusy(true);
    try {
      setEnrollment(await recordChallengeCardio(enrollment, effectiveMinutes));
      onProgressChanged();
      showToast(`已打卡 ${effectiveMinutes} 分钟有氧`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '有氧记录保存失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="-mx-4 -mt-4 h-72 animate-pulse bg-surface sm:mx-0 sm:mt-0 sm:rounded-[28px]" />
        <div className="h-32 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-44 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const scheduleSheet = scheduleSheetOpen && (
    <ChallengeScheduleSheet
      enrolled={enrolled}
      hasProfile={hasProfile}
      busy={busy}
      name={name}
      schedule={schedule}
      onNameChange={setName}
      onScheduleChange={setSchedule}
      onSubmit={submitEnrollment}
      onClose={() => {
        if (busy) return;
        setSchedule(enrollment?.cardioSchedule ?? DEFAULT_CARDIO_SCHEDULE);
        setScheduleSheetOpen(false);
      }}
    />
  );

  if (!enrolled && !ended) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 pb-8">
        <ChallengePromoPage
          hasProfile={hasProfile}
          withdrawnOn={enrollment?.withdrawnOn}
          pastDays={totals.days}
          pastMinutes={totals.minutes}
          onStart={() => setScheduleSheetOpen(true)}
        />
        {scheduleSheet}
      </div>
    );
  }

  const currentDay = Math.min(CHALLENGE_DAYS, Math.max(1, progress?.day ?? 1));
  const remainingDays = Math.max(0, CHALLENGE_DAYS - currentDay);
  const progressPct = Math.round((currentDay / CHALLENGE_DAYS) * 100);
  const activeRoundIndex = Math.min(CHALLENGE_ROUNDS - 1, Math.floor((currentDay - 1) / 10));
  const activeActivityLabel = enrollment?.cardioSchedule
    ? CARDIO_ACTIVITIES[enrollment.cardioSchedule.activity]
    : '爬楼';

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-8">
      {/* 1. Compact Full-Bleed Dark Progress Hero */}
      <section className="relative isolate -mx-4 -mt-4 overflow-hidden bg-[#10110f] px-5 pb-6 pt-6 text-white sm:mx-0 sm:mt-0 sm:rounded-[28px] sm:px-7 sm:py-7">
        <img
          src="/challenge-fat-loss.webp"
          alt=""
          className="absolute inset-0 -z-20 size-full object-cover object-[right_35%] opacity-25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-br from-[#0a0b0a]/95 via-[#0a0b0a]/85 to-[#0a0b0a]/60"
        />

        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#CCFF00]">
            <Flame className="size-3.5" aria-hidden="true" />
            <span>{ended ? `${CHALLENGE_DAYS} 天挑战已完成` : CHALLENGE_TITLE}</span>
          </span>
          {enrollment && progress && (
            <span className="text-[12px] text-white/55 tabular-nums">
              {enrollment.startDate.slice(5)} — {progress.lastDate.slice(5)}
            </span>
          )}
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-3">
          <div className="tabular-nums">
            <span className="text-[13px] font-medium text-white/65">第 </span>
            <span className="text-[40px] font-bold leading-none tracking-tight text-white">
              {currentDay}
            </span>
            <span className="ml-1 text-[15px] font-medium text-white/55">
              / {CHALLENGE_DAYS} 天
            </span>
          </div>
          <span className="text-[13px] font-semibold text-[#CCFF00] tabular-nums">
            {progressPct}%
          </span>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-[#CCFF00] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-4 text-center tabular-nums">
          <div>
            <div className="text-[18px] font-bold text-white">{totals.days}</div>
            <div className="mt-0.5 text-[11px] text-white/55">已打卡天数</div>
          </div>
          <div>
            <div className="text-[18px] font-bold text-white">{totals.minutes}</div>
            <div className="mt-0.5 text-[11px] text-white/55">累计分钟</div>
          </div>
          <div>
            <div className="text-[18px] font-bold text-white">{remainingDays}</div>
            <div className="mt-0.5 text-[11px] text-white/55">剩余天数</div>
          </div>
        </div>
      </section>

      {/* 2. Today's Cardio One-Tap Check-in Card */}
      {enrolled && !ended && (
        <section className="apple-card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                  progress?.cardioToday != null
                    ? 'bg-[#30D158]/15 text-success'
                    : 'bg-raised text-accent'
                }`}
              >
                {progress?.cardioToday != null ? (
                  <Check className="size-4 stroke-[2.6]" />
                ) : (
                  <Footprints className="size-4" aria-hidden="true" />
                )}
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-fg">
                  {todayCardio
                    ? `今日有氧 · ${CARDIO_ACTIVITIES[todayCardio.activity]}`
                    : '今日有氧休息 · 可自由补卡'}
                </h3>
                <p className="mt-0.5 text-[12px] text-muted tabular-nums">
                  {progress?.cardioToday != null
                    ? `今日已打卡 ${progress.cardioToday} 分钟`
                    : todayCardio
                      ? `目标 ${todayCardio.minutes} 分钟${todayCardio.afterStrength ? ' · 建议力量后完成' : ''}`
                      : `当前排期：${activeActivityLabel} · 每周 ${enrollment?.cardioSchedule?.weekdays.length ?? 6} 次`}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={submitCardio} className="mt-5 space-y-3.5">
            <div className="grid grid-cols-4 gap-2">
              {DURATION_PRESETS.map((minutes) => {
                const active = selectedMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedMinutes(minutes)}
                    className={`min-h-10 rounded-xl text-[13px] font-semibold tabular-nums transition active:scale-95 ${
                      active ? 'bg-fg text-canvas' : 'bg-raised text-subtle hover:text-fg'
                    }`}
                  >
                    {minutes} 分
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={selectedMinutes === 'custom'}
                onClick={() => setSelectedMinutes('custom')}
                className={`min-h-10 rounded-xl text-[13px] font-semibold transition active:scale-95 ${
                  selectedMinutes === 'custom'
                    ? 'bg-fg text-canvas'
                    : 'bg-raised text-subtle hover:text-fg'
                }`}
              >
                自定义
              </button>
            </div>

            {selectedMinutes === 'custom' && (
              <div className="flex items-center gap-2 rounded-xl bg-raised px-4 py-2.5">
                <input
                  type="number"
                  min={1}
                  max={240}
                  step={1}
                  inputMode="numeric"
                  required
                  value={customMinutes}
                  onChange={(event) => setCustomMinutes(event.target.value)}
                  placeholder="输入实际分钟数"
                  className="w-full min-w-0 bg-transparent text-[15px] font-semibold text-fg tabular-nums outline-none"
                />
                <span className="shrink-0 text-[13px] text-muted">分钟</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !effectiveMinutes || effectiveMinutes < 1}
              className="volt-btn flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px] disabled:opacity-50"
            >
              <span>
                {busy
                  ? '保存中…'
                  : progress?.cardioToday != null
                    ? `更新为 ${effectiveMinutes || '--'} 分钟`
                    : `完成今日有氧 · ${effectiveMinutes || '--'} 分钟`}
              </span>
            </button>
          </form>
        </section>
      )}

      {/* 3. Synergy Strip: Morning State + Strength Plan Synergy */}
      {enrolled && !ended && (
        <section className="apple-card divide-y divide-contrast/[0.06] px-4">
          <button
            type="button"
            onClick={onMorning}
            className="flex min-h-14 w-full items-center gap-3 text-left transition active:opacity-70"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
              <Moon className="size-4" aria-hidden="true" />
            </span>
            <span className="flex-1 text-[15px] font-semibold text-fg">晨起体重与状态</span>
            <span
              className={`text-[13px] font-medium ${
                progress?.morningRecordedToday ? 'text-success' : 'text-muted'
              }`}
            >
              {progress?.morningRecordedToday ? '已记录' : '待记录'}
            </span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>

          {activePlans.length > 0 ? (
            <button
              type="button"
              onClick={onGoToToday}
              className="flex min-h-14 w-full items-center gap-3 text-left transition active:opacity-70"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised text-muted">
                <Dumbbell className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-fg">协同力量训练</span>
                <span className="block truncate text-[12px] text-muted">
                  {cleanPlanName(activePlans[0]!.title)}
                  {activePlans.length > 1 ? ` 等 ${activePlans.length} 套` : ''} · 先力量后有氧
                </span>
              </span>
              <span className="shrink-0 text-[13px] font-medium text-accent">去训练</span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStrengthSheetOpen(true)}
              className="flex min-h-14 w-full items-center gap-3 text-left transition active:opacity-70"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
                <Dumbbell className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-fg">搭配力量训练</span>
                <span className="block truncate text-[12px] text-muted">
                  当前仅有氧，配一套力量计划更能保肌
                </span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold text-accent">添加</span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {/* 4. 3-Stage 10-Day Review Timeline */}
      {progress && (
        <div>
          <div className="mb-2.5 flex items-baseline justify-between px-1">
            <h3 className="text-[13px] font-medium text-muted">
              {CHALLENGE_ROUNDS} 轮 10 天阶段复盘
            </h3>
            <span className="text-[12px] text-muted tabular-nums">
              当前第 {activeRoundIndex + 1}/{CHALLENGE_ROUNDS} 阶段
            </span>
          </div>
          <section className="apple-card divide-y divide-contrast/[0.06] px-4">
            {progress.rounds.map((round, index) => {
              const isCurrent = !ended && index === activeRoundIndex;
              const isFuture = !ended && index > activeRoundIndex;
              return (
                <div
                  key={round.from}
                  className={`flex items-center justify-between gap-3 py-3.5 ${
                    isFuture ? 'opacity-45' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-semibold text-fg tabular-nums">
                        第 {index * 10 + 1}–{(index + 1) * 10} 天
                      </span>
                      {isCurrent && (
                        <span className="rounded-md bg-raised px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                          进行中
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12px] text-muted tabular-nums">
                      {isFuture
                        ? `${round.from.slice(5)} 开启`
                        : round.days > 0
                          ? `有氧 ${round.days} 天 · 累计 ${round.cardio} 分钟`
                          : '本阶段暂无有氧打卡'}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[13px] font-semibold tabular-nums">
                    {isFuture ? (
                      <span className="text-[12px] font-normal text-faint">待开启</span>
                    ) : round.weightChange !== null ? (
                      <span className={round.weightChange <= 0 ? 'text-success' : 'text-fg'}>
                        {round.weightChange > 0 ? '+' : ''}
                        {round.weightChange.toFixed(1)} kg
                      </span>
                    ) : (
                      <span className="text-[12px] font-normal text-muted">--</span>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* 5. Grouped Activity Management & Exit */}
      <div>
        <div className="mb-2.5 px-1 text-[13px] font-medium text-muted">活动管理</div>
        <section className="apple-card divide-y divide-contrast/[0.06] px-4">
          {enrolled && !ended && (
            <button
              type="button"
              onClick={() => setScheduleSheetOpen(true)}
              className="flex min-h-13 w-full items-center gap-3 text-left transition active:opacity-70"
            >
              <SlidersHorizontal className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="flex-1 text-[15px] font-medium text-fg">调整有氧排期</span>
              <span className="text-[13px] text-muted tabular-nums">
                {activeActivityLabel} · {enrollment?.cardioSchedule?.weekdays.length ?? 6} 次/周
              </span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={openChallengeVideo}
            className="flex min-h-13 w-full items-center gap-3 text-left transition active:opacity-70"
          >
            <Calendar className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="flex-1 text-[15px] font-medium text-fg">专题原视频与规则</span>
            <span className="text-[13px] text-muted">谭成义</span>
            <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
          </button>
        </section>

        {enrolled && !ended && (
          <button
            type="button"
            onClick={() => setExitOpen(true)}
            className="apple-card mt-3 flex min-h-13 w-full items-center justify-center text-[15px] font-semibold text-danger transition active:bg-raised"
          >
            退出本次挑战
          </button>
        )}
      </div>

      {scheduleSheet}
      {strengthSheetOpen && (
        <ChallengeStrengthSheet
          busy={busy}
          savedStrength={savedStrength}
          onAddStrength={(choice) => void addStrength(choice)}
          onClose={() => {
            if (!busy) setStrengthSheetOpen(false);
          }}
        />
      )}
      {exitOpen && (
        <ChallengeExitSheet
          busy={busy}
          onConfirm={() => void confirmExit()}
          onClose={() => {
            if (!busy) setExitOpen(false);
          }}
        />
      )}
    </div>
  );
}
