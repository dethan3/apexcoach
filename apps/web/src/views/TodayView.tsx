import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Flame,
  HelpCircle,
  Minus,
  Plus,
  Stethoscope,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { ActivityRings } from '../components/ActivityRings';
import { showToast } from '../components/Toast';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

interface Props {
  userId: string;
  intent?: {
    overrideRest?: boolean;
    dayIndex?: number;
    nonce: number;
  };
  onGoToProfile: () => void;
  onGoToSummary?: () => void;
  onGoToPlans: (opts?: {
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
  }) => void;
}

interface LoggedSetRow {
  weight_kg: string;
  reps: string;
  rpe: string;
  pain_flag: boolean;
  done: boolean;
  skipped?: boolean;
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

const BEGINNER_GLOSSARY = [
  {
    term: 'RPE（自觉疲劳度 1–10）',
    plain:
      '衡量这组有多累：RPE 8 = 做完感觉还能再标准做 2 次（卧推/深蹲/硬拉等主项守住 RPE 8 最安全）；RPE 9 = 还能做 1 次；RPE 10 = 彻底做不动。',
  },
  {
    term: '第一组到底放多少公斤？（试重法则）',
    plain:
      '杠铃动作先从空杆（20kg）试起；固定器械/下拉从 2–3 片配重试起；哑铃男生约 6–10kg、女生约 2.5–5kg 起步。找到「做完目标次数后还能留 2 次余量」的重量即可，第一周宁轻勿重。',
  },
  {
    term: '1RM（估算最大单次重量）',
    plain:
      '理论上拼尽全力只能做 1 次的重量。系统会自动按你的重量和次数估算，用来追踪你有没有变强，新手不需要亲自去测极限重量。',
  },
  {
    term: '稳定力竭 vs 借力硬凑',
    plain:
      '保持身体不晃、不耸肩、不塌腰的前提下，推/拉速度明显变慢甚至抬不起来就停组，绝不靠甩身体凑次数。',
  },
  {
    term: '髋铰链（硬拉 / 俯身核心）',
    plain:
      '想象双手提着东西，用屁股往后推去关身后的一扇门——背部全程保持一条直线不弯腰，大腿后侧有明显拉扯感。',
  },
  {
    term: '足背屈受限 / 脚跟垫片',
    plain:
      '深蹲蹲下去时如果脚后跟容易翘起或屁股容易眨眼，直接在双脚后跟各垫一块 2.5kg 小杠铃片，立刻就能稳很多。',
  },
];

const RPE_OPTIONS = [
  { val: '7', label: '轻松', sub: '7' },
  { val: '8', label: '刚好', sub: '8' },
  { val: '9', label: '吃力', sub: '9' },
  { val: '10', label: '极限', sub: '10' },
];

export function TodayView({ userId, intent, onGoToProfile, onGoToSummary, onGoToPlans }: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | undefined>(undefined);
  const [overrideRestDay, setOverrideRestDay] = useState(false);
  const [checkedWarmups, setCheckedWarmups] = useState<Record<number, boolean>>({});
  const [setsByEx, setSetsByEx] = useState<Record<string, LoggedSetRow[]>>({});
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restTotal, setRestTotal] = useState<number>(90);
  const [restEndAt, setRestEndAt] = useState<number | null>(null);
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
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [swapTargetEx, setSwapTargetEx] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [activeExIdx, setActiveExIdx] = useState<number>(0);
  const [editingSetKey, setEditingSetKey] = useState<string | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  function scrollToExercise(idx: number) {
    const el = carouselRef.current;
    setActiveExIdx(idx);
    if (!el) return;
    el.scrollTo({
      left: idx * el.clientWidth,
      behavior: 'smooth',
    });
  }

