import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Moon,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { api } from '../api';
import { FeatureList } from '../components/FeatureList';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { FatLossChallengeBanner } from '../components/FatLossChallengeBanner';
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
        api.getToday(userId), api.countWorkoutSessions(userId), getFatLossChallenge(userId),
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
    loadAll();
  }, [userId, trainingDataRevision]);

  const todayLog = todayData?.recent_logs.find((log) => log.log_date === todayData.preview.today_date);

  const latestWeight = useMemo(() => {
    const logWithWeight = todayData?.recent_logs.find((l) => l.weight_kg != null);
    return logWithWeight?.weight_kg ?? null;
  }, [todayData]);

  const weeklyStats = useMemo(() => {
    const cal = todayData?.preview.weekly_calendar ?? [];
    const scheduled = cal.reduce((sum, day) => sum + day.workouts.length, 0);
    const completed = cal.reduce((sum, day) => sum + day.workouts.filter((workout) => workout.completed).length, 0);
    return { cal, scheduled, completed };
  }, [todayData]);

  const latestSession = todayData?.latest_session;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-[28px] bg-raised" />
        <div className="h-20 animate-pulse rounded-[24px] bg-raised" />
        <div className="h-40 animate-pulse rounded-[24px] bg-raised" />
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
      <div className="mx-auto max-w-2xl space-y-4 sm:space-y-5">
        <FatLossChallengeBanner enrollment={challenge} onOpen={onOpenChallenge} />
        <section className="apple-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted">
            <span>今日概览</span>
            <time>{todayLabel}</time>
          </div>
          <Calendar className="mt-5 size-6 text-accent" aria-hidden="true" />
          <h2 className="mt-2.5 text-xl font-black tracking-tight text-fg">安排一周训练计划</h2>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
            {hasProfile ? '在训练档案里定制训练方案，确认后会显示在这里。' : '告诉我们你想练什么、手边有什么器械、每周哪几天有空，就能排好训练和休息。'}
          </p>
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-4 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-black"
          >
            {hasProfile ? '查看训练档案' : '创建训练档案'}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>

        {onGoToMorningLogs && (
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className="apple-card flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-fg"
          >
            晨起记录
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
        )}

        {cardioCard}

        <section className="apple-card px-5 pt-4 sm:px-6">
          <h2 className="text-base font-black text-fg">日常训练与记录</h2>
          <FeatureList
            features={[
              { icon: Moon, title: '晨间记录', description: '记下体重、睡眠和晨脉，按日期查看和补记。' },
              { icon: Dumbbell, title: '逐组训练', description: '记重量和次数，组间休息交给计时器。' },
              { icon: Utensils, title: '饮食安排', description: '对照训练日和休息日的饮食计划，安排当天三餐。' },
              { icon: TrendingUp, title: '阶段复盘', description: '训练记录积累后，回看力量和体重趋势，决定下一阶段怎么练。' },
            ]}
          />
        </section>
      </div>
    );
  }

  const { fatigue, next_day, today_workouts, is_today_rest_day, today_completed, today_date, today_weekday_label } =
    todayData.preview;

  const todayFormatted = today_date
    ? `${Number(today_date.slice(5, 7))}月${Number(today_date.slice(8, 10))}日 ${today_weekday_label}`
    : '';

  const fatigueDotClass =
    fatigue.light === 'green'
      ? 'bg-emerald-400'
      : fatigue.light === 'yellow'
        ? 'bg-[#FF9F0A]'
        : 'bg-[#FA114F]';

  const fatigueTextClass =
    fatigue.light === 'green'
      ? 'text-success'
      : fatigue.light === 'yellow'
        ? 'text-warning'
        : 'text-danger';

  const activeMacro = is_today_rest_day
    ? todayData.nutrition_plan?.payload.rest_day
    : todayData.nutrition_plan?.payload.training_day;

  const proteinPalms = activeMacro ? Math.max(2, Math.round(activeMacro.protein_g / 30)) : 4;
  const carbFists = activeMacro ? Math.max(2, Math.round(activeMacro.carbs_g / 45)) : 4;

  return (
    <div className="space-y-4 sm:space-y-5">
      <FatLossChallengeBanner enrollment={challenge} onOpen={onOpenChallenge} />
      {/* 1. Today Action Hero Card */}
      <section className="apple-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span>{todayFormatted}</span>
            <span className="text-faint">·</span>
            <span className={`inline-flex items-center gap-1.5 ${fatigueTextClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${fatigueDotClass}`} />
              <span>{fatigue.headline}</span>
            </span>
          </div>
          {today_completed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-success">
              <Check className="h-3 w-3 stroke-[3]" />
              <span>今日已练</span>
            </span>
          )}
        </div>

        {is_today_rest_day && !today_completed ? (
          <div className="mt-3.5 space-y-4">
            <div>
              <h2 className="text-xl font-black tracking-tight text-fg sm:text-2xl">
                {cardioCard ? '今天力量休息' : '今天是计划休息日'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
                肌肉在恢复期生长。保持充足睡眠与蛋白质摄入，顺手记一下晨起体重；如果今天状态很好，也可以随时加练。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onStartWorkout({ overrideRest: true })}
                className="volt-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-black transition active:scale-95 sm:text-sm"
              >
                <Dumbbell className="h-4 w-4" />
                <span>状态好，提前开练</span>
              </button>
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'rest_day' })}
                className="inline-flex items-center gap-1 rounded-full border border-contrast/12 bg-contrast/[0.04] px-4 py-2.5 text-xs font-bold text-secondary transition hover:bg-contrast/10"
              >
                <span>休息日饮食</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : today_workouts.length > 1 ? (
          <div className="mt-3.5">
            <h2 className="text-xl font-black tracking-tight text-fg">今天有 {today_workouts.length} 套训练</h2>
            <div className="mt-2 divide-y divide-contrast/10">
              {today_workouts.map((workout) => (
                <button key={workout.plan_id} type="button"
                  onClick={() => onStartWorkout({ planId: workout.plan_id, dayIndex: workout.day_index })}
                  className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-sm text-fg">
                  <span className="min-w-0">
                    <span className="block font-bold">{workout.plan_title}</span>
                    <span className="block text-xs text-muted">{workout.day_label}</span>
                  </span>
                  {workout.completed && <span className="ml-auto shrink-0 text-xs text-success">已练</span>}
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-3.5 space-y-4">
            <div>
              <h2 className="text-xl font-black tracking-tight text-fg sm:text-2xl">
                {next_day?.day_label ?? '今日训练'}
              </h2>
              {next_day && (
                <p className="mt-1 text-xs text-muted sm:text-sm">
                  {next_day.focus} · {next_day.exercises.length} 个动作 · 共{' '}
                  {next_day.exercises.reduce((sum, ex) => sum + ex.sets, 0)} 组
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onStartWorkout()}
                className="volt-btn inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-xs font-black transition active:scale-95 sm:text-sm"
              >
                <span>{today_completed ? '继续 / 补录训练' : '开始今日训练'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'training' })}
                className="inline-flex items-center gap-1 rounded-full border border-contrast/12 bg-contrast/[0.04] px-4 py-2.5 text-xs font-bold text-secondary transition hover:bg-contrast/10"
              >
                <span>查看完整课表</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Morning records */}
      <button
        type="button"
        onClick={onGoToMorningLogs}
        className="flex w-full items-center justify-between gap-3 rounded-3xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-3.5 text-left transition hover:bg-contrast/[0.05] active:scale-[0.99] sm:apple-card sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15 text-success">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-fg">
              <span>晨起状态</span>
              {todayLog ? (
                <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-success">
                  已记录
                </span>
              ) : (
                <span className="rounded-full bg-contrast/[0.08] px-2 py-0.5 text-[10px] font-semibold text-muted">
                  待记录
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate text-xs text-muted tabular-nums">
              {todayLog ? (
                <>
                  {todayLog.weight_kg != null ? `体重 ${todayLog.weight_kg} kg` : '未填体重'}
                  {' · '}
                  {todayLog.sleep_hours != null ? `睡眠 ${todayLog.sleep_hours} h` : '未填睡眠'}
                </>
              ) : (
                '顺手记录晨起体重与睡眠，自动判断恢复状态'
              )}
            </div>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
      </button>

      {cardioCard}

      {/* 3. Weekly Rhythm & Progress Overview */}
      <section className="apple-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-accent" />
            <h3 className="text-sm font-black text-fg">本周节奏与进展</h3>
          </div>
          <span className="text-xs font-bold text-muted tabular-nums">
            力量 {weeklyStats.completed} / {weeklyStats.scheduled}
          </span>
        </div>

        {/* Compact 7-day dots */}
        {weeklyStats.cal.length > 0 && (
          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
            {weeklyStats.cal.map((slot) => (
              <div
                key={slot.date}
                className={`flex flex-col items-center gap-1.5 rounded-2xl py-2 ${
                  slot.is_today
                    ? 'border border-accent/40 bg-[#CCFF00]/10'
                    : 'bg-contrast/[0.02]'
                }`}
              >
                <span
                  className={`text-[10px] font-semibold ${
                    slot.is_today ? 'text-accent' : 'text-faint'
                  }`}
                >
                  {slot.weekday_label.replace('周', '')}
                </span>
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black ${
                    slot.completed
                      ? 'bg-[#CCFF00] text-black'
                      : slot.is_rest_day
                        ? 'bg-contrast/[0.04] text-faint'
                        : 'border border-contrast/15 text-subtle'
                  }`}
                >
                  {slot.completed ? (
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  ) : slot.is_rest_day ? (
                    '休'
                  ) : (
                    slot.day_index ?? '氧'
                  )}
                </div>
                {slot.cardio && slot.workouts.length > 0 && (
                  <span className="text-[10px] text-muted">+ 有氧</span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 3 Key Stats */}
        <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-contrast/[0.06] pt-4 tabular-nums">
          <div>
            <div className="text-[11px] text-faint">累计训练</div>
            <div className="mt-0.5 text-lg font-black text-fg">
              {totalSessions}
              <span className="ml-0.5 text-[11px] font-medium text-faint">次</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-faint">近期体重</div>
            <div className="mt-0.5 text-lg font-black text-fg">
              {latestWeight != null ? latestWeight.toFixed(1) : '--'}
              <span className="ml-0.5 text-[11px] font-medium text-faint">kg</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-faint">最近容量</div>
            <div className="mt-0.5 text-lg font-black text-fg">
              {latestSession ? Math.round(latestSession.total_tonnage_kg).toLocaleString() : '--'}
              <span className="ml-0.5 text-[11px] font-medium text-faint">kg</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToReviews}
          className="mt-4 flex w-full items-center justify-between rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-3.5 py-2.5 text-xs font-bold text-secondary transition hover:bg-contrast/[0.06]"
        >
          <span>查看训练历史与 10 天 / 4 周复盘</span>
          <ChevronRight className="h-4 w-4 text-faint" />
        </button>
      </section>

      {/* 4. Compact Everyday Nutrition Reference */}
      {activeMacro && (
        <button
          type="button"
          onClick={() =>
            onGoToPlans({
              subTab: 'nutrition',
              macroMode: is_today_rest_day ? 'rest_day' : 'training_day',
            })
          }
          className="flex w-full items-center justify-between gap-3 rounded-3xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-3.5 text-left transition hover:bg-contrast/[0.05] active:scale-[0.99] sm:apple-card sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#FF9F0A]/15 text-warning">
              <Utensils className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <span>{is_today_rest_day ? '休息日饮食参考' : '训练日饮食参考'}</span>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-muted tabular-nums">
                  <Flame className="h-3 w-3 text-warning" />约 {activeMacro.calories_kcal} kcal
                </span>
              </div>
              <div className="mt-0.5 truncate text-xs text-muted">
                全天约 {proteinPalms} 掌心蛋白 · {carbFists} 拳头主食 · 多吃深色蔬菜
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
        </button>
      )}

    </div>
  );
}
