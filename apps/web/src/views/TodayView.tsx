import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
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
  Timer,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { ChallengeCardioCard } from '../components/ChallengeCardioCard';
import { ActivityRings } from '../components/ActivityRings';
import { FeatureList } from '../components/FeatureList';
import { ModalOverlay } from '../components/ModalOverlay';
import { toLocalIsoDate } from '../local/progress';
import { validateWorkoutSet } from '../local/workoutSet';
import { showToast } from '../components/Toast';
import { VideoDemoBadge } from '../components/VideoDemoBadge';
import { parseRestPreset, WorkoutRestDock, WorkoutRestSettings } from '../components/WorkoutRestTimer';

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

const quickActionClass = 'flex min-h-14 min-w-0 items-center gap-2 rounded-2xl border border-contrast/10 bg-contrast/[0.03] px-2.5 text-left text-xs transition hover:bg-contrast/[0.06] active:scale-[0.99] sm:px-3.5';

export function TodayView({ userId, hasProfile, visible, trainingDataRevision, intent, onGoToProfile, onGoToChallenge, onGoToMorningLogs, onGoToPlans }: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getToday>> | null>(null);
  const [workoutSelection, setWorkoutSelection] = useState<{ dayIndex?: number; planId?: string }>({});
  const loadRequest = useRef(0);
  const [overrideRestDay, setOverrideRestDay] = useState(false);
  const [checkedWarmups, setCheckedWarmups] = useState<Record<number, boolean>>({});
  const [setsByEx, setSetsByEx] = useState<Record<string, LoggedSetRow[]>>({});
  const restPresetKey = `apexcoach_rest_preset_${userId}`;
  const [restPreset, setRestPreset] = useState<number | null>(() => {
    try {
      return parseRestPreset(localStorage.getItem(restPresetKey));
    } catch {
      return null;
    }
  });
  const [restSettingsOpen, setRestSettingsOpen] = useState(false);
  const [restSeconds, setRestSeconds] = useState<number>(0);
  const [restTotal, setRestTotal] = useState<number>(90);
  const [restEndAt, setRestEndAt] = useState<number | null>(null);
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
    if (!restEndAt) return;
    const now = Date.now();
    const end = restEndAt + deltaSec * 1000;
    if (end <= now) {
      startRestTimer(0);
      return;
    }
    const remaining = Math.ceil((end - now) / 1000);
    setRestSeconds(remaining);
    setRestTotal((total) => Math.max(total, remaining));
    setRestEndAt(end);
  }

  function saveRestPreset(seconds: number | null) {
    setRestPreset(seconds);
    setRestSettingsOpen(false);
    try {
      if (seconds === null) localStorage.removeItem(restPresetKey);
      else localStorage.setItem(restPresetKey, String(seconds));
    } catch {
      showToast('休息时长已应用，本机保存失败', 'info');
    }
  }

  async function loadToday(selection = workoutSelection) {
    const request = ++loadRequest.current;
    setLoading(true);
    try {
      const res = await api.getToday(userId, selection.dayIndex, selection.planId);
      if (request !== loadRequest.current) return;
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
                    init[key] = parsed.setsByEx[key]!.map((row) => (
                      row.done && !validateWorkoutSet(row).valid ? { ...row, done: false } : row
                    ));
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
    } catch (err) {
      if (request === loadRequest.current) showToast(err instanceof Error ? err.message : '加载今日训练失败，请稍后重试', 'error');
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
    void api.getToday(userId, workoutSelection.dayIndex, workoutSelection.planId).then((updated) => {
      if (active && request === loadRequest.current) setData(updated);
    }).catch(() => {});
    return () => { active = false; };
  }, [trainingDataRevision, workoutSelection, userId]);

  function chooseWorkout(planId: string, dayIndex: number) {
    if (data?.preview.plan_id === planId && data.preview.next_day?.day_index === dayIndex && !data.preview.is_today_rest_day) return;
    const selection = { planId, dayIndex };
    setWorkoutSelection(selection);
    setEditingSetKey(null);
    setInvalidSetKey(null);
    void loadToday(selection);
  }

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

  function updateSetRow(exKey: string, idx: number, patch: Partial<LoggedSetRow>, restSec?: number) {
    if (patch.done) {
      if (restEndAt !== null && Date.now() < restEndAt) return;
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
      return { ...prev, [exKey]: rows };
    });
    if (patch.done && restSec !== undefined) {
      startRestTimer(restPreset ?? restSec);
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
    if (restEndAt !== null && Date.now() < restEndAt) return null;
    const exercises = data?.preview.next_day?.exercises ?? [];
    for (const [exIdx, exercise] of exercises.entries()) {
      const invalidIdx = (setsByEx[exercise.exercise_key] ?? []).findIndex((row) =>
        row.done && !row.skipped && !validateWorkoutSet(row).valid,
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
      const draftKey = getDraftStorageKey(data.preview.plan_id, data.preview.next_day.day_index);
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      setFinishConfirmOpen(false);
      startRestTimer(0);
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
        <div className="h-44 animate-pulse rounded-[28px] bg-raised" />
        <div className="h-56 animate-pulse rounded-[24px] bg-raised" />
      </div>
    );
  }

  const cardioCard = data?.preview.today_cardio && (
    <ChallengeCardioCard cardio={data.preview.today_cardio} onOpen={onGoToChallenge} />
  );
  if (!data?.preview.has_active_plan) {
    return (
      <div className="space-y-4">
        {cardioCard}
        <section className="apple-card mx-auto max-w-2xl p-5 sm:p-6">
          <h2 className="text-xl font-black tracking-tight text-fg">{cardioCard ? '添加力量训练' : '跟着计划练'}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            {hasProfile ? '启用课表后，这里会显示当天要练的动作和每组安排。' : '建好档案后，这里会显示当天要练的动作和每组安排。'}
          </p>
          {!cardioCard && <div className="mt-2">
            <FeatureList
              features={[
                { icon: Dumbbell, title: '记录重量与次数', description: '一组一组记，下次练同一个动作时能对照上次的记录。' },
                { icon: Activity, title: '组间休息计时', description: '完成一组后自动倒计时，帮你掌握训练节奏。' },
                { icon: ArrowLeftRight, title: '更换动作', description: '遇到器械被占，或今天做不了某个动作，可以查看替代动作。' },
              ]}
            />
          </div>}
          <button
            type="button"
            onClick={onGoToProfile}
            className="volt-btn mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-black"
          >
            {hasProfile ? '查看训练档案' : '创建训练档案'}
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
  const readinessPct = fatigue.light === 'green' ? 92 : fatigue.light === 'yellow' ? 62 : 28;
  const readinessColor =
    fatigue.light === 'green'
      ? 'text-success'
      : fatigue.light === 'yellow'
        ? 'text-warning'
        : 'text-danger';

  const showRestDock = !showRestDayView && restSeconds > 0;

  return (
    <div className={`space-y-6 ${showRestDock ? 'pb-16' : ''}`}>
      {cardioCard}
      {/* Post-Workout PR Celebration */}
      {feedback && (
        <div className="rounded-[24px] border border-accent/40 bg-[#CCFF00]/10 p-5">
          <div className="flex items-center gap-3 text-base font-black text-accent">
            <Trophy className="h-5 w-5 shrink-0" />
            <span>{feedback.summary_message}</span>
          </div>
          {feedback.pain_alerts.length > 0 && (
            <div className="mt-2 space-y-1 text-xs text-warning">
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
                    <span className="text-xs font-bold text-muted">{todayFormatted}</span>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-0.5 text-xs font-bold text-success">
                    {cardioCard ? '力量休息日' : '计划休息日'}
                  </span>
                </div>
                <h2 className="text-xl font-black tracking-tight text-fg sm:text-2xl">
                  今天原本休息，也可以随时加练
                </h2>
                <p className="max-w-xl text-xs leading-relaxed text-muted sm:text-sm">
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
              <div className="mt-5 border-t border-contrast/[0.08] pt-4">
                <div className="mb-2.5 text-[11px] font-bold text-faint">
                  或任选一个训练日开练
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.preview.available_days.map((d) => (
                    <button
                      key={`${d.plan_id}:${d.day_index}`}
                      type="button"
                      onClick={() => {
                        setOverrideRestDay(true);
                        chooseWorkout(d.plan_id, d.day_index);
                      }}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-3 text-left transition hover:bg-contrast/[0.06] active:scale-[0.99]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-fg">{multipleRoutines ? `${d.plan_title} · ${d.day_label}` : d.day_label}</div>
                        <div className="mt-0.5 truncate text-[11px] text-muted">
                          {d.focus}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-contrast/[0.06] pt-3.5 text-xs text-muted">
              {onGoToMorningLogs && (
                <button
                  type="button"
                  onClick={onGoToMorningLogs}
                  className="inline-flex items-center gap-1 font-semibold text-secondary hover:text-accent"
                >
                  <span>查看晨起记录</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'rest_day' })}
                className="inline-flex items-center gap-1 font-semibold text-secondary hover:text-accent"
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
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-2.5 text-xs">
          <span className="font-semibold text-subtle">
            今天原本是休息日 · 正在进行提前加练
          </span>
          <button
            type="button"
            onClick={() => {
              setOverrideRestDay(false);
              setWorkoutSelection({});
              void loadToday({});
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-contrast/12 bg-contrast/[0.05] px-3 py-1 text-[11px] font-bold text-fg transition hover:bg-contrast/10"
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
                <span className="text-xs font-bold text-subtle">{todayFormatted}</span>
              )}
              {data.preview.today_completed && (
                <span className="rounded-full bg-[#CCFF00]/15 px-2 py-0.5 text-[10px] font-bold text-accent">
                  今日已打卡
                </span>
              )}
              <span className={`text-xs font-semibold ${readinessColor}`}>
                ● {fatigue.headline}
              </span>
              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-contrast/10 px-2.5 py-0.5 text-[11px] font-semibold text-muted transition hover:text-fg"
              >
                <HelpCircle className="h-3 w-3 text-accent" />
                <span>新手指南</span>
              </button>
            </div>

            <div>
              {multipleRoutines && <p className="text-xs font-bold text-accent">{data.preview.plan_title}</p>}
              <h1 className="text-xl font-black tracking-tight text-fg sm:text-2xl">
                {next_day?.day_label}
              </h1>
              <p className="mt-1 text-xs text-muted">{next_day?.focus}</p>
            </div>

            {data.preview.today_workouts.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-muted">今天排了 {data.preview.today_workouts.length} 套</p>
                <div className="flex flex-wrap gap-2">
                  {data.preview.today_workouts.map((workout) => (
                    <button key={workout.plan_id} type="button"
                      aria-pressed={workout.plan_id === data.preview.plan_id && workout.day_index === next_day?.day_index}
                      onClick={() => chooseWorkout(workout.plan_id, workout.day_index)}
                      className="min-h-10 rounded-xl border border-contrast/15 px-2.5 text-left text-xs font-semibold text-fg aria-pressed:border-accent">
                      {workout.plan_title}{workout.completed ? ' · 已练' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {data.preview.available_days && data.preview.available_days.length > 1 && (
              <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto pt-0.5">
                <span className="shrink-0 text-[11px] font-medium text-faint">{multipleRoutines ? '切换训练' : '切换：'}</span>
                {data.preview.available_days.map((d) => {
                  const isCurrent = d.plan_id === data.preview.plan_id && d.day_index === next_day?.day_index;
                  return (
                    <button
                      key={`${d.plan_id}:${d.day_index}`}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => chooseWorkout(d.plan_id, d.day_index)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        isCurrent
                          ? 'bg-fg text-canvas'
                          : 'border border-contrast/10 bg-contrast/[0.03] text-muted hover:text-fg'
                      }`}
                    >
                      {multipleRoutines ? `${d.plan_title} · ` : ''}{d.day_label.split('（')[0]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 pt-1 tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-faint">已完成组数</div>
                <div className="text-xl font-black text-fg">
                  {liveStats.doneSets}
                  <span className="text-sm font-semibold text-faint">
                    /{liveStats.totalSets}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-faint">今日容量</div>
                <div className="text-xl font-black text-fg">
                  {liveStats.tonnage}
                  <span className="ml-0.5 text-xs font-medium text-faint">kg</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-faint">恢复状态</div>
                <div className="text-xl font-black text-fg">
                  {readinessPct}
                  <span className="text-xs font-medium text-faint">%</span>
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

        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-contrast/[0.07] pt-3.5">
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className={quickActionClass}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-success">
              <Activity className="size-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-fg">晨起状态</span>
              <span className={`mt-0.5 block text-[11px] ${todayLog ? 'text-success' : 'text-muted'}`}>
                {todayLog ? '已记录' : '待记录'}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onGoToPlans({ subTab: 'nutrition', macroMode: 'training_day' })}
            className={quickActionClass}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-warning">
              <Flame className="size-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-fg">热量参考</span>
              <span className="mt-0.5 block text-[11px] text-muted tabular-nums">
                {data.nutrition_plan?.payload.training_day.calories_kcal ?? '—'} kcal
              </span>
            </span>
          </button>
        </div>
      </section>

      {/* Warmup Activation Block */}
      {next_day && next_day.warmups.length > 0 && (
        <section className="apple-card p-4 sm:p-5">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-subtle">
            <Zap className="h-3.5 w-3.5 text-warning" />
            <span>练前热身</span>
          </div>
          <div className="space-y-2">
            {next_day.warmups.map((w, idx) => (
              <label
                key={idx}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] px-3.5 py-2.5 text-sm"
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
                    <div className="font-bold text-fg">
                      {w.name}{' '}
                      <span className="ml-1.5 text-xs font-semibold text-warning">
                        {w.prescription}
                      </span>
                    </div>
                    <div className="text-xs text-muted">{w.purpose}</div>
                  </div>
                </div>
                <VideoDemoBadge demo={w.video_demo} cardId={w.card_id} compact />
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Exercise Cards (Horizontal Swipe Carousel) */}
      {next_day && (
        <section className="min-w-0 max-w-full space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-fg">训练动作</h2>
            <button type="button" onClick={() => setRestSettingsOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-raised px-3 text-xs font-bold text-fg">
              <Timer className="size-4" aria-hidden="true" />
              组间休息 · {restPreset === null ? '按课表' : `${restPreset} 秒`}
            </button>
          </div>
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
                          ? 'border border-accent/35 bg-[#CCFF00]/10 text-accent'
                          : 'border border-contrast/10 bg-contrast/[0.04] text-muted hover:text-fg'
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
                className="flex h-8 w-8 items-center justify-center rounded-full border border-contrast/10 bg-contrast/[0.04] text-subtle transition hover:text-fg disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[2.4rem] text-center text-xs font-bold tabular-nums text-muted">
                {activeExIdx + 1}/{next_day.exercises.length}
              </span>
              <button
                type="button"
                disabled={activeExIdx >= next_day.exercises.length - 1}
                onClick={() =>
                  scrollToExercise(Math.min(next_day.exercises.length - 1, activeExIdx + 1))
                }
                aria-label="下一个动作"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-contrast/10 bg-contrast/[0.04] text-subtle transition hover:text-fg disabled:opacity-30"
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
                          <span className="text-xs font-black tracking-widest text-accent tabular-nums">
                            0{exIdx + 1}
                          </span>
                          <h3 className="break-words text-base font-extrabold tracking-tight text-fg sm:text-lg">
                            {ex.name}
                          </h3>
                          <span className="shrink-0 rounded-full border border-contrast/10 bg-contrast/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-subtle">
                            {ex.target_muscle}
                          </span>
                          {isAllDone && (
                            <span className="shrink-0 rounded-full bg-[#CCFF00] px-2.5 py-0.5 text-[10px] font-black text-black">
                              已完成
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-muted tabular-nums">
                          <span>
                            {completedInEx}/{rows.length} 组 · 目标 {ex.rep_range} 次 · 间歇{' '}
                            {restPreset ?? ex.rest_sec} 秒
                          </span>
                          {exTonnage > 0 && (
                            <span className="text-success">· 容量 {exTonnage} kg</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <VideoDemoBadge demo={ex.video_demo} cardId={ex.card_id} compact />
                        {ex.alternatives && ex.alternatives.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSwapTargetEx(ex.exercise_key)}
                            className="inline-flex items-center gap-1 rounded-full border border-contrast/12 bg-contrast/[0.04] px-3 py-1.5 text-xs font-bold text-secondary transition hover:border-accent hover:text-accent active:scale-95"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            <span>换平替</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTroubleshoot(ex.name)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#FA114F]/15 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-[#FA114F] hover:text-black active:scale-95"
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
                          className="rounded-full border border-contrast/[0.08] bg-contrast/[0.03] px-3 py-1 text-[11px] text-subtle"
                        >
                          {cue}
                        </span>
                      ))}
                    </div>

                    {target ? (
                      <div className="mt-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-2.5 text-xs text-secondary">
                        <span className="font-bold text-accent">教练目标：</span>
                        {target.today_suggestion}
                      </div>
                    ) : (
                      <div className="mt-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 py-2.5 text-xs text-subtle">
                        <span className="font-bold text-accent">首次试重建议：</span>
                        先用空杆或最轻 2–3 片配重热身 1 组找发力感，选到「做完 {ex.rep_range}{' '}
                        次后还能再标准做 2 次」的重量作为正式重量。点右侧 ✓ 自动开启 {restPreset ?? ex.rest_sec} 秒
                        倒计时。
                      </div>
                    )}

                    {/* Progressive One-Set-At-A-Time Set Logger */}
                    <div className="mt-4 space-y-2">
                      {(() => {
                        const allSkipped = rows.length > 0 && rows.every((r) => r.skipped);
                        if (allSkipped) {
                          return (
                            <div className="flex items-center justify-between rounded-xl border border-contrast/[0.08] bg-contrast/[0.02] px-4 py-3 text-xs">
                              <span className="text-muted">已跳过本动作</span>
                              <button
                                type="button"
                                onClick={() => restoreSkippedExercise(ex.exercise_key)}
                                className="font-bold text-accent hover:underline"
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
                              const values = invalidSetKey === `${ex.exercise_key}:${rIdx}` ? validateWorkoutSet(row) : undefined;
                              const error = values?.valid === false ? values : undefined;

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
                                        ? 'border-contrast/[0.06] bg-contrast/[0.01] text-faint'
                                        : 'border-accent/25 bg-[#CCFF00]/[0.05] text-secondary'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                                      <span
                                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                                          row.skipped
                                            ? 'bg-contrast/10 text-muted'
                                            : 'bg-[#CCFF00] text-black'
                                        }`}
                                      >
                                        {row.skipped ? '—' : '✓'}
                                      </span>
                                      <span className="font-bold">第 {rIdx + 1} 组</span>
                                      {row.skipped ? (
                                        <span className="text-faint">已跳过</span>
                                      ) : (
                                        <>
                                          <span className="font-extrabold text-fg">
                                            {row.weight_kg || '0'} kg × {row.reps || '0'} 次
                                          </span>
                                          <span className="text-muted">· {rpeLabel}</span>
                                          {row.pain_flag && (
                                            <span className="font-bold text-danger">⚠ 不适</span>
                                          )}
                                        </>
                                      )}
                                    </div>
                                    <span className="shrink-0 text-[11px] text-faint">
                                      修改
                                    </span>
                                  </button>
                                );
                              }

                              // Single Expanded Active Set Card
                              return (
                                <div
                                  key={rIdx}
                                  className="rounded-2xl border border-accent/35 bg-contrast/[0.03] p-3.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-black text-accent tabular-nums">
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
                                            ? 'bg-[#FA114F] text-black'
                                            : 'border border-contrast/10 text-faint hover:text-secondary'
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
                                          className="flex h-6 w-6 items-center justify-center rounded-full text-faint transition hover:bg-contrast/10 hover:text-danger"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                                    {/* Weight Stepper */}
                                    <div className="flex items-center justify-between rounded-xl border border-contrast/10 bg-contrast/[0.03] px-2 py-1.5">
                                      <span className="pl-2 text-[11px] font-bold text-muted">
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
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-contrast/10 text-subtle hover:bg-contrast/10"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <input
                                          type="number"
                                          inputMode="decimal"
                                          min={0}
                                          step="0.5"
                                          aria-label="重量（kg）"
                                          aria-invalid={error?.field === 'weight_kg'}
                                          value={row.weight_kg}
                                          onChange={(e) =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              weight_kg: e.target.value,
                                            })
                                          }
                                          placeholder="未填"
                                          className="h-8 w-16 bg-transparent text-center text-base font-extrabold text-fg tabular-nums outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              weight_kg: stepNumberValue(row.weight_kg, 2.5, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-contrast/10 text-subtle hover:bg-contrast/10"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Reps Stepper */}
                                    <div className="flex items-center justify-between rounded-xl border border-contrast/10 bg-contrast/[0.03] px-2 py-1.5">
                                      <span className="pl-2 text-[11px] font-bold text-muted">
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
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-contrast/10 text-subtle hover:bg-contrast/10"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <input
                                          type="number"
                                          inputMode="numeric"
                                          min={1}
                                          step={1}
                                          aria-label="次数"
                                          aria-invalid={error?.field === 'reps'}
                                          value={row.reps}
                                          onChange={(e) =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              reps: e.target.value,
                                            })
                                          }
                                          placeholder="未填"
                                          className="h-8 w-14 bg-transparent text-center text-base font-extrabold text-fg tabular-nums outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateSetRow(ex.exercise_key, rIdx, {
                                              reps: stepNumberValue(row.reps, 1, 0),
                                            })
                                          }
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-contrast/10 text-subtle hover:bg-contrast/10"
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
                                      className="inline-flex items-center gap-1 pr-1 text-[11px] font-semibold text-muted hover:text-accent"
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
                                              : 'border border-contrast/10 text-muted hover:text-fg'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {error && <p role="alert" className="mt-2 text-xs font-semibold text-danger">{error.message}</p>}

                                  {/* Primary Actions: Skip Exercise or Complete Set */}
                                  <div className="mt-3.5 grid grid-cols-3 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => skipWholeExercise(ex.exercise_key)}
                                      className="rounded-full border border-contrast/12 py-2.5 text-xs font-bold text-muted transition hover:bg-contrast/10 hover:text-fg"
                                    >
                                      跳过
                                    </button>
                                    <button
                                      type="button"
                                      disabled={showRestDock}
                                      onClick={() =>
                                        updateSetRow(
                                          ex.exercise_key,
                                          rIdx,
                                          { done: true, skipped: false },
                                          ex.rest_sec,
                                        )
                                      }
                                      className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-black transition ${showRestDock ? 'bg-raised text-muted' : 'volt-btn active:scale-95'}`}
                                    >
                                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                                      <span>{showRestDock ? '休息结束后可完成' : `完成第 ${rIdx + 1} 组`}</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                              <div className="flex items-center gap-3">
                                {remainingAfterActive > 0 && (
                                  <span className="text-faint tabular-nums">
                                    后面还有 {remainingAfterActive} 组
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => addSetRow(ex.exercise_key)}
                                  className="inline-flex items-center gap-1 font-bold text-muted hover:text-accent"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>追加一组</span>
                                </button>
                              </div>
                              {exIdx < next_day.exercises.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => scrollToExercise(exIdx + 1)}
                                  className="inline-flex items-center gap-1 font-bold text-accent hover:underline"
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
                    activeExIdx === idx ? 'w-5 bg-[#CCFF00]' : 'w-1.5 bg-contrast/20'
                  }`}
                />
              ))}
            </div>
          )}

          <button
            onClick={requestFinishWorkout}
            disabled={submitting || showRestDock}
            className={`w-full rounded-full py-4 text-base font-bold transition ${showRestDock ? 'bg-raised text-muted' : 'volt-btn shadow-2xl shadow-[#CCFF00]/20 active:scale-[0.98] disabled:opacity-50'}`}
          >
            {submitting
              ? '正在核算容量与 1RM PR...'
              : showRestDock ? '休息结束后可提交训练' : `完成本次训练 · ${liveStats.doneSets} 组 · ${liveStats.tonnage} KG`}
          </button>
        </section>
      )}
        </>
      )}

      {visible && showRestDock && <WorkoutRestDock seconds={restSeconds} total={restTotal} onAdjust={adjustRestTimer} onSkip={() => startRestTimer(0)} />}
      {restSettingsOpen && <WorkoutRestSettings preset={restPreset} onSave={saveRestPreset} onClose={() => setRestSettingsOpen(false)} />}

      {/* Finish Workout Confirm Modal */}
      {finishConfirmOpen && (
        <ModalOverlay
          className="items-end p-4 backdrop-blur-md sm:items-center"
          onClose={() => setFinishConfirmOpen(false)}
        >
          <div
            className="apple-card modal-panel w-full max-w-sm p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-fg">确认提交本次训练？</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-center text-xs tabular-nums">
              <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] py-3">
                <div className="text-muted">已记录有效组</div>
                <div className="mt-1 text-lg font-black text-fg">
                  {buildValidFlatSets().length} 组
                </div>
              </div>
              <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] py-3">
                <div className="text-muted">有效容量</div>
                <div className="mt-1 text-lg font-black text-accent">
                  {liveStats.tonnage} kg
                </div>
              </div>
            </div>
            {liveStats.doneSets < liveStats.totalSets && (
              <p className="mt-3 rounded-xl border border-warning/25 bg-[#FF9F0A]/[0.08] px-3.5 py-2 text-xs text-warning">
                未标记完成或已跳过的组不会计入本次训练。提交后将进入下一循环日。
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFinishConfirmOpen(false)}
                className="rounded-full border border-contrast/15 py-2.5 text-xs font-bold text-fg hover:bg-contrast/10"
              >
                继续训练
              </button>
              <button
                type="button"
                disabled={submitting || showRestDock}
                onClick={handleConfirmFinishWorkout}
                className="volt-btn rounded-full py-2.5 text-xs font-black disabled:opacity-50"
              >
                {submitting ? '提交中...' : '确认提交'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Exercise Swap Modal */}
      {swapTargetEx && next_day && (() => {
        const targetEx = next_day.exercises.find((e) => e.exercise_key === swapTargetEx);
        if (!targetEx) return null;
        return (
          <ModalOverlay
            className="items-end p-0 backdrop-blur-md sm:items-center sm:p-4"
            onClose={() => setSwapTargetEx(null)}
          >
            <div
              className="apple-card modal-panel flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-base font-extrabold text-fg">
                    <ArrowLeftRight className="h-4 w-4 text-accent" />
                    <span className="truncate">替换动作 · {targetEx.name}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    器械排队或家里没有时，选择同部位平替动作
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSwapTargetEx(null)}
                  aria-label="关闭"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-contrast/10 text-subtle hover:bg-contrast/20 hover:text-fg"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="subtle-scroll flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
                {(targetEx.alternatives ?? []).map((alt) => (
                  <div
                    key={alt.name}
                    className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-fg">{alt.name}</div>
                        <div className="mt-1 text-xs text-muted">{alt.reason}</div>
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
                    {(alt.video_demo || alt.card_id) && (
                      <div className="mt-3">
                        <VideoDemoBadge demo={alt.video_demo} cardId={alt.card_id} compact />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </ModalOverlay>
        );
      })()}

      {/* Troubleshooting Sheet */}
      {troubleTarget && (
        <ModalOverlay
          className="items-end p-0 backdrop-blur-md sm:items-center sm:p-4"
          onClose={() => setTroubleTarget(null)}
        >
          <div
            className="apple-card modal-panel flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-danger">
                <AlertTriangle className="h-5 w-5" />
                <span>痛感排障 · {troubleTarget}</span>
              </div>
              <button
                type="button"
                onClick={() => setTroubleTarget(null)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-contrast/10 text-subtle transition hover:bg-contrast/20 hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
              {troubleLoading ? (
                <div className="py-10 text-center text-sm text-muted">
                  正在检索康复诊断卡与安全替代动作...
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <div className="mb-2 text-xs font-bold text-danger">
                      诊断与纠偏（安全优先）
                    </div>
                    <div className="space-y-2.5">
                      {troubleData?.diagnoses.map((d) => (
                        <div
                          key={d.card_id}
                          className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
                        >
                          <div className="font-bold text-fg">{d.title}</div>
                          <p className="mt-1 text-xs leading-relaxed text-muted">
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
                    <div className="mb-2 text-xs font-bold text-accent">同部位安全替代动作</div>
                    <div className="space-y-2.5">
                      {troubleData?.alternatives.map((a) => (
                        <div
                          key={a.card_id}
                          className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
                        >
                          <div className="font-bold text-fg">{a.title}</div>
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
        </ModalOverlay>
      )}

      {/* Beginner Guide & Glossary Modal */}
      {glossaryOpen && (
        <ModalOverlay
          className="items-end p-3 backdrop-blur-md sm:items-center sm:p-4"
          onClose={() => setGlossaryOpen(false)}
        >
          <div
            className="apple-card modal-panel flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-fg">
                <HelpCircle className="h-5 w-5 text-accent" />
                <span>新手指南与术语速查</span>
              </div>
              <button
                type="button"
                onClick={() => setGlossaryOpen(false)}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-contrast/10 text-subtle transition hover:bg-contrast/20 hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
              <div className="mb-4 rounded-2xl border border-accent/25 bg-[#CCFF00]/[0.08] p-3.5 text-xs leading-relaxed text-secondary">
                <strong className="text-accent">打卡小技巧：</strong>
                每做完一组，填好重量和次数后点击右侧 <strong>完成本组</strong>
                ，系统会自动帮你带入下一组重量，并按该动作的推荐时间开启
                <strong> 组间休息倒计时</strong>（到点嘀声提醒）。关节出现刺痛时请立刻停组并点「痛感/排障」。
              </div>

              <div className="space-y-2.5">
                {BEGINNER_GLOSSARY.map((item) => (
                  <div
                    key={item.term}
                    className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-3.5 text-xs"
                  >
                    <div className="font-bold text-accent">{item.term}</div>
                    <p className="mt-1 leading-relaxed text-subtle">{item.plain}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}