  function handleCarouselScroll() {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeExIdx) {
      setActiveExIdx(idx);
    }
  }

  function getDraftStorageKey(planId: string | null | undefined, dayIndex: number | undefined): string | null {
    if (!planId || dayIndex == null) return null;
    return `apexcoach_workout_draft_${userId}_${planId}_${dayIndex}`;
  }

  function startRestTimer(seconds: number) {
    if (seconds <= 0) {
      setRestEndAt(null);
      setRestSeconds(0);
      return;
    }
    setRestTotal(seconds);
    setRestSeconds(seconds);
    setRestEndAt(Date.now() + seconds * 1000);
  }

  function adjustRestTimer(deltaSec: number) {
    setRestEndAt((prev) => {
      const base = prev ?? Date.now();
      const nextEnd = base + deltaSec * 1000;
      const remaining = Math.max(0, Math.ceil((nextEnd - Date.now()) / 1000));
      setRestSeconds(remaining);
      if (remaining > restTotal) setRestTotal(remaining);
      return remaining > 0 ? nextEnd : null;
    });
  }

  async function loadToday(dayIdxOverride?: number) {
    setLoading(true);
    try {
      const targetDay = dayIdxOverride !== undefined ? dayIdxOverride : selectedDayIndex;
      const res = await api.getToday(userId, targetDay);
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
        // Restore saved draft from localStorage if present
        let restoredWarmups: Record<number, boolean> = {};
        const draftKey = getDraftStorageKey(res.preview.plan_id, res.preview.next_day.day_index);
        if (draftKey) {
          try {
            const raw = localStorage.getItem(draftKey);
            if (raw) {
              const parsed = JSON.parse(raw) as {
                setsByEx?: Record<string, LoggedSetRow[]>;
                checkedWarmups?: Record<number, boolean>;
              };
              if (parsed.setsByEx) {
                for (const key of Object.keys(init)) {
                  if (Array.isArray(parsed.setsByEx[key]) && parsed.setsByEx[key]!.length > 0) {
                    init[key] = parsed.setsByEx[key]!;
                  }
                }
              }
              if (parsed.checkedWarmups) {
                restoredWarmups = parsed.checkedWarmups;
              }
            }
          } catch {
            // ignore corrupted draft
          }
        }
        setSetsByEx(init);
        setCheckedWarmups(restoredWarmups);
        setActiveExIdx(0);
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const todayLog = res.recent_logs.find((l) => l.log_date === todayIso);
      const latestLog = todayLog ?? res.recent_logs[0];
      if (latestLog?.weight_kg) setWeightKg(String(latestLog.weight_kg));
      if (todayLog?.morning_hr) setMorningHr(String(todayLog.morning_hr));
      if (todayLog?.grip_strength_kg) setGripKg(String(todayLog.grip_strength_kg));
      if (todayLog?.sleep_hours) setSleepHours(String(todayLog.sleep_hours));
      if (!todayLog) setCheckinOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载今日训练失败，请稍后重试', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadToday();
  }, [userId]);

  useEffect(() => {
    if (!intent || intent.nonce === 0) return;
    if (intent.overrideRest) {
      setOverrideRestDay(true);
    }
    if (intent.dayIndex !== undefined) {
      setSelectedDayIndex(intent.dayIndex);
      loadToday(intent.dayIndex);
    }
  }, [intent?.nonce]);

  // Persist workout draft automatically on change
  useEffect(() => {
    const draftKey = getDraftStorageKey(data?.preview.plan_id, data?.preview.next_day?.day_index);
    if (!draftKey || Object.keys(setsByEx).length === 0) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ setsByEx, checkedWarmups }));
    } catch {
      // ignore storage quota errors
    }
  }, [setsByEx, checkedWarmups, data?.preview.plan_id, data?.preview.next_day?.day_index]);

  // Timestamp-based rest timer so lock-screen / background tabs stay accurate
  useEffect(() => {
    if (!restEndAt) return;
    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
      setRestSeconds(remaining);
      if (remaining <= 0) {
        setRestEndAt(null);
        playBeep();
      }
    };
    syncRemaining();
    const t = setInterval(syncRemaining, 500);
    const onVis = () => {
      if (document.visibilityState === 'visible') syncRemaining();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [restEndAt]);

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
      showToast('晨起状态已同步', 'success');
      await loadToday();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请稍后重试', 'error');
    } finally {
      setDailySaving(false);
    }
  }

  async function handleSwapExercise(exKey: string, altName: string) {
    if (!data?.preview.next_day) return;
    setSwapping(true);
    try {
      await api.swapExercise(userId, {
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
      startRestTimer(restSec);
    }
    // Auto-advance carousel to next unfinished exercise when all sets in current exercise are done or skipped
    if ((patch.done || patch.skipped) && data?.preview.next_day) {
      setEditingSetKey(null);
      const currentRows = setsByEx[exKey] ?? [];
      const allResolvedNow = currentRows.every((r, i) =>
        i === idx ? true : Boolean(r.done || r.skipped),
      );
      if (allResolvedNow) {
        const list = data.preview.next_day.exercises;
        const curIdx = list.findIndex((e) => e.exercise_key === exKey);
        const nextIdx = list.findIndex(
          (e, i) =>
            i > curIdx && (setsByEx[e.exercise_key] ?? []).some((r) => !r.done && !r.skipped),
        );
        if (nextIdx !== -1) {
          setTimeout(() => scrollToExercise(nextIdx), 250);
        }
      }
    }
  }

  function stepNumberValue(raw: string, delta: number, min = 0): string {
    const num = Number(raw);
    const base = Number.isFinite(num) && raw !== '' ? num : 0;
    const next = Math.max(min, Math.round((base + delta) * 10) / 10);
    return String(next);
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
        setTimeout(() => scrollToExercise(nextIdx), 200);
      }
    }
  }

  function restoreSkippedExercise(exKey: string) {
    setSetsByEx((prev) => {
      const rows = prev[exKey] ?? [];
      return {
        ...prev,
        [exKey]: rows.map((r) => (r.skipped ? { ...r, skipped: false } : r)),
      };
    });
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
      return {
        ...prev,
        [exKey]: rows.filter((_, i) => i !== idx),
      };
    });
  }

  function buildValidFlatSets(): Parameters<typeof api.logWorkout>[0]['sets'] {
    if (!data?.preview.next_day) return [];
    const flatSets: Parameters<typeof api.logWorkout>[0]['sets'] = [];
    for (const ex of data.preview.next_day.exercises) {
      const rows = setsByEx[ex.exercise_key] ?? [];
      rows.forEach((row, idx) => {
        if (row.skipped) return;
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
    return flatSets;
  }

  function requestFinishWorkout() {
    const flatSets = buildValidFlatSets();
    if (flatSets.length === 0) {
      showToast('请至少填写 1 组有效的重量和次数后再提交', 'error');
      return;
    }
    setFinishConfirmOpen(true);
  }

  async function handleConfirmFinishWorkout() {
    if (!data?.preview.next_day) return;
    const flatSets = buildValidFlatSets();
    if (flatSets.length === 0) {
      setFinishConfirmOpen(false);
      showToast('请至少填写 1 组有效的重量和次数后再提交', 'error');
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
      const draftKey = getDraftStorageKey(data.preview.plan_id, data.preview.next_day.day_index);
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      setFinishConfirmOpen(false);
      setSelectedDayIndex(undefined);
      setFeedback(res);
      showToast('本次训练已保存，PR 与容量已更新', 'success');
      startedAtRef.current = Date.now();
      await loadToday(undefined);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '提交失败，请重试', 'error');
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
    const notifyNeedProfile = () =>
      showToast('先花 1 分钟定制你的课表，就能直接开练打卡', 'info');

    return (
      <div className="space-y-5">
        {/* Direct Value Prop Header */}
        <section className="apple-card p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                打开就能练，每组心里有数
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-neutral-400 sm:text-sm">
                记录重量与次数、自动计时组间休息，动作不顺手随时换平替。
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onGoToProfile}
                className="volt-btn rounded-full px-6 py-2.5 text-xs font-black transition active:scale-95 sm:text-sm"
              >
                定制我的课表
              </button>
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'training' })}
                className="rounded-full border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/10 sm:text-sm"
              >
                看看训练规划
              </button>
            </div>
          </div>
        </section>

        {/* Clean Categorized Workout Modules */}
        <section className="space-y-4">
          <div className="apple-card p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-emerald-400">● 节奏与恢复</span>
                <div>
                  <h3 className="text-lg font-black text-white sm:text-xl">今日训练</h3>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    把热身做足，练得更稳，也恢复得更快
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-6 pt-1 tabular-nums">
                  <div>
                    <div className="text-[11px] text-neutral-500">计划组数</div>
                    <div className="text-lg font-black text-white">
                      14<span className="ml-0.5 text-xs font-medium text-neutral-500">组</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-neutral-500">预计耗时</div>
                    <div className="text-lg font-black text-white">
                      50<span className="ml-0.5 text-xs font-medium text-neutral-500">分钟</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-neutral-500">今日热量</div>
                    <div className="text-lg font-black text-white">
                      2150<span className="ml-0.5 text-xs font-medium text-neutral-500">kcal</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="hidden sm:flex">
                <ActivityRings workoutPct={28} nutritionPct={76} readinessPct={92} size={88} />
              </div>
            </div>
          </div>

          <div className="apple-card p-4 sm:p-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-200">
                <Zap className="h-3.5 w-3.5 text-[#FF9F0A]" />
                <span>练前热身</span>
              </div>
              <span className="text-[11px] text-neutral-500">先活动关节，再上重量</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-bold text-white">
                  弹力带肩外旋激活{' '}
                  <span className="ml-1.5 font-semibold text-[#FF9F0A]">2 组 × 15 次</span>
                </div>
                <div className="mt-0.5 text-neutral-400">先唤醒肩袖，推举更稳、不易顶肩</div>
              </div>
              <span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-neutral-400">
                动作演示
              </span>
            </div>
          </div>

          <div className="apple-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-neutral-200">
                <Dumbbell className="h-3.5 w-3.5 text-[#CCFF00]" />
                <span>今日动作</span>
              </div>
              <span className="text-[11px] text-neutral-500">主项稳推，不盲目冲极限</span>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black tracking-widest text-[#CCFF00]">01</span>
                  <h4 className="text-base font-extrabold text-white sm:text-lg">
                    哑铃平板卧推
                  </h4>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                    胸大肌
                  </span>
                </div>
                <div className="mt-1 text-xs text-neutral-400">
                  4 组 × 8–12 次 · 留 2 次余量 · 组休 90s
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={notifyNeedProfile}
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 px-3 py-1.5 text-[11px] font-bold text-neutral-300 transition hover:text-white"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>换平替</span>
                </button>
                <button
                  type="button"
                  onClick={notifyNeedProfile}
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 px-3 py-1.5 text-[11px] font-bold text-neutral-300 transition hover:text-white"
                >
                  <Stethoscope className="h-3 w-3" />
                  <span>痛感排障</span>
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {[
                { set: 1, weight: '12.5', reps: '12', rpe: '轻松', done: true },
                { set: 2, weight: '15', reps: '10', rpe: '刚好', done: false },
              ].map((row) => (
                <div
                  key={row.set}
                  onClick={notifyNeedProfile}
                  className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-xs transition ${
                    row.done
                      ? 'border-[#CCFF00]/30 bg-[#CCFF00]/[0.06]'
                      : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="font-black text-neutral-400">第 {row.set} 组</span>
                    <span className="rounded-xl bg-black/45 px-3 py-1.5 font-bold text-white">
                      {row.weight} kg
                    </span>
                    <span className="text-neutral-500">×</span>
                    <span className="rounded-xl bg-black/45 px-3 py-1.5 font-bold text-white">
                      {row.reps} 次
                    </span>
                    <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                      {row.rpe}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                      row.done
                        ? 'bg-[#CCFF00] text-black'
                        : 'border border-white/12 text-neutral-400'
                    }`}
                  >
                    {row.done ? (
                      <>
                        <Check className="h-3 w-3 stroke-[3]" />
                        <span>已完成</span>
                      </>
                    ) : (
                      <span>点按打卡</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }

  const { fatigue, next_day, exercise_targets } = data.preview;
  const showRestDayView =
    data.preview.is_today_rest_day && !overrideRestDay && selectedDayIndex == null;
  const todayFormatted = data.preview.today_date
    ? `${Number(data.preview.today_date.slice(5, 7))}月${Number(data.preview.today_date.slice(8, 10))}日 ${data.preview.today_weekday_label}`
    : '';
  const readinessPct = fatigue.light === 'green' ? 92 : fatigue.light === 'yellow' ? 62 : 28;
  const readinessColor =
    fatigue.light === 'green'
      ? 'text-emerald-400'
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

      {/* Rest Day View: Free-select workout hub instead of a locked dead-end */}
      {showRestDayView ? (
        <div className="space-y-4">
          <section className="apple-card p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {todayFormatted && (
                    <span className="text-xs font-bold text-neutral-400">{todayFormatted}</span>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-0.5 text-xs font-bold text-emerald-400">
                    计划休息日
                  </span>
                </div>
                <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                  今天原本休息，也可以随时加练
                </h2>
                <p className="max-w-xl text-xs leading-relaxed text-neutral-400 sm:text-sm">
                  如果今天精力充沛，可以直接提前开始下一练，或任选下方一个训练日开练；练完系统会自动顺延节奏。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideRestDay(true)}
                className="volt-btn shrink-0 rounded-full px-6 py-3 text-xs font-black transition active:scale-95 sm:text-sm"
              >
                提前开始下一练 →
              </button>
            </div>

            {data.preview.available_days && data.preview.available_days.length > 0 && (
              <div className="mt-5 border-t border-white/[0.08] pt-4">
                <div className="mb-2.5 text-[11px] font-bold text-neutral-500">
                  或任选一个训练日开练
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.preview.available_days.map((d) => (
                    <button
                      key={d.day_index}
                      type="button"
                      onClick={() => {
                        setOverrideRestDay(true);
                        setSelectedDayIndex(d.day_index);
                        loadToday(d.day_index);
                      }}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left transition hover:bg-white/[0.06] active:scale-[0.99]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">{d.day_label}</div>
                        <div className="mt-0.5 truncate text-[11px] text-neutral-400">
                          {d.focus}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-3.5 text-xs text-neutral-400">
              {onGoToSummary && (
                <button
                  type="button"
                  onClick={onGoToSummary}
                  className="inline-flex items-center gap-1 font-semibold text-neutral-200 hover:text-[#CCFF00]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>回摘要记晨间状态</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'rest_day' })}
                className="inline-flex items-center gap-1 font-semibold text-neutral-200 hover:text-[#CCFF00]"
              >
                <span>查看休息日饮食</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        </div>
      ) : (
        <>
      {data.preview.is_today_rest_day && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-xs">
          <span className="font-semibold text-neutral-300">
            今天原本是休息日 · 正在进行提前加练
          </span>
          <button
            type="button"
            onClick={() => {
              setOverrideRestDay(false);
              setSelectedDayIndex(undefined);
              loadToday(undefined);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-[11px] font-bold text-white transition hover:bg-white/10"
          >
            <ChevronLeft className="h-3 w-3" />
            <span>返回选练</span>
          </button>
        </div>
      )}

      {/* Minimal Today Summary Header */}
      <section className="apple-card overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {todayFormatted && (
                <span className="text-xs font-bold text-neutral-300">{todayFormatted}</span>
              )}
              {data.preview.today_completed && (
                <span className="rounded-full bg-[#CCFF00]/15 px-2 py-0.5 text-[10px] font-bold text-[#CCFF00]">
                  今日已打卡
                </span>
              )}
              <span className={`text-xs font-semibold ${readinessColor}`}>
                ● {fatigue.headline}
              </span>
              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-400 transition hover:text-white"
              >
                <HelpCircle className="h-3 w-3 text-[#CCFF00]" />
                <span>新手指南</span>
              </button>
            </div>

            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                {next_day?.day_label}
              </h1>
              <p className="mt-1 text-xs text-neutral-400">{next_day?.focus}</p>
            </div>

            {data.preview.available_days && data.preview.available_days.length > 1 && (
              <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pt-0.5">
                <span className="shrink-0 text-[11px] font-medium text-neutral-500">切换：</span>
                {data.preview.available_days.map((d) => {
                  const isCurrent = d.day_index === next_day?.day_index;
                  return (
                    <button
                      key={d.day_index}
                      type="button"
                      onClick={() => {
                        if (isCurrent) return;
                        setSelectedDayIndex(d.day_index);
                        loadToday(d.day_index);
                      }}
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        isCurrent
                          ? 'bg-white text-black'
                          : 'border border-white/10 bg-white/[0.03] text-neutral-400 hover:text-white'
                      }`}
                    >
                      {d.day_label.split('（')[0]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 pt-1 tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-neutral-500">已完成组数</div>
                <div className="text-xl font-black text-white">
                  {liveStats.doneSets}
                  <span className="text-sm font-semibold text-neutral-500">
                    /{liveStats.totalSets}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-neutral-500">今日容量</div>
                <div className="text-xl font-black text-white">
                  {liveStats.tonnage}
                  <span className="ml-0.5 text-xs font-medium text-neutral-500">kg</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-neutral-500">恢复状态</div>
                <div className="text-xl font-black text-white">
                  {readinessPct}
                  <span className="text-xs font-medium text-neutral-500">%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="hidden items-center sm:flex">
            <ActivityRings
              workoutPct={liveStats.pct}
              nutritionPct={data.nutrition_plan ? 82 : 20}
              readinessPct={readinessPct}
              size={96}
            />
          </div>
        </div>

        {/* Compact Prominent Daily Check-in & Nutrition Strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.07] pt-3.5 text-xs">
          <button
            type="button"
            onClick={() => setCheckinOpen(true)}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left transition hover:border-[#CCFF00]/40 hover:bg-white/[0.06] active:scale-[0.99]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-400">
                <Activity className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <span>晨起状态</span>
                  {dailySavedMsg && (
                    <span className="rounded-full bg-[#CCFF00]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#CCFF00]">
                      {dailySavedMsg}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-neutral-400 tabular-nums">
                  {weightKg || sleepHours || morningHr
                    ? [
                        weightKg ? `体重 ${weightKg}kg` : null,
                        sleepHours ? `睡眠 ${sleepHours}h` : null,
                        morningHr ? `晨脉 ${morningHr}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : '记录体重、睡眠与晨脉，评估今日恢复'}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#CCFF00]/15 px-2.5 py-1 text-[11px] font-bold text-[#CCFF00]">
              {dailySavedMsg ? '更新' : '打卡'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'training_day' })}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-neutral-300 transition hover:text-white tabular-nums"
          >
            <Flame className="h-3.5 w-3.5 text-[#FF9F0A]" />
            <span className="font-bold text-white">
              {data.nutrition_plan?.payload.training_day.calories_kcal ?? '--'}
            </span>
            <span className="text-[11px] text-neutral-400">kcal</span>
            <ChevronRight className="h-3.5 w-3.5 text-neutral-500" />
          </button>
        </div>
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
              <div className="text-[11px] font-bold text-neutral-400">组间休息</div>
              <div className="tabular-nums text-2xl font-black leading-none text-[#CCFF00]">
                {Math.floor(restSeconds / 60)}:{String(restSeconds % 60).padStart(2, '0')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => adjustRestTimer(-15)}
              className="rounded-full bg-[#2C2C2E] px-3 py-2 text-white hover:bg-white/20"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={() => adjustRestTimer(30)}
              className="rounded-full bg-[#2C2C2E] px-3 py-2 text-white hover:bg-white/20"
            >
              +30s
            </button>
            <button
              type="button"
              onClick={() => startRestTimer(0)}
              className="volt-btn rounded-full px-4 py-2"
            >
              跳过
            </button>
          </div>
        </div>
      )}

      {/* Warmup Activation Block */}
      {next_day && next_day.warmups.length > 0 && (
        <section className="apple-card p-4 sm:p-5">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-neutral-300">
            <Zap className="h-3.5 w-3.5 text-[#FF9F0A]" />
            <span>练前热身</span>
          </div>
          <div className="space-y-2">
            {next_day.warmups.map((w, idx) => (
              <label
                key={idx}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-sm"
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

      {/* Exercise Cards (Horizontal Swipe Carousel) */}
      {next_day && (
        <section className="min-w-0 max-w-full space-y-3">
          {/* Top Exercise Stepper Strip + Prev/Next Controls */}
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
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'bg-[#CCFF00] text-black'
                        : allDone
                          ? 'border border-[#CCFF00]/35 bg-[#CCFF00]/10 text-[#CCFF00]'
                          : 'border border-white/10 bg-white/[0.04] text-neutral-400 hover:text-white'
                    }`}
                  >
                    <span className="tabular-nums">0{idx + 1}</span>
                    <span className="max-w-[7em] truncate">{ex.name.split('（')[0]}</span>
                    {allDone && <Check className="h-3 w-3 stroke-[3]" />}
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
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-neutral-300 transition hover:text-white disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[2.4rem] text-center text-xs font-bold tabular-nums text-neutral-400">
                {activeExIdx + 1}/{next_day.exercises.length}
              </span>
              <button
                type="button"
                disabled={activeExIdx >= next_day.exercises.length - 1}
                onClick={() =>
                  scrollToExercise(Math.min(next_day.exercises.length - 1, activeExIdx + 1))
                }
                aria-label="下一个动作"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-neutral-300 transition hover:text-white disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Horizontal Scroll-Snap Carousel */}
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
          >
            {next_day.exercises.map((ex, exIdx) => {
              const target = exercise_targets[ex.exercise_key];
              const rows = setsByEx[ex.exercise_key] ?? [];
              const completedInEx = rows.filter((r) => r.done).length;
              const isAllDone = completedInEx === rows.length && rows.length > 0;
              const exTonnage = Math.round(
                rows.reduce((acc, r) => {
                  const w = Number(r.weight_kg);
                  const reps = Number(r.reps);
                  return r.done && Number.isFinite(w) && Number.isFinite(reps)
                    ? acc + w * reps
                    : acc;
                }, 0),
              );

              return (
                <div key={ex.exercise_key} className="w-full min-w-0 shrink-0 snap-center px-0.5">
                  <div className="apple-card overflow-hidden p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-xs font-black tracking-widest text-[#CCFF00] tabular-nums">
                            0{exIdx + 1}
                          </span>
                          <h3 className="break-words text-base font-extrabold tracking-tight text-white sm:text-lg">
                            {ex.name}
                          </h3>
                          <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                            {ex.target_muscle}
                          </span>
                          {isAllDone && (
                            <span className="shrink-0 rounded-full bg-[#CCFF00] px-2.5 py-0.5 text-[10px] font-black text-black">
                              已完成
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-neutral-400 tabular-nums">
                          <span>
                            {completedInEx}/{rows.length} 组 · 目标 {ex.rep_range} 次 · 间歇{' '}
                            {ex.rest_sec}s
                          </span>
                          {exTonnage > 0 && (
                            <span className="text-emerald-400">· 容量 {exTonnage} kg</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <VideoDemoBadge demo={ex.video_demo} compact />
                        {ex.alternatives && ex.alternatives.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSwapTargetEx(ex.exercise_key)}
                            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-bold text-neutral-200 transition hover:border-[#CCFF00] hover:text-[#CCFF00] active:scale-95"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            <span>换平替</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTroubleshoot(ex.name)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#FA114F]/15 px-3 py-1.5 text-xs font-bold text-[#FA114F] transition hover:bg-[#FA114F] hover:text-white active:scale-95"
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          <span>痛感/排障</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {ex.cues.map((cue, i) => (
                        <span
                          key={i}
                          className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[11px] text-neutral-300"
                        >
                          {cue}
                        </span>
                      ))}
                    </div>

                    {target ? (
                      <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-xs text-neutral-200">
                        <span className="font-bold text-[#CCFF00]">教练目标：</span>
                        {target.today_suggestion}
                      </div>
                    ) : (
                      <div className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-xs text-neutral-300">
                        <span className="font-bold text-[#CCFF00]">首次试重建议：</span>
                        先用空杆或最轻 2–3 片配重热身 1 组找发力感，选到「做完 {ex.rep_range}{' '}
                        次后还能再标准做 2 次」的重量作为正式重量。点右侧 ✓ 自动开启 {ex.rest_sec}s
                        倒计时。
                      </div>
                    )}

                    {/* Progressive One-Set-At-A-Time Set Logger */}
                    <div className="mt-4 space-y-2">
                      {(() => {
                        const allSkipped = rows.length > 0 && rows.every((r) => r.skipped);
                        if (allSkipped) {
                          return (
                            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-xs">
                              <span className="text-neutral-400">已跳过本动作</span>
                              <button
                                type="button"
                                onClick={() => restoreSkippedExercise(ex.exercise_key)}
                                className="font-bold text-[#CCFF00] hover:underline"
                              >
                                恢复练习
                              </button>
                            </div>
                          );
                        }
                        const firstPendingIdx = rows.findIndex((r) => !r.done && !r.skipped);
                        const activeSetIdx =
                          editingSetKey && editingSetKey.startsWith(`${ex.exercise_key}:`)
                            ? Number(editingSetKey.split(':')[1])
                            : firstPendingIdx;
                        const remainingAfterActive = rows.filter(
                          (r, i) => !r.done && !r.skipped && i !== activeSetIdx,
                        ).length;

                        return (
                          <>
                            {rows.map((row, rIdx) => {
                              const isExpanded = rIdx === activeSetIdx;
                              const isResolved = row.done || row.skipped;

                              // Hide future unstarted sets until previous set is done/skipped
                              if (!isExpanded && !isResolved) return null;

                              // Compact 1-line summary for completed or skipped sets
                              if (!isExpanded && isResolved) {
                                const rpeLabel =
                                  RPE_OPTIONS.find((o) => o.val === row.rpe)?.label ?? row.rpe;
                                return (
                                  <button
                                    key={rIdx}
                                    type="button"
                                    onClick={() =>
                                      setEditingSetKey(`${ex.exercise_key}:${rIdx}`)
                                    }
                                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                                      row.skipped
                                        ? 'border-white/[0.06] bg-white/[0.01] text-neutral-500'
                                        : 'border-[#CCFF00]/25 bg-[#CCFF00]/[0.05] text-neutral-200'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                                      <span
                                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                                          row.skipped
                                            ? 'bg-white/10 text-neutral-400'
                                            : 'bg-[#CCFF00] text-black'
                                        }`}
                                      >
                                        {row.skipped ? '—' : '✓'}
                                      </span>
                                      <span className="font-bold">第 {rIdx + 1} 组</span>
                                      {row.skipped ? (
                                        <span className="text-neutral-500">已跳过</span>
                                      ) : (
                                        <>
                                          <span className="font-extrabold text-white">
                                            {row.weight_kg || '0'} kg × {row.reps || '0'} 次
                                          </span>
                                          <span className="text-neutral-400">· {rpeLabel}</span>
                                          {row.pain_flag && (
                                            <span className="font-bold text-[#FA114F]">⚠ 不适</span>
                                          )}
                                        </>
                                      )}
                                    </div>
                                    <span className="shrink-0 text-[11px] text-neutral-500">
                                      修改
                                    </span>
                                  </button>
                                );
                              }

                              // Single Expanded Active Set Card
                              return (
                                <div
                                  key={rIdx}
                                  className="rounded-2xl border border-[#CCFF00]/35 bg-white/[0.03] p-3.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-black text-[#CCFF00] tabular-nums">
                                        正在练 · 第 {rIdx + 1} / {rows.length} 组
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSetRow(ex.exercise_key, rIdx, {
                                            pain_flag: !row.pain_flag,
                                          })
                                        }
                                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                                          row.pain_flag
                                            ? 'bg-[#FA114F] text-white'
                                            : 'border border-white/10 text-neutral-500 hover:text-neutral-200'
                                        }`}
                                      >
                                        {row.pain_flag ? '⚠ 有痛感' : '标记不适'}
                                      </button>
                                      {rows.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingSetKey(null);
                                            removeSetRow(ex.exercise_key, rIdx);
                                          }}
                                          aria-label="删除本组"
                                          title="删除本组"
                                          className="flex h-6 w-6 items-center justify-center rounded-full text-neutral-500 transition hover:bg-white/10 hover:text-[#FA114F]"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                                    {/* Weight Stepper */}
                                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-2 py-1.5">
                                      <span className="pl-2 text-[11px] font-bold text-neutral-400">
                                        重量 kg
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              weight_kg: stepNumberValue(row.weight_kg, -2.5, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:bg-white/10"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <input
                                          type="number"
                                          inputMode="decimal"
                                          step="0.5"
                                          value={row.weight_kg}
                                          onChange={(e) =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              weight_kg: e.target.value,
                                            })
                                          }
                                          placeholder="0"
                                          className="h-8 w-16 bg-transparent text-center text-base font-extrabold text-white tabular-nums outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              weight_kg: stepNumberValue(row.weight_kg, 2.5, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:bg-white/10"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Reps Stepper */}
                                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-2 py-1.5">
                                      <span className="pl-2 text-[11px] font-bold text-neutral-400">
                                        次数
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              reps: stepNumberValue(row.reps, -1, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:bg-white/10"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <input
                                          type="number"
                                          inputMode="numeric"
                                          value={row.reps}
                                          onChange={(e) =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              reps: e.target.value,
                                            })
                                          }
                                          placeholder="0"
                                          className="h-8 w-14 bg-transparent text-center text-base font-extrabold text-white tabular-nums outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              reps: stepNumberValue(row.reps, 1, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:bg-white/10"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Intuitive 4-level RPE Pills */}
                                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setGlossaryOpen(true)}
                                      className="inline-flex items-center gap-1 pr-1 text-[11px] font-semibold text-neutral-400 hover:text-[#CCFF00]"
                                    >
                                      <span>体感</span>
                                      <HelpCircle className="h-3 w-3" />
                                    </button>
                                    {RPE_OPTIONS.map((opt) => {
                                      const active = row.rpe === opt.val;
                                      return (
                                        <button
                                          key={opt.val}
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, { rpe: opt.val })
                                          }
                                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                                            active
                                              ? 'bg-[#CCFF00] text-black'
                                              : 'border border-white/10 text-neutral-400 hover:text-white'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* Primary Actions: Skip Exercise or Complete Set */}
                                  <div className="mt-3.5 grid grid-cols-3 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => skipWholeExercise(ex.exercise_key)}
                                      className="rounded-full border border-white/12 py-2.5 text-xs font-bold text-neutral-400 transition hover:bg-white/10 hover:text-white"
                                    >
                                      跳过
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSetRow(
                                          ex.exercise_key,
                                          rIdx,
                                          { done: true, skipped: false },
                                          ex.rest_sec,
                                        )
                                      }
                                      className="volt-btn col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-black transition active:scale-95"
                                    >
                                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                                      <span>完成第 {rIdx + 1} 组</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                              <div className="flex items-center gap-3">
                                {remainingAfterActive > 0 && (
                                  <span className="text-neutral-500 tabular-nums">
                                    后面还有 {remainingAfterActive} 组
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => addSetRow(ex.exercise_key)}
                                  className="inline-flex items-center gap-1 font-bold text-neutral-400 hover:text-[#CCFF00]"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>追加一组</span>
                                </button>
                              </div>
                              {exIdx < next_day.exercises.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => scrollToExercise(exIdx + 1)}
                                  className="inline-flex items-center gap-1 font-bold text-[#CCFF00] hover:underline"
                                >
                                  <span>下一个动作</span>
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile Compact Swipe Pagination Dots */}
          {next_day.exercises.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 sm:hidden">
              {next_day.exercises.map((ex, idx) => (
                <button
                  key={ex.exercise_key}
                  type="button"
                  aria-label={`切换到第 ${idx + 1} 个动作`}
                  onClick={() => scrollToExercise(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    activeExIdx === idx ? 'w-5 bg-[#CCFF00]' : 'w-1.5 bg-white/20'
                  }`}
                />
              ))}
            </div>
          )}

          <button
            onClick={requestFinishWorkout}
            disabled={submitting}
            className="volt-btn w-full rounded-full py-4 text-base shadow-2xl shadow-[#CCFF00]/20 transition active:scale-[0.98] disabled:opacity-50"
          >
            {submitting
              ? '正在核算容量与 1RM PR...'
              : `完成本次训练 · ${liveStats.doneSets} 组 · ${liveStats.tonnage} KG`}
          </button>
        </section>
      )}
        </>
      )}

      {/* Morning Readiness Check-in Bottom Sheet / Modal */}
      {checkinOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setCheckinOpen(false)}
        >
          <form
            onSubmit={handleSaveDailyLog}
            onClick={(e) => e.stopPropagation()}
            className="apple-card w-full max-w-md rounded-b-none p-6 shadow-2xl sm:rounded-[28px]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-400">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">今日晨起状态</h3>
                  <p className="text-[11px] text-neutral-400">
                    用于判断恢复状态与是否需要微调强度
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckinOpen(false)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Weight Stepper */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-neutral-300">
                  空腹体重 (kg)
                </label>
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setWeightKg(stepNumberValue(weightKg || '70', -0.1, 30))}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:bg-white/10"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="例如 70.5"
                    className="h-10 w-28 bg-transparent text-center text-2xl font-black text-white tabular-nums outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setWeightKg(stepNumberValue(weightKg || '70', 0.1, 30))}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 1-Tap Sleep Duration Pills */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-neutral-300">昨晚睡眠时长</span>
                  {sleepHours && (
                    <span className="font-bold text-[#CCFF00] tabular-nums">
                      {sleepHours} 小时
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {['5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9'].map((h) => {
                    const active = sleepHours === h;
                    return (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setSleepHours(h)}
                        className={`rounded-xl py-2 text-xs font-bold tabular-nums transition ${
                          active
                            ? 'bg-[#CCFF00] text-black'
                            : 'border border-white/10 bg-white/[0.03] text-neutral-300 hover:text-white'
                        }`}
                      >
                        {h}h
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Morning HR & Optional Grip */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-neutral-300">
                    自然醒晨脉 (次/分)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={morningHr}
                    onChange={(e) => setMorningHr(e.target.value)}
                    placeholder="选填，如 58"
                    className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-neutral-300">
                    晨起握力 (kg)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    value={gripKg}
                    onChange={(e) => setGripKg(e.target.value)}
                    placeholder="选填"
                    className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={dailySaving}
              className="volt-btn mt-6 w-full rounded-full py-3.5 text-sm font-black disabled:opacity-50"
            >
              {dailySaving ? '保存中...' : '同步今日状态'}
            </button>
          </form>
        </div>
      )}

      {/* Finish Workout Confirm Modal */}
      {finishConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setFinishConfirmOpen(false)}
        >
          <div
            className="apple-card w-full max-w-sm p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-white">确认提交本次训练？</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-center text-xs tabular-nums">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] py-3">
                <div className="text-neutral-400">已记录有效组</div>
                <div className="mt-1 text-lg font-black text-white">
                  {buildValidFlatSets().length} 组
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] py-3">
                <div className="text-neutral-400">有效容量</div>
                <div className="mt-1 text-lg font-black text-[#CCFF00]">
                  {liveStats.tonnage} kg
                </div>
              </div>
            </div>
            {liveStats.doneSets < liveStats.totalSets && (
              <p className="mt-3 rounded-xl border border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.08] px-3.5 py-2 text-xs text-[#FF9F0A]">
                当前还有 {liveStats.totalSets - liveStats.doneSets} 组未标记完成，提交后将自动进入下一循环日。
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFinishConfirmOpen(false)}
                className="rounded-full border border-white/15 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                继续训练
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmFinishWorkout}
                className="volt-btn rounded-full py-2.5 text-xs font-black disabled:opacity-50"
              >
                {submitting ? '提交中...' : '确认提交'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Swap Modal */}
      {swapTargetEx && next_day && (() => {
        const targetEx = next_day.exercises.find((e) => e.exercise_key === swapTargetEx);
        if (!targetEx) return null;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
            onClick={() => setSwapTargetEx(null)}
          >
            <div
              className="apple-card flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-base font-extrabold text-white">
                    <ArrowLeftRight className="h-4 w-4 text-[#CCFF00]" />
                    <span className="truncate">替换动作 · {targetEx.name}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-400">
                    器械排队或家里没有时，选择同部位平替动作
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSwapTargetEx(null)}
                  aria-label="关闭"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="subtle-scroll flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
                {(targetEx.alternatives ?? []).map((alt) => (
                  <div
                    key={alt.name}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-white">{alt.name}</div>
                        <div className="mt-1 text-xs text-neutral-400">{alt.reason}</div>
                      </div>
                      <button
                        type="button"
                        disabled={swapping}
                        onClick={() => handleSwapExercise(targetEx.exercise_key, alt.name)}
                        className="volt-btn shrink-0 rounded-full px-4 py-1.5 text-xs font-black disabled:opacity-50"
                      >
                        {swapping ? '切换中...' : '使用此平替'}
                      </button>
                    </div>
                    {alt.video_demo && (
                      <div className="mt-3">
                        <VideoDemoBadge demo={alt.video_demo} compact />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Troubleshooting Sheet */}
      {troubleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setTroubleTarget(null)}
        >
          <div
            className="apple-card flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-[#FA114F]">
                <AlertTriangle className="h-5 w-5" />
                <span>痛感排障 · {troubleTarget}</span>
              </div>
              <button
                type="button"
                onClick={() => setTroubleTarget(null)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-neutral-300 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
              {troubleLoading ? (
                <div className="py-10 text-center text-sm text-neutral-400">
                  正在检索康复诊断卡与安全替代动作...
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <div className="mb-2 text-xs font-bold text-[#FA114F]">
                      诊断与纠偏（安全优先）
                    </div>
                    <div className="space-y-2.5">
                      {troubleData?.diagnoses.map((d) => (
                        <div
                          key={d.card_id}
                          className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4"
                        >
                          <div className="font-bold text-white">{d.title}</div>
                          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                            {d.summary}
                          </p>
                          <div className="mt-3">
                            <VideoDemoBadge demo={d.video_demo} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 text-xs font-bold text-[#CCFF00]">同部位安全替代动作</div>
                    <div className="space-y-2.5">
                      {troubleData?.alternatives.map((a) => (
                        <div
                          key={a.card_id}
                          className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4"
                        >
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
        </div>
      )}

      {/* Beginner Guide & Glossary Modal */}
      {glossaryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setGlossaryOpen(false)}
        >
          <div
            className="apple-card flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-white">
                <HelpCircle className="h-5 w-5 text-[#CCFF00]" />
                <span>新手指南与术语速查</span>
              </div>
              <button
                type="button"
                onClick={() => setGlossaryOpen(false)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-neutral-300 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
              <div className="mb-4 rounded-2xl border border-[#CCFF00]/25 bg-[#CCFF00]/[0.08] p-3.5 text-xs leading-relaxed text-neutral-200">
                <strong className="text-[#CCFF00]">打卡小技巧：</strong>
                每做完一组，填好重量和次数后点击右侧 <strong>完成本组</strong>
                ，系统会自动帮你带入下一组重量，并按该动作的推荐时间开启
                <strong> 组间休息倒计时</strong>（到点嘀声提醒）。关节出现刺痛时请立刻停组并点「痛感/排障」。
              </div>

              <div className="space-y-2.5">
                {BEGINNER_GLOSSARY.map((item) => (
                  <div
                    key={item.term}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-xs"
                  >
                    <div className="font-bold text-[#CCFF00]">{item.term}</div>
                    <p className="mt-1 leading-relaxed text-neutral-300">{item.plain}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
