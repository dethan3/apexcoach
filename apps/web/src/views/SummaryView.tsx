import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  Dumbbell,
  Moon,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { api } from '../api';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { FatLossChallengeBanner } from '../components/FatLossChallengeBanner';
import { FeatureList } from '../components/FeatureList';
import { showToast } from '../components/Toast';
import { getFatLossChallenge, type FatLossChallenge } from '../local/fatLossChallenge';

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
  const [loading, setLoading] = useState(true);
  const [todayData, setTodayData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [totalSessions, setTotalSessions] = useState(0);
  const [challenge, setChallenge] = useState<FatLossChallenge | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [tRes, count, enrollment] = await Promise.all([
        api.getToday(userId),
        api.countWorkoutSessions(userId),
        getFatLossChallenge(userId),
      ]);
      setTodayData(tRes);
      setTotalSessions(count);
      setChallenge(enrollment);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载摘要失败', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [userId, trainingDataRevision]);

  const todayLog = todayData?.recent_logs.find(
    (log) => log.log_date === todayData.preview.today_date,
  );

  const latestWeight = useMemo(() => {
    const logWithWeight = todayData?.recent_logs.find((l) => l.weight_kg != null);
    return logWithWeight?.weight_kg ?? null;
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

  const latestSession = todayData?.latest_session;

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-44 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-24 animate-pulse rounded-[20px] bg-surface" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-28 animate-pulse rounded-[20px] bg-surface" />
          <div className="h-28 animate-pulse rounded-[20px] bg-surface" />
        </div>
      </div>
    );
  }

  const cardioCard = todayData?.preview.today_cardio && (
    <ChallengeCardioCard cardio={todayData.preview.today_cardio} onOpen={onOpenChallenge} />
  );

  if (!todayData?.preview.has_active_plan) {
    const todayLabel = new Intl.DateTimeFormat('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date());

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <FatLossChallengeBanner enrollment={challenge} onOpen={onOpenChallenge} />

        <section className="apple-card p-5 sm:p-6">
          <div className="text-[13px] font-medium text-muted">{todayLabel}</div>
          <Calendar className="mt-4 size-6 text-accent" aria-hidden="true" />
          <h2 className="mt-2.5 text-[22px] font-bold tracking-tight text-fg">还没有训练计划</h2>
          <p className="mt-1 text-[14px] text-muted">
            {cardioCard
              ? '当前仅有有氧，等你添加一份计划'
              : hasProfile
                ? '等你添加一份计划，开启每周训练'
                : '按目标和器械，生成你的每周计划'}
          </p>
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-5 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-[14px]"
          >
            {hasProfile ? '添加训练计划' : '创建训练计划'}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>

        {onGoToMorningLogs && (
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className="apple-card flex min-h-13 w-full items-center justify-between px-5 text-left text-[15px] font-semibold text-fg transition active:bg-raised"
          >
            <span>晨起记录</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
        )}

        {cardioCard}

        <div>
          <div className="mb-2 px-1 text-[13px] font-semibold text-muted">日常训练与记录</div>
          <section className="apple-card px-5 py-1 sm:px-6">
            <FeatureList
              features={[
                { icon: Moon, title: '晨间记录', description: '体重、睡眠与晨脉' },
                { icon: Dumbbell, title: '逐组训练', description: '重量、次数与休息计时' },
                { icon: Utensils, title: '饮食参考', description: '训练日与休息日热量' },
                { icon: TrendingUp, title: '阶段复盘', description: '力量与体重变化趋势' },
              ]}
            />
          </section>
        </div>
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

  const activeMacro = is_today_rest_day
    ? todayData.nutrition_plan?.payload.rest_day
    : todayData.nutrition_plan?.payload.training_day;

  const proteinPalms = activeMacro ? Math.max(2, Math.round(activeMacro.protein_g / 30)) : 4;
  const carbFists = activeMacro ? Math.max(2, Math.round(activeMacro.carbs_g / 45)) : 4;
  const totalExSets = next_day?.exercises.reduce((sum, ex) => sum + ex.sets, 0) ?? 0;

  return (
    <div className="space-y-6">
      <FatLossChallengeBanner enrollment={challenge} onOpen={onOpenChallenge} />

      {/* 1. Hero Today Card — Apple Fitness restrained flat elevation */}
      <section className="apple-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted">
          <div className="flex items-center gap-2">
            <span>{todayFormatted}</span>
            <span className="text-faint">·</span>
            <span className="inline-flex items-center gap-1.5 text-subtle">
              <span className={`size-2 rounded-full ${fatigueDotClass}`} />
              <span>{fatigue.headline}</span>
            </span>
          </div>
          {today_completed && (
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-success">
              <Check className="size-3.5 stroke-[2.5]" />
              <span>已完成</span>
            </span>
          )}
        </div>

        {is_today_rest_day && !today_completed ? (
          <div className="mt-4">
            <h2 className="text-[24px] font-bold tracking-tight text-fg">
              {cardioCard ? '今日力量休息' : '今日休息'}
            </h2>
            <p className="mt-1 text-[14px] text-muted">恢复体力，状态好可提前开练</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartWorkout({ overrideRest: true })}
                className="volt-btn inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-[14px]"
              >
                <Dumbbell className="size-4" />
                <span>提前开练</span>
              </button>
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'rest_day' })}
                className="inline-flex min-h-11 items-center gap-0.5 px-2 text-[14px] font-medium text-muted transition hover:text-fg"
              >
                <span>休息日饮食</span>
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        ) : today_workouts.length > 1 ? (
          <div className="mt-4">
            <h2 className="text-[22px] font-bold tracking-tight text-fg">
              今日 {today_workouts.length} 套训练
            </h2>
            <div className="mt-3 divide-y divide-contrast/[0.06]">
              {today_workouts.map((workout) => (
                <button
                  key={workout.plan_id}
                  type="button"
                  onClick={() =>
                    onStartWorkout({ planId: workout.plan_id, dayIndex: workout.day_index })
                  }
                  className="flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left transition active:opacity-70"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold text-fg">
                      {workout.plan_title}
                    </div>
                    <div className="mt-0.5 truncate text-[13px] text-muted">
                      {workout.day_label}
                    </div>
                  </div>
                  {workout.completed && (
                    <span className="ml-auto shrink-0 text-[13px] font-medium text-success">
                      已练
                    </span>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <h2 className="text-[24px] font-bold tracking-tight text-fg">
              {next_day?.day_label ?? '今日训练'}
            </h2>
            {next_day && (
              <p className="mt-1 text-[14px] text-muted tabular-nums">
                {next_day.focus} · {next_day.exercises.length} 动作 · {totalExSets} 组
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onStartWorkout()}
                className="volt-btn inline-flex min-h-11 items-center gap-1.5 rounded-full px-6 text-[14px]"
              >
                <span>{today_completed ? '继续训练' : '开始今日训练'}</span>
                <ArrowRight className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'training' })}
                className="inline-flex min-h-11 items-center gap-0.5 px-2 text-[14px] font-medium text-muted transition hover:text-fg"
              >
                <span>完整计划</span>
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {cardioCard}

      {/* 2. Weekly Rhythm — Outside Section Header + Clean Borderless 7-Day Strip */}
      {weeklyStats.cal.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center justify-between px-1">
            <h3 className="text-[13px] font-semibold text-muted">本周节奏</h3>
            <span className="text-[13px] font-medium text-muted tabular-nums">
              力量 {weeklyStats.completed}/{weeklyStats.scheduled}
            </span>
          </div>
          <section className="apple-card px-3 py-4 sm:px-5">
            <div className="grid grid-cols-7 gap-1 text-center">
              {weeklyStats.cal.map((slot) => (
                <div key={slot.date} className="flex flex-col items-center gap-2">
                  <span
                    className={`text-[12px] font-medium ${
                      slot.is_today ? 'text-fg font-semibold' : 'text-muted'
                    }`}
                  >
                    {slot.weekday_label.replace('周', '')}
                  </span>
                  <div
                    className={`flex size-8 items-center justify-center rounded-full text-[12px] font-bold tabular-nums transition ${
                      slot.completed
                        ? 'bg-[#CCFF00] text-black'
                        : slot.is_today
                          ? 'bg-raised text-accent ring-1.5 ring-accent'
                          : slot.is_rest_day
                            ? 'text-faint'
                            : 'bg-raised text-subtle'
                    }`}
                  >
                    {slot.completed ? (
                      <Check className="size-4 stroke-[2.6]" />
                    ) : slot.is_rest_day ? (
                      '休'
                    ) : (
                      slot.day_index ?? '氧'
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 3. Today Bento Metrics — 2-Column Large Number Grid */}
      <div>
        <div className="mb-2.5 px-1 text-[13px] font-semibold text-muted">今日数据</div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className="apple-card flex flex-col justify-between p-4 text-left transition active:bg-raised"
          >
            <div className="flex items-center justify-between gap-1 text-[13px] font-semibold text-muted">
              <span>晨起体重</span>
              <ChevronRight className="size-4 text-faint" aria-hidden="true" />
            </div>
            <div className="mt-3 tabular-nums">
              <span className="text-[28px] font-bold leading-none tracking-tight text-fg">
                {todayLog?.weight_kg != null
                  ? todayLog.weight_kg.toFixed(1)
                  : latestWeight != null
                    ? latestWeight.toFixed(1)
                    : '--'}
              </span>
              <span className="ml-1 text-[13px] font-medium text-muted">kg</span>
            </div>
            <div className="mt-2 truncate text-[12px] text-muted tabular-nums">
              {todayLog
                ? todayLog.sleep_hours != null
                  ? `今日已记 · 睡眠 ${todayLog.sleep_hours}h`
                  : '今日已记录'
                : '点此记录今日状态'}
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onGoToPlans({
                subTab: 'nutrition',
                macroMode: is_today_rest_day ? 'rest_day' : 'training_day',
              })
            }
            className="apple-card flex flex-col justify-between p-4 text-left transition active:bg-raised"
          >
            <div className="flex items-center justify-between gap-1 text-[13px] font-semibold text-muted">
              <span>{is_today_rest_day ? '休息日热量' : '训练日热量'}</span>
              <ChevronRight className="size-4 text-faint" aria-hidden="true" />
            </div>
            <div className="mt-3 tabular-nums">
              <span className="text-[28px] font-bold leading-none tracking-tight text-fg">
                {activeMacro ? activeMacro.calories_kcal.toLocaleString() : '--'}
              </span>
              <span className="ml-1 text-[13px] font-medium text-muted">kcal</span>
            </div>
            <div className="mt-2 truncate text-[12px] text-muted">
              {activeMacro ? `${proteinPalms} 掌蛋白 · ${carbFists} 拳主食` : '查看饮食参考'}
            </div>
          </button>
        </div>
      </div>

      {/* 4. Progress Overview — Flat Split Card with Outside Header */}
      <div>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h3 className="text-[13px] font-semibold text-muted">累计进展</h3>
          <button
            type="button"
            onClick={onGoToReviews}
            className="inline-flex items-center gap-0.5 text-[13px] font-medium text-accent"
          >
            <span>历史与复盘</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={onGoToReviews}
          className="apple-card grid w-full grid-cols-2 divide-x divide-contrast/[0.06] py-4 text-left transition active:bg-raised"
        >
          <div className="px-4 sm:px-5">
            <div className="text-[12px] font-medium text-muted">累计训练</div>
            <div className="mt-1.5 tabular-nums">
              <span className="text-[26px] font-bold leading-none tracking-tight text-fg">
                {totalSessions}
              </span>
              <span className="ml-1 text-[13px] font-medium text-muted">次</span>
            </div>
          </div>
          <div className="px-4 sm:px-5">
            <div className="text-[12px] font-medium text-muted">最近容量</div>
            <div className="mt-1.5 tabular-nums">
              <span className="text-[26px] font-bold leading-none tracking-tight text-fg">
                {latestSession ? Math.round(latestSession.total_tonnage_kg).toLocaleString() : '--'}
              </span>
              <span className="ml-1 text-[13px] font-medium text-muted">kg</span>
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
