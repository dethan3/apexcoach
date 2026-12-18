import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Flame,
  Plus,
  Stethoscope,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { ActivityRings } from '../components/ActivityRings';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

interface Props {
  userId: string;
  onGoToProfile: () => void;
  onGoToPlans: () => void;
}

interface LoggedSetRow {
  weight_kg: string;
  reps: string;
  rpe: string;
  pain_flag: boolean;
  done: boolean;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore
  }
}

export function TodayView({ userId, onGoToProfile, onGoToPlans }: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [checkedWarmups, setCheckedWarmups] = useState<Record<number, boolean>>({});
  const [setsByEx, setSetsByEx] = useState<Record<string, LoggedSetRow[]>>({});
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restTotal, setRestTotal] = useState<number>(90);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Awaited<ReturnType<typeof api.logWorkout>> | null>(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  const [troubleTarget, setTroubleTarget] = useState<string | null>(null);
  const [troubleLoading, setTroubleLoading] = useState(false);
  const [troubleData, setTroubleData] = useState<
    Awaited<ReturnType<typeof api.troubleshootExercise>> | null
  >(null);

  const [weightKg, setWeightKg] = useState('');
  const [morningHr, setMorningHr] = useState('');
  const [gripKg, setGripKg] = useState('');
  const [sleepHours, setSleepHours] = useState('');
  const [dailySaving, setDailySaving] = useState(false);
  const [dailySavedMsg, setDailySavedMsg] = useState('');

  async function loadToday() {
    setLoading(true);
    try {
      const res = await api.getToday(userId);
      setData(res);
      if (res.preview.next_day) {
        const init: Record<string, LoggedSetRow[]> = {};
        for (const ex of res.preview.next_day.exercises) {
          init[ex.exercise_key] = Array.from({ length: ex.sets }, () => ({
            weight_kg: '',
            reps: '',
            rpe: '8',
            pain_flag: false,
            done: false,
          }));
        }
        setSetsByEx(init);
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const todayLog = res.recent_logs.find((l) => l.log_date === todayIso);
      const latestLog = todayLog ?? res.recent_logs[0];
      if (latestLog?.weight_kg) setWeightKg(String(latestLog.weight_kg));
      if (todayLog?.morning_hr) setMorningHr(String(todayLog.morning_hr));
      if (todayLog?.grip_strength_kg) setGripKg(String(todayLog.grip_strength_kg));
      if (todayLog?.sleep_hours) setSleepHours(String(todayLog.sleep_hours));
      if (!todayLog) setCheckinOpen(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadToday();
  }, [userId]);

  useEffect(() => {
    if (restSeconds <= 0) return;
    const t = setInterval(() => {
      setRestSeconds((s) => {
        if (s <= 1) {
          playBeep();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [restSeconds]);

  const liveStats = useMemo(() => {
    let totalSets = 0;
    let doneSets = 0;
    let tonnage = 0;
    for (const rows of Object.values(setsByEx)) {
      for (const r of rows) {
        totalSets++;
        if (r.done) doneSets++;
        const w = Number(r.weight_kg);
        const reps = Number(r.reps);
        if (r.done && Number.isFinite(w) && Number.isFinite(reps) && reps > 0) {
          tonnage += w * reps;
        }
      }
    }
    const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
    return { totalSets, doneSets, tonnage: Math.round(tonnage), pct };
  }, [setsByEx]);

  async function handleSaveDailyLog(e: React.FormEvent) {
    e.preventDefault();
    setDailySaving(true);
    setDailySavedMsg('');
    try {
      await api.saveDailyLog({
        user_id: userId,
        log_date: new Date().toISOString().slice(0, 10),
        weight_kg: weightKg ? Number(weightKg) : null,
        morning_hr: morningHr ? Number(morningHr) : null,
        grip_strength_kg: gripKg ? Number(gripKg) : null,
        sleep_hours: sleepHours ? Number(sleepHours) : null,
      });
      setDailySavedMsg('已同步');
      setCheckinOpen(false);
      await loadToday();
    } finally {
      setDailySaving(false);
    }
  }

  async function handleTroubleshoot(exName: string) {
    setTroubleTarget(exName);
    setTroubleLoading(true);
    setTroubleData(null);
    try {
      const res = await api.troubleshootExercise(exName, '发力感差或关节不适痛感');
      setTroubleData(res);
    } finally {
      setTroubleLoading(false);
    }
  }

  function updateSetRow(exKey: string, idx: number, patch: Partial<LoggedSetRow>, restSec?: number) {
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
      return { ...prev, [exKey]: rows };
    });
    if (patch.done && restSec) {
      setRestTotal(restSec);
      setRestSeconds(restSec);
    }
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

  async function handleFinishWorkout() {
    if (!data?.preview.next_day) return;
    const flatSets: Parameters<typeof api.logWorkout>[0]['sets'] = [];
    for (const ex of data.preview.next_day.exercises) {
      const rows = setsByEx[ex.exercise_key] ?? [];
      rows.forEach((row, idx) => {
        const w = Number(row.weight_kg);
        const r = Number(row.reps);
        if (Number.isFinite(w) && w >= 0 && Number.isFinite(r) && r > 0) {
          flatSets.push({
            exercise_key: ex.exercise_key,
            exercise_name: ex.name,
            set_number: idx + 1,
            weight_kg: w,
            reps: r,
            rpe: row.rpe ? Number(row.rpe) : null,
            pain_flag: row.pain_flag,
          });
        }
      });
    }
    if (flatSets.length === 0) {
      alert('请至少填写 1 组有效的重量和次数后再提交训练记录。');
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
      setFeedback(res);
      startedAtRef.current = Date.now();
      await loadToday();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-[28px] bg-[#1C1C1E]" />
        <div className="h-56 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
      </div>
    );
  }

  if (!data?.preview.has_active_plan) {
    return (
      <div className="nike-hero mx-auto max-w-xl p-8 text-center sm:p-10">
        <div className="mx-auto mb-5 flex justify-center">
          <ActivityRings workoutPct={75} nutritionPct={85} readinessPct={92} size={104} />
        </div>
        <div className="text-xs font-black uppercase tracking-[0.2em] text-[#CCFF00]">
          START YOUR TRAINING
        </div>
        <h2 className="mt-2 text-3xl font-black tracking-tight text-white">
          像专业运动员一样训练
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-neutral-400">
          完成 1 分钟身体与伤病评估，立即获取专属周期课表、原视频演示链接与确定性营养方案。
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            onClick={onGoToProfile}
            className="volt-btn rounded-full px-8 py-3.5 text-sm transition active:scale-95"
          >
            立即建档开始
          </button>
          <button
            onClick={onGoToPlans}
            className="rounded-full bg-white/10 px-7 py-3.5 text-sm font-bold text-white hover:bg-white/15"
          >
            查看我的规划
          </button>
        </div>
      </div>
    );
  }

  const { fatigue, next_day, exercise_targets } = data.preview;
  const readinessPct = fatigue.light === 'green' ? 92 : fatigue.light === 'yellow' ? 62 : 28;
  const readinessColor =
    fatigue.light === 'green'
      ? 'text-[#00E5FF]'
      : fatigue.light === 'yellow'
        ? 'text-[#FF9F0A]'
        : 'text-[#FA114F]';

  const restPct = Math.min(100, (restSeconds / Math.max(1, restTotal)) * 100);
  const restRingC = 2 * Math.PI * 18;

  return (
    <div className="space-y-6">
      {/* Post-Workout PR Celebration */}
      {feedback && (
        <div className="rounded-[24px] border border-[#CCFF00]/40 bg-[#CCFF00]/10 p-5">
          <div className="flex items-center gap-3 text-base font-black text-[#CCFF00]">
            <Trophy className="h-5 w-5 shrink-0" />
            <span>{feedback.summary_message}</span>
          </div>
          {feedback.pain_alerts.length > 0 && (
            <div className="mt-2 space-y-1 text-xs text-[#FF9F0A]">
              {feedback.pain_alerts.map((a, i) => (
                <div key={i}>⚠ {a}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Apple Fitness × Nike Editorial Hero */}
      <section className="nike-hero p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#CCFF00] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-black">
                TODAY&apos;S SESSION
              </span>
              <span className={`text-xs font-bold ${readinessColor}`}>
                ● {fatigue.headline}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                {next_day?.day_label}
              </h1>
              <p className="mt-1 text-xs text-neutral-400 sm:text-sm">{next_day?.focus}</p>
            </div>

            {/* Apple Activity Telemetry Strip */}
            <div className="flex flex-wrap items-center gap-5 pt-1 tabular-nums">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#FA114F]">
                  完成组数
                </div>
                <div className="text-2xl font-black text-white">
                  {liveStats.doneSets}
                  <span className="text-sm font-semibold text-neutral-500">
                    /{liveStats.totalSets}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#CCFF00]">
                  累计容量
                </div>
                <div className="text-2xl font-black text-white">
                  {liveStats.tonnage}
                  <span className="ml-0.5 text-xs font-semibold text-neutral-500">KG</span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF]">
                  恢复指数
                </div>
                <div className="text-2xl font-black text-white">
                  {readinessPct}
                  <span className="text-xs font-semibold text-neutral-500">%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 self-start sm:self-center">
            <ActivityRings
              workoutPct={liveStats.pct}
              nutritionPct={data.nutrition_plan ? 82 : 20}
              readinessPct={readinessPct}
              size={116}
            />
          </div>
        </div>

        {/* Compact Nutrition + Check-in Footer Inside Hero */}
        <div className="mt-5 grid gap-2.5 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={onGoToPlans}
            className="flex items-center justify-between rounded-2xl bg-black/40 px-4 py-3 text-left transition hover:bg-black/60"
          >
            <div className="flex items-center gap-3">
              <Flame className="h-4 w-4 text-[#FF9F0A]" />
              <div className="tabular-nums">
                <div className="text-xs font-bold text-white">
                  今日燃料 {data.nutrition_plan?.payload.training_day.calories_kcal ?? '--'} kcal
                </div>
                <div className="text-[11px] text-neutral-400">
                  碳 {data.nutrition_plan?.payload.training_day.carbs_g ?? '--'}g · 蛋{' '}
                  {data.nutrition_plan?.payload.training_day.protein_g ?? '--'}g · 脂{' '}
                  {data.nutrition_plan?.payload.training_day.fat_g ?? '--'}g
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-neutral-500" />
          </button>

          <button
            type="button"
            onClick={() => setCheckinOpen((o) => !o)}
            className="flex items-center justify-between rounded-2xl bg-black/40 px-4 py-3 text-left transition hover:bg-black/60"
          >
            <div className="flex items-center gap-3">
              <Activity className="h-4 w-4 text-[#00E5FF]" />
              <div className="tabular-nums">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <span>晨起恢复打卡</span>
                  {dailySavedMsg && (
                    <span className="rounded-full bg-[#CCFF00]/20 px-2 py-0.5 text-[10px] text-[#CCFF00]">
                      {dailySavedMsg}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-neutral-400">
                  {weightKg ? `${weightKg}kg` : '未录体重'} ·{' '}
                  {morningHr ? `晨脉 ${morningHr}` : '未录晨脉'} ·{' '}
                  {sleepHours ? `${sleepHours}h 睡眠` : '点击记录'}
                </div>
              </div>
            </div>
            {checkinOpen ? (
              <ChevronUp className="h-4 w-4 text-neutral-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-neutral-400" />
            )}
          </button>
        </div>

        {checkinOpen && (
          <form onSubmit={handleSaveDailyLog} className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <input
              type="number"
              step="0.1"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="空腹体重 kg"
              className="h-11 rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-semibold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
            />
            <input
              type="number"
              value={morningHr}
              onChange={(e) => setMorningHr(e.target.value)}
              placeholder="自然醒晨脉"
              className="h-11 rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-semibold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
            />
            <input
              type="number"
              step="0.5"
              value={gripKg}
              onChange={(e) => setGripKg(e.target.value)}
              placeholder="晨起握力(选)"
              className="h-11 rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-semibold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
            />
            <input
              type="number"
              step="0.5"
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              placeholder="睡眠小时"
              className="h-11 rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-semibold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
            />
            <button
              type="submit"
              disabled={dailySaving}
              className="volt-btn col-span-2 h-11 rounded-2xl text-sm sm:col-span-1"
            >
              {dailySaving ? '保存中...' : '同步打卡'}
            </button>
          </form>
        )}
      </section>

      {/* Apple Watch-Style Circular Rest Timer Dock */}
      {restSeconds > 0 && (
        <div className="sticky top-[70px] z-20 flex items-center justify-between rounded-full border border-[#CCFF00]/40 bg-[#1C1C1E]/95 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90">
              <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(204,255,0,0.18)" strokeWidth="4" />
              <circle
                cx="22"
                cy="22"
                r="18"
                fill="none"
                stroke="#CCFF00"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={restRingC}
                strokeDashoffset={restRingC * (1 - restPct / 100)}
                className="transition-all duration-1000"
              />
            </svg>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                REST TIMER
              </div>
              <div className="tabular-nums text-2xl font-black leading-none text-[#CCFF00]">
                {Math.floor(restSeconds / 60)}:{String(restSeconds % 60).padStart(2, '0')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <button
              onClick={() => setRestSeconds((s) => Math.max(0, s - 15))}
              className="rounded-full bg-[#2C2C2E] px-3 py-2 text-white hover:bg-white/20"
            >
              -15s
            </button>
            <button
              onClick={() => {
                setRestSeconds((s) => s + 30);
                setRestTotal((t) => Math.max(t, restSeconds + 30));
              }}
              className="rounded-full bg-[#2C2C2E] px-3 py-2 text-white hover:bg-white/20"
            >
              +30s
            </button>
            <button
              onClick={() => setRestSeconds(0)}
              className="volt-btn rounded-full px-4 py-2"
            >
              跳过
            </button>
          </div>
        </div>
      )}

      {/* Warmup Activation Block */}
      {next_day && next_day.warmups.length > 0 && (
        <section className="apple-card p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#FF9F0A]">
            <Zap className="h-3.5 w-3.5" />
            <span>WARM-UP &amp; ACTIVATION · 练前必做</span>
          </div>
          <div className="space-y-2">
            {next_day.warmups.map((w, idx) => (
              <label
                key={idx}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-black/40 px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(checkedWarmups[idx])}
                    onChange={(e) =>
                      setCheckedWarmups((p) => ({ ...p, [idx]: e.target.checked }))
                    }
                    className="h-5 w-5 rounded-full accent-[#CCFF00]"
                  />
                  <div>
                    <div className="font-bold text-white">
                      {w.name}{' '}
                      <span className="ml-1.5 text-xs font-semibold text-[#FF9F0A]">
                        {w.prescription}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-400">{w.purpose}</div>
                  </div>
                </div>
                <VideoDemoBadge demo={w.video_demo} compact />
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Exercise Cards */}
      {next_day && (
        <section className="space-y-4">
          {next_day.exercises.map((ex, exIdx) => {
            const target = exercise_targets[ex.exercise_key];
            const rows = setsByEx[ex.exercise_key] ?? [];
            const completedInEx = rows.filter((r) => r.done).length;
            return (
              <div key={ex.exercise_key} className="apple-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black tracking-widest text-[#CCFF00] tabular-nums">
                        0{exIdx + 1}
                      </span>
                      <h3 className="text-lg font-extrabold tracking-tight text-white">
                        {ex.name}
                      </h3>
                      <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                        {ex.target_muscle}
                      </span>
                      {completedInEx === rows.length && rows.length > 0 && (
                        <span className="rounded-full bg-[#CCFF00] px-2.5 py-0.5 text-[10px] font-black text-black">
                          DONE
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs font-medium text-neutral-400">
                      {ex.sets} 组 × {ex.rep_range} 次 · {ex.target_rpe} · 间歇 {ex.rest_sec}s
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <VideoDemoBadge demo={ex.video_demo} />
                    <button
                      onClick={() => handleTroubleshoot(ex.name)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FA114F]/15 px-3 py-1.5 text-xs font-bold text-[#FA114F] transition hover:bg-[#FA114F] hover:text-white active:scale-95"
                    >
                      <Stethoscope className="h-3.5 w-3.5" />
                      <span>痛感/排障</span>
                    </button>
                  </div>
                </div>

                {target && (
                  <div className="mt-3 rounded-2xl bg-black/45 px-4 py-2.5 text-xs text-neutral-200">
                    <span className="font-bold text-[#CCFF00]">教练目标：</span>
                    {target.today_suggestion}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ex.cues.map((cue, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-white/[0.05] px-3 py-1 text-[11px] text-neutral-300"
                    >
                      {cue}
                    </span>
                  ))}
                </div>

                {/* Spacious Tactile Set Logger */}
                <div className="mt-4 space-y-2">
                  <div className="grid grid-cols-12 gap-2 px-2 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    <div className="col-span-2">SET</div>
                    <div className="col-span-3 text-center">KG</div>
                    <div className="col-span-2 text-center">REPS</div>
                    <div className="col-span-2 text-center">RPE</div>
                    <div className="col-span-1 text-center">痛</div>
                    <div className="col-span-2 text-right">完成</div>
                  </div>
                  {rows.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className={`grid grid-cols-12 items-center gap-2 rounded-2xl px-2 py-2 transition ${
                        row.done ? 'bg-[#CCFF00]/12 ring-1 ring-[#CCFF00]/30' : 'bg-black/35'
                      }`}
                    >
                      <div className="col-span-2 pl-1 text-xs font-black text-neutral-400 tabular-nums">
                        {rIdx + 1}
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          value={row.weight_kg}
                          onChange={(e) =>
                            updateSetRow(ex.exercise_key, rIdx, { weight_kg: e.target.value })
                          }
                          placeholder="0"
                          className="h-11 w-full rounded-xl bg-[#2C2C2E] px-2 text-center text-base font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={row.reps}
                          onChange={(e) =>
                            updateSetRow(ex.exercise_key, rIdx, { reps: e.target.value })
                          }
                          placeholder="0"
                          className="h-11 w-full rounded-xl bg-[#2C2C2E] px-1 text-center text-base font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
                        />
                      </div>
                      <div className="col-span-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min="5"
                          max="10"
                          value={row.rpe}
                          onChange={(e) =>
                            updateSetRow(ex.exercise_key, rIdx, { rpe: e.target.value })
                          }
                          className="h-11 w-full rounded-xl bg-[#2C2C2E] px-1 text-center text-sm font-semibold text-neutral-200 tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
                        />
                      </div>
                      <div className="col-span-1 flex justify-center">
                        <input
                          type="checkbox"
                          checked={row.pain_flag}
                          onChange={(e) =>
                            updateSetRow(ex.exercise_key, rIdx, { pain_flag: e.target.checked })
                          }
                          className="h-4 w-4 rounded accent-[#FA114F]"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateSetRow(
                              ex.exercise_key,
                              rIdx,
                              { done: !row.done },
                              !row.done ? ex.rest_sec : undefined,
                            )
                          }
                          className={`flex h-11 w-11 items-center justify-center rounded-full transition active:scale-90 ${
                            row.done
                              ? 'bg-[#CCFF00] text-black shadow-lg shadow-[#CCFF00]/25'
                              : 'bg-[#2C2C2E] text-neutral-300 hover:bg-white/20'
                          }`}
                        >
                          <Check className="h-5 w-5 stroke-[3]" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addSetRow(ex.exercise_key)}
                    className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-neutral-400 hover:text-[#CCFF00]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>追加一组</span>
                  </button>
                </div>
              </div>
            );
          })}

          <button
            onClick={handleFinishWorkout}
            disabled={submitting}
            className="volt-btn w-full rounded-full py-4 text-base shadow-2xl shadow-[#CCFF00]/20 transition active:scale-[0.98] disabled:opacity-50"
          >
            {submitting
              ? '正在核算容量与 1RM PR...'
              : `完成本次训练 · ${liveStats.doneSets} 组 · ${liveStats.tonnage} KG`}
          </button>
        </section>
      )}

      {/* Troubleshooting Sheet */}
      {troubleTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4">
          <div className="apple-card max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-b-none p-6 shadow-2xl sm:rounded-[28px]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2 text-base font-black text-[#FA114F]">
                <AlertTriangle className="h-5 w-5" />
                <span>安全排障 · {troubleTarget}</span>
              </div>
              <button
                onClick={() => setTroubleTarget(null)}
                className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white"
              >
                关闭
              </button>
            </div>
            {troubleLoading ? (
              <div className="py-10 text-center text-sm text-neutral-400">
                正在检索康复诊断卡与安全替代动作...
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <div>
                  <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-[#FA114F]">
                    诊断与纠偏（安全红线优先）
                  </div>
                  <div className="space-y-2.5">
                    {troubleData?.diagnoses.map((d) => (
                      <div key={d.card_id} className="rounded-2xl bg-black/50 p-4">
                        <div className="font-bold text-white">{d.title}</div>
                        <p className="mt-1 text-xs leading-relaxed text-neutral-400">{d.summary}</p>
                        <div className="mt-3">
                          <VideoDemoBadge demo={d.video_demo} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-[11px] font-black uppercase tracking-widest text-[#CCFF00]">
                    同部位安全替代动作
                  </div>
                  <div className="space-y-2.5">
                    {troubleData?.alternatives.map((a) => (
                      <div key={a.card_id} className="rounded-2xl bg-black/50 p-4">
                        <div className="font-bold text-white">{a.title}</div>
                        <div className="mt-2.5">
                          <VideoDemoBadge demo={a.video_demo} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
