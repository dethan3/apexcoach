import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Minus,
  Moon,
  Plus,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import { api } from '../api';
import { showToast } from '../components/Toast';

interface Props {
  userId: string;
  onStartWorkout: (opts?: { overrideRest?: boolean; dayIndex?: number }) => void;
  onGoToPlans: (opts?: {
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
  }) => void;
  onGoToReviews: () => void;
  onGoToProfile: () => void;
}

const SLEEP_PRESETS = ['6', '6.5', '7', '7.5', '8', '8.5'];

export function SummaryView({
  userId,
  onStartWorkout,
  onGoToPlans,
  onGoToReviews,
  onGoToProfile,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [todayData, setTodayData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [reviewData, setReviewData] = useState<Awaited<ReturnType<typeof api.getReviews>> | null>(
    null,
  );

  // Morning check-in sheet
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [weightKg, setWeightKg] = useState('');
  const [sleepHours, setSleepHours] = useState('');
  const [morningHr, setMorningHr] = useState('');
  const [gripKg, setGripKg] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [tRes, rRes] = await Promise.all([api.getToday(userId), api.getReviews(userId)]);
      setTodayData(tRes);
      setReviewData(rRes);

      const todayIso = new Date().toISOString().slice(0, 10);
      const todayLog = tRes.recent_logs.find((l) => l.log_date === todayIso);
      const latestLog = todayLog ?? tRes.recent_logs[0];
      if (latestLog?.weight_kg != null) setWeightKg(String(latestLog.weight_kg));
      if (todayLog?.sleep_hours != null) setSleepHours(String(todayLog.sleep_hours));
      if (todayLog?.morning_hr != null) setMorningHr(String(todayLog.morning_hr));
      if (todayLog?.grip_strength_kg != null) setGripKg(String(todayLog.grip_strength_kg));
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载摘要失败', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [userId]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayLog = useMemo(
    () => todayData?.recent_logs.find((l) => l.log_date === todayIso) ?? null,
    [todayData, todayIso],
  );

  const latestWeight = useMemo(() => {
    const logWithWeight = todayData?.recent_logs.find((l) => l.weight_kg != null);
    return logWithWeight?.weight_kg ?? null;
  }, [todayData]);

  const weeklyStats = useMemo(() => {
    const cal = todayData?.preview.weekly_calendar ?? [];
    const scheduled = cal.filter((c) => !c.is_rest_day).length;
    const completed = cal.filter((c) => c.completed).length;
    return { cal, scheduled, completed };
  }, [todayData]);

  const latestSession = reviewData?.sessions[0] ?? null;
  const totalSessions = reviewData?.sessions.length ?? 0;

  async function handleSaveCheckin() {
    setSavingCheckin(true);
    try {
      await api.saveDailyLog({
        user_id: userId,
        log_date: todayIso,
        weight_kg: weightKg ? Number(weightKg) : null,
        sleep_hours: sleepHours ? Number(sleepHours) : null,
        morning_hr: morningHr ? Number(morningHr) : null,
        grip_strength_kg: gripKg ? Number(gripKg) : null,
      });
      showToast('今日晨起状态已记录', 'success');
      setCheckinOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSavingCheckin(false);
    }
  }

  function stepWeight(delta: number) {
    const cur = Number(weightKg);
    const base = Number.isFinite(cur) && cur > 0 ? cur : latestWeight ?? 65;
    const next = Math.max(30, Math.min(200, Math.round((base + delta) * 10) / 10));
    setWeightKg(next.toFixed(1));
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-[28px] bg-[#1C1C1E]" />
        <div className="h-20 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
        <div className="h-40 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
      </div>
    );
  }

  if (!todayData?.preview.has_active_plan) {
    return (
      <div className="space-y-5">
        <section className="apple-card p-6">
          <h2 className="text-xl font-black tracking-tight text-white">
            先花 1 分钟建立你的训练档案
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400 sm:text-sm">
            告诉我你的训练场地、每周可练天数和目标，系统会自动生成本周排期、专属课表与饮食参考。
          </p>
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-5 inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-xs font-black transition active:scale-95 sm:text-sm"
          >
            <span>定制我的方案</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      </div>
    );
  }

  const { fatigue, next_day, is_today_rest_day, today_completed, today_date, today_weekday_label } =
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
      ? 'text-emerald-400'
      : fatigue.light === 'yellow'
        ? 'text-[#FF9F0A]'
        : 'text-[#FA114F]';

  const activeMacro = is_today_rest_day
    ? todayData.nutrition_plan?.payload.rest_day
    : todayData.nutrition_plan?.payload.training_day;

  const proteinPalms = activeMacro ? Math.max(2, Math.round(activeMacro.protein_g / 30)) : 4;
  const carbFists = activeMacro ? Math.max(2, Math.round(activeMacro.carbs_g / 45)) : 4;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Today Action Hero Card */}
      <section className="apple-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-400">
            <span>{todayFormatted}</span>
            <span className="text-neutral-600">·</span>
            <span className={`inline-flex items-center gap-1.5 ${fatigueTextClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${fatigueDotClass}`} />
              <span>{fatigue.headline}</span>
            </span>
          </div>
          {today_completed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
              <Check className="h-3 w-3 stroke-[3]" />
              <span>今日已练</span>
            </span>
          )}
        </div>

        {is_today_rest_day && !today_completed ? (
          <div className="mt-3.5 space-y-4">
            <div>
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                今天是计划休息日
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-400 sm:text-sm">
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
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-neutral-200 transition hover:bg-white/10"
              >
                <span>休息日饮食</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3.5 space-y-4">
            <div>
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                {next_day?.day_label ?? '今日训练'}
              </h2>
              {next_day && (
                <p className="mt-1 text-xs text-neutral-400 sm:text-sm">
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
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-neutral-200 transition hover:bg-white/10"
              >
                <span>查看完整课表</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Always-Available Morning Check-in Strip (Training & Rest Days) */}
      <button
        type="button"
        onClick={() => setCheckinOpen(true)}
        className="flex w-full items-center justify-between gap-3 rounded-3xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 text-left transition hover:bg-white/[0.05] active:scale-[0.99] sm:apple-card sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-400">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <span>晨起状态</span>
              {todayLog ? (
                <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  已记录
                </span>
              ) : (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-neutral-400">
                  待记录
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate text-xs text-neutral-400 tabular-nums">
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
        <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
      </button>

      {/* 3. Weekly Rhythm & Progress Overview */}
      <section className="apple-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#CCFF00]" />
            <h3 className="text-sm font-black text-white">本周节奏与进展</h3>
          </div>
          <span className="text-xs font-bold text-neutral-400 tabular-nums">
            本周 {weeklyStats.completed} / {weeklyStats.scheduled} 练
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
                    ? 'border border-[#CCFF00]/40 bg-[#CCFF00]/10'
                    : 'bg-white/[0.02]'
                }`}
              >
                <span
                  className={`text-[10px] font-semibold ${
                    slot.is_today ? 'text-[#CCFF00]' : 'text-neutral-500'
                  }`}
                >
                  {slot.weekday_label.replace('周', '')}
                </span>
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black ${
                    slot.completed
                      ? 'bg-[#CCFF00] text-black'
                      : slot.is_rest_day
                        ? 'bg-white/[0.04] text-neutral-600'
                        : 'border border-white/15 text-neutral-300'
                  }`}
                >
                  {slot.completed ? (
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  ) : slot.is_rest_day ? (
                    '休'
                  ) : (
                    slot.day_index
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 3 Key Stats */}
        <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-white/[0.06] pt-4 tabular-nums">
          <div>
            <div className="text-[11px] text-neutral-500">累计训练</div>
            <div className="mt-0.5 text-lg font-black text-white">
              {totalSessions}
              <span className="ml-0.5 text-[11px] font-medium text-neutral-500">次</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">近期体重</div>
            <div className="mt-0.5 text-lg font-black text-white">
              {latestWeight != null ? latestWeight.toFixed(1) : '--'}
              <span className="ml-0.5 text-[11px] font-medium text-neutral-500">kg</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-neutral-500">最近容量</div>
            <div className="mt-0.5 text-lg font-black text-white">
              {latestSession ? Math.round(latestSession.total_tonnage_kg).toLocaleString() : '--'}
              <span className="ml-0.5 text-[11px] font-medium text-neutral-500">kg</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToReviews}
          className="mt-4 flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs font-bold text-neutral-200 transition hover:bg-white/[0.06]"
        >
          <span>查看训练历史与 10 天 / 4 周复盘</span>
          <ChevronRight className="h-4 w-4 text-neutral-500" />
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
          className="flex w-full items-center justify-between gap-3 rounded-3xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 text-left transition hover:bg-white/[0.05] active:scale-[0.99] sm:apple-card sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#FF9F0A]/15 text-[#FF9F0A]">
              <Utensils className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <span>{is_today_rest_day ? '休息日饮食参考' : '训练日饮食参考'}</span>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-neutral-400 tabular-nums">
                  <Flame className="h-3 w-3 text-[#FF9F0A]" />约 {activeMacro.calories_kcal} kcal
                </span>
              </div>
              <div className="mt-0.5 truncate text-xs text-neutral-400">
                全天约 {proteinPalms} 掌心蛋白 · {carbFists} 拳头主食 · 多吃深色蔬菜
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
        </button>
      )}

      {/* Morning Check-in Bottom Sheet */}
      {checkinOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setCheckinOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] border border-white/10 bg-[#141416] p-5 pb-8 shadow-2xl sm:rounded-[28px] sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">记录今日晨起状态</h3>
                <p className="mt-0.5 text-xs text-neutral-400">{todayFormatted}</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckinOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-neutral-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Weight with ±0.1kg stepper */}
              <div>
                <label className="text-xs font-bold text-neutral-300">晨起空腹体重（kg）</label>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepWeight(-0.1)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-white active:scale-95"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    placeholder="如 70.5"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3 text-center text-lg font-black text-white tabular-nums outline-none focus:border-[#CCFF00]/60"
                  />
                  <button
                    type="button"
                    onClick={() => stepWeight(0.1)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-white active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Sleep 1-tap presets */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-neutral-300">
                  <Moon className="h-3.5 w-3.5 text-emerald-400" />
                  <span>昨晚睡眠时长（小时）</span>
                </label>
                <div className="mt-2 grid grid-cols-6 gap-1.5">
                  {SLEEP_PRESETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSleepHours(val)}
                      className={`rounded-xl py-2 text-xs font-bold tabular-nums transition ${
                        sleepHours === val
                          ? 'bg-[#CCFF00] text-black'
                          : 'border border-white/10 bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {val}h
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional advanced recovery metrics */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-neutral-400">
                    静息心率（选填）
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder="次/分"
                    value={morningHr}
                    onChange={(e) => setMorningHr(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]/60"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-neutral-400">
                    握力（选填 kg）
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    inputMode="decimal"
                    placeholder="kg"
                    value={gripKg}
                    onChange={(e) => setGripKg(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]/60"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingCheckin}
              onClick={handleSaveCheckin}
              className="volt-btn mt-5 w-full rounded-full py-3 text-sm font-black transition active:scale-[0.98] disabled:opacity-50"
            >
              {savingCheckin ? '保存中…' : '保存今日状态'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
