import { useEffect, useLayoutEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Flame,
  HeartHandshake,
  Loader2,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { NutritionPlanRecord, ProfileSex, TrainingPlanRecord, UserProfileRecord } from '@apexcoach/shared';
import { api } from '../api';
import { showToast } from '../components/Toast';
import { TrainingPlanManager } from '../components/TrainingPlanManager';

interface Props {
  userId: string;
  onProfileReady: (planId: string) => void;
  onPanelChange?: () => void;
  onChallengeSignup?: () => void;
  onPlansChanged?: () => void;
}

const SEX_LABELS: Record<ProfileSex, string> = {
  male: '男',
  female: '女',
  private: '保密',
  unspecified: '未定义',
};
const SEX_OPTIONS = Object.entries(SEX_LABELS) as [ProfileSex, string][];

const GOAL_CARDS = [
  { id: 'recomp' as const, label: '增肌减脂同步', desc: '新手与体脂适中首选', icon: Zap },
  { id: 'fat_loss' as const, label: '生活化减脂', desc: '保肌掉脂 + 10天高碳日', icon: Flame },
  { id: 'bulking' as const, label: '控脂增肌', desc: '小盈余稳步长肉', icon: TrendingUp },
  { id: 'rehab' as const, label: '康复与恢复', desc: '改善关节不适、安全渐进', icon: HeartHandshake },
];

type TrainingSceneId = 'full_gym' | 'mini_gym' | 'home_gear' | 'bodyweight';

const SCENE_PRESETS: Array<{
  id: TrainingSceneId;
  label: string;
  desc: string;
  isHome: boolean;
  items: string[];
}> = [
  {
    id: 'full_gym',
    label: '商业健身房',
    desc: '杠铃架、龙门架、哑铃与固定器械齐全',
    isHome: false,
    items: ['健身房杠铃器械', '龙门架绳索', '可调哑铃', '弹力带'],
  },
  {
    id: 'mini_gym',
    label: '简配小健身房',
    desc: '缺龙门架或杠铃架，主要靠哑铃与卧推凳',
    isHome: false,
    items: ['可调哑铃', '弹力带'],
  },
  {
    id: 'home_gear',
    label: '居家有哑铃 / 弹力带',
    desc: '不去健身房，在家用哑铃或弹力带练',
    isHome: true,
    items: ['可调哑铃', '弹力带', '居家徒手'],
  },
  {
    id: 'bodyweight',
    label: '居家纯徒手',
    desc: '零器械，一张瑜伽垫随时开练',
    isHome: true,
    items: ['居家徒手'],
  },
];

const FOCUS_AREA_PRESETS = ['胸', '背', '肩', '臀腿', '核心', '手臂'];
const WEEKDAY_OPTIONS = [
  { id: 1, short: '一', label: '周一' },
  { id: 2, short: '二', label: '周二' },
  { id: 3, short: '三', label: '周三' },
  { id: 4, short: '四', label: '周四' },
  { id: 5, short: '五', label: '周五' },
  { id: 6, short: '六', label: '周六' },
  { id: 7, short: '日', label: '周日' },
];

function presetWeekdaysForCount(count: number): number[] {
  if (count <= 1) return [1];
  if (count === 2) return [1, 4];
  if (count === 3) return [1, 3, 5];
  if (count === 4) return [1, 2, 4, 5];
  if (count === 5) return [1, 2, 3, 5, 6];
  return WEEKDAY_OPTIONS.slice(0, count).map((day) => day.id);
}
const INJURY_PRESETS = [
  '卧推肩前侧痛/弹响',
  '推肩肩关节不适',
  '深蹲足背屈受限',
  '硬拉/深蹲下背腰酸',
  '手腕支撑不适',
];

const STEP_LABELS = ['目标与基础', '场地与器械', '节奏与重点', '经验与保护'];

const GEN_STAGES = [
  '正在评估身体数据、训练基础与关节保护红线...',
  '正在按你的可用器械筛选动作并匹配同部位平替...',
  '正在核算训练分化、组次容量与每日三餐宏量...',
];

export function ProfileView({ userId, onProfileReady, onPanelChange, onChallengeSignup, onPlansChanged }: Props) {
  const [profileRevision, setProfileRevision] = useState(0);
  const [step, setStep] = useState(0);
  const [furthestStep, setFurthestStep] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [sex, setSex] = useState<ProfileSex | null>(null);
  const [age, setAge] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [goal, setGoal] = useState<UserProfileRecord['goal'] | null>(null);
  const [level, setLevel] = useState<UserProfileRecord['experience_level'] | null>(null);
  const [trainingWeekdays, setTrainingWeekdays] = useState<number[]>([]);
  const [swapWeekday, setSwapWeekday] = useState<number | null>(null);
  const [splitPreference, setSplitPreference] = useState<'upper_lower' | 'ppl' | null>(null);
  const [sessionDurationMin, setSessionDurationMin] = useState<number | null>(null);
  const [scenes, setScenes] = useState<TrainingSceneId[]>([]);
  const [primaryScene, setPrimaryScene] = useState<TrainingSceneId | null>(null);
  const [focusAreas, setFocusAreas] = useState<string[]>([]);
  const [injuries, setInjuries] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingOnly, setSavingOnly] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [hasExistingProfile, setHasExistingProfile] = useState(false);
  const [hasActivePlan, setHasActivePlan] = useState(false);
  const [hasPlanHistory, setHasPlanHistory] = useState(false);
  const [editingWizard, setEditingWizard] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [genStage, setGenStage] = useState(0);
  const [previewResult, setPreviewResult] = useState<{
    training_plan: TrainingPlanRecord;
    nutrition_plan: NutritionPlanRecord;
  } | null>(null);
  const embedded = Boolean(onPanelChange);
  const sheetActions = 'profile-sheet-actions sticky bottom-0 z-10 -mx-5 px-5 pt-3 sm:-mx-6 sm:px-6';

  useLayoutEffect(() => {
    onPanelChange?.();
  }, [onPanelChange, step, saving, previewResult]);

  useEffect(() => {
    if (profileRevision === 0) setLoadingProfile(true);
    Promise.all([api.listProfiles(), api.getPlans(userId)])
      .then(([res, plansRes]) => {
        const activePlanExists = plansRes.training_plans.length > 0;
        const anyPlanExists = plansRes.training_history.length > 0;
        setHasActivePlan(activePlanExists);
        setHasPlanHistory(anyPlanExists);

        const found = res.profiles.find((p) => p.user_id === userId);
        if (!found) {
          setHasExistingProfile(false);
          setEditingWizard(true);
          return;
        }
        setHasExistingProfile(true);
        // If the profile was only auto-created by Fat Loss Challenge (no training plans at all),
        // go straight into the plan-creation wizard instead of showing a fake "执行中" summary.
        setEditingWizard(!anyPlanExists);
        setDisplayName(found.display_name);
        setSex(found.sex);
        if (found.age != null) setAge(String(found.age));
        if (found.height_cm != null) setHeightCm(String(found.height_cm));
        if (found.weight_kg != null) setWeightKg(String(found.weight_kg));
        setGoal(found.goal);
        setLevel(found.experience_level);
        setInjuries(found.injuries);
        const prefs = found.preferences as Record<string, unknown> | undefined;
        const hasConfiguredPlanPrefs = Boolean(
          anyPlanExists ||
            found.equipment.length > 0 ||
            (prefs && Object.keys(prefs).length > 0),
        );
        if (!hasConfiguredPlanPrefs) {
          setScenes([]);
          setPrimaryScene(null);
          setTrainingWeekdays([]);
          setSplitPreference(null);
          setSessionDurationMin(null);
          setFocusAreas([]);
          return;
        }
        const validIds: TrainingSceneId[] = ['full_gym', 'mini_gym', 'home_gear', 'bodyweight'];
        const parsedScenes = Array.isArray(prefs?.training_scenes)
          ? prefs.training_scenes.filter((scene): scene is TrainingSceneId =>
              validIds.includes(scene as TrainingSceneId),
            )
          : [];
        if (parsedScenes.length > 0) {
          setScenes(parsedScenes);
          const prefPrimary = prefs?.primary_scene as TrainingSceneId | undefined;
          setPrimaryScene(
            prefPrimary && parsedScenes.includes(prefPrimary) ? prefPrimary : parsedScenes[0]!,
          );
        } else if (
          prefs?.training_scene === 'full_gym' ||
          prefs?.training_scene === 'mini_gym' ||
          prefs?.training_scene === 'home_gear' ||
          prefs?.training_scene === 'bodyweight'
        ) {
          setScenes([prefs.training_scene]);
          setPrimaryScene(prefs.training_scene);
        } else if (found.equipment.some((x) => /健身房|杠铃|龙门架/i.test(x))) {
          setScenes(['full_gym']);
          setPrimaryScene('full_gym');
        } else if (found.equipment.some((x) => /哑铃|弹力带/i.test(x))) {
          const inferred = found.equipment.some((x) => /居家|徒手/i.test(x))
            ? 'home_gear'
            : 'mini_gym';
          setScenes([inferred]);
          setPrimaryScene(inferred);
        } else {
          setScenes(['bodyweight']);
          setPrimaryScene('bodyweight');
        }
        const savedWeekdays = Array.isArray(prefs?.training_weekdays)
          ? [...new Set(prefs.training_weekdays.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))]
              .sort((a, b) => a - b)
          : [];
        const savedFrequency = typeof prefs?.days_per_week === 'number' ? prefs.days_per_week : 3;
        setTrainingWeekdays(savedWeekdays.length ? savedWeekdays : presetWeekdaysForCount(savedFrequency));
        setSwapWeekday(null);
        setSplitPreference(prefs?.split_preference === 'upper_lower' ? 'upper_lower' : 'ppl');
        setSessionDurationMin(typeof prefs?.session_duration_min === 'number' ? prefs.session_duration_min : 45);
        if (Array.isArray(prefs?.focus_areas)) {
          setFocusAreas(prefs.focus_areas.map(String));
        }
      })
      .finally(() => {
        setLoadingProfile(false);
      });
  }, [userId, profileRevision]);

  function toggleItem(list: string[], item: string, setter: (v: string[]) => void) {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function toggleScene(id: TrainingSceneId) {
    if (scenes.includes(id)) {
      setScenes(scenes.filter((scene) => scene !== id));
      if (primaryScene === id) setPrimaryScene(null);
    } else {
      setScenes([...scenes, id]);
    }
  }

  function selectTrainingFrequency(count: number) {
    setSwapWeekday(null);
    if (trainingWeekdays.length !== count) setTrainingWeekdays(presetWeekdaysForCount(count));
  }

  function selectWeekday(day: number) {
    if (day === swapWeekday) {
      setSwapWeekday(null);
      return;
    }
    const isTraining = trainingWeekdays.includes(day);
    if (swapWeekday === null || isTraining === trainingWeekdays.includes(swapWeekday)) {
      setSwapWeekday(day);
      return;
    }
    const [from, to] = isTraining ? [day, swapWeekday] : [swapWeekday, day];
    setTrainingWeekdays((days) =>
      days.map((weekday) => (weekday === from ? to : weekday)).sort((a, b) => a - b),
    );
    setSwapWeekday(null);
  }

  const effectivePrimaryScene = scenes.length === 1 ? scenes[0] : primaryScene;
  const selectedFrequency = trainingWeekdays.length;
  const canSwapWeekdays = selectedFrequency > 0 && selectedFrequency < WEEKDAY_OPTIONS.length;
  const swapDayLabel = WEEKDAY_OPTIONS.find((day) => day.id === swapWeekday)?.label;
  const swapTarget = swapWeekday !== null && trainingWeekdays.includes(swapWeekday) ? '休息日' : '训练日';

  function buildDraftProfile() {
    const activePrimary = SCENE_PRESETS.find((scene) => scene.id === effectivePrimaryScene);
    if (!sex || !goal || !level || !activePrimary || sessionDurationMin == null) return null;
    return {
      user_id: userId,
      display_name: displayName.trim(),
      sex,
      age: age ? Number(age) : null,
      height_cm: heightCm ? Number(heightCm) : null,
      weight_kg: weightKg ? Number(weightKg) : null,
      body_fat_pct: null,
      goal,
      experience_level: level,
      equipment: activePrimary.items,
      injuries,
      preferences: {
        training_scene: activePrimary.id,
        training_scenes: scenes,
        primary_scene: activePrimary.id,
        days_per_week: trainingWeekdays.length,
        training_weekdays: trainingWeekdays,
        split_preference: splitPreference ?? undefined,
        session_duration_min: sessionDurationMin,
        focus_areas: focusAreas,
      },
    };
  }

  function getStepError(index: number): string | null {
    if (index === 0) {
      if (!goal) return '请先选择训练目标';
      if (!displayName.trim()) return '请先填写怎么称呼你';
      if (!sex) return '请选择性别，也可以选择保密或未定义';
      const weight = Number(weightKg);
      if (!weightKg || !Number.isFinite(weight) || weight < 30 || weight > 250) {
        return '请填写合理的体重（30–250 kg）';
      }
      const height = Number(heightCm);
      if (heightCm && (!Number.isFinite(height) || height < 100 || height > 240)) {
        return '请填写合理的身高（100–240 cm）';
      }
      const years = Number(age);
      if (age && (!Number.isInteger(years) || years < 12 || years > 100)) {
        return '请填写合理的年龄（12–100 岁）';
      }
    }
    if (index === 1) {
      if (!scenes.length) return '请至少选择一个训练场地';
      if (!effectivePrimaryScene) return '请选择主要训练场地';
    }
    if (index === 2) {
      if (!trainingWeekdays.length) return '请选择每周训练频率';
      if (trainingWeekdays.length === 3 && !splitPreference) return '请选择每周三练的循环方式';
      if (sessionDurationMin == null) return '请选择每次训练的时长';
    }
    if (index === 3 && !level) return '请选择当前的训练基础';
    return null;
  }

  function validateThrough(last: number): boolean {
    for (let index = 0; index <= last; index += 1) {
      const message = getStepError(index);
      if (message) {
        setStep(index);
        showToast(message, 'error');
        return false;
      }
    }
    return true;
  }

  function goToStep(target: number) {
    if (target > step && !validateThrough(target - 1)) return;
    const next = Math.max(0, Math.min(STEP_LABELS.length - 1, target));
    setSwapWeekday(null);
    setFurthestStep((previous) => Math.max(previous, next));
    setStep(next);
  }

  async function handleSaveProfileOnly() {
    if (!validateThrough(STEP_LABELS.length - 1)) return;
    const draft = buildDraftProfile();
    if (!draft) return;
    setSavingOnly(true);
    try {
      await api.saveProfile(draft);
      setHasExistingProfile(true);
      setEditingWizard(false);
      showToast('训练档案已更新（当前训练计划保持不变）', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setSavingOnly(false);
    }
  }

  async function handleSaveAndGenerate(e?: React.FormEvent) {
    e?.preventDefault();
    if (step < STEP_LABELS.length - 1) {
      goToStep(step + 1);
      return;
    }
    if (!validateThrough(STEP_LABELS.length - 1)) return;
    const draft = buildDraftProfile();
    if (!draft) return;
    setSaving(true);
    setGenStage(0);
    setPreviewResult(null);
    const stageTimer1 = setTimeout(() => setGenStage(1), 420);
    const stageTimer2 = setTimeout(() => setGenStage(2), 900);
    try {
      const preferences = draft.preferences;
      const computedHours = Math.max(
        2,
        Math.round(((preferences.days_per_week * preferences.session_duration_min) / 60) * 10) / 10,
      );
      const isHome = SCENE_PRESETS.some((scene) => scene.id === preferences.primary_scene && scene.isHome);

      const [generated] = await Promise.all([
        api.previewPlans(userId, {
          profile: draft,
          days_per_week: preferences.days_per_week,
          training_weekdays: preferences.training_weekdays,
          split_preference: preferences.split_preference,
          session_duration_min: preferences.session_duration_min,
          weekly_training_hours: computedHours,
          is_home_workout: isHome,
          focus_areas: focusAreas,
        }),
        new Promise((r) => setTimeout(r, 1250)),
      ]);
      setPreviewResult(generated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成失败，请稍后重试', 'error');
    } finally {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      setSaving(false);
    }
  }

  async function handleConfirmCommit() {
    const draft = buildDraftProfile();
    if (!previewResult || !draft) return;
    setCommitting(true);
    try {
      const { training_plan } = await api.commitPlans(userId, {
        profile: draft,
        training_plan: previewResult.training_plan,
        nutrition_plan: previewResult.nutrition_plan,
      });
      setPreviewResult(null);
      setHasExistingProfile(true);
      setHasActivePlan(true);
      setHasPlanHistory(true);
      setEditingWizard(false);
      showToast('专属训练与饮食方案已启用', 'success');
      onProfileReady(training_plan.plan_id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setCommitting(false);
    }
  }

  // Loading skeleton to avoid wizard flash
  if (loadingProfile) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="h-44 animate-pulse rounded-[24px] bg-raised" />
        <div className="h-36 animate-pulse rounded-[24px] bg-raised" />
      </div>
    );
  }

  // Generating progress view
  if (saving) {
    return (
      <div className="apple-card mx-auto max-w-xl space-y-6 p-7 sm:p-9">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#CCFF00]/15 text-accent">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <div>
            <h2 className="text-lg font-black text-fg">私教正在为你定制方案</h2>
            <p className="text-xs text-muted">正在按你的身体条件、器械和伤病做个性化适配</p>
          </div>
        </div>

        <div className="space-y-3">
          {GEN_STAGES.map((label, idx) => {
            const done = idx < genStage;
            const active = idx === genStage;
            return (
              <div
                key={label}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs transition ${
                  done
                    ? 'border-accent/30 bg-[#CCFF00]/[0.06] text-fg'
                    : active
                      ? 'border-contrast/15 bg-contrast/[0.04] text-fg'
                      : 'border-contrast/[0.06] text-faint'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
                ) : active ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" />
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-contrast/20" />
                )}
                <span className="font-semibold">{label}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Generated Plan Preview & Confirmation View
  if (previewResult) {
    const tp = previewResult.training_plan;
    const np = previewResult.nutrition_plan;
    const summary = tp.payload.assessment_summary;
    return (
      <div className={`mx-auto max-w-2xl space-y-5 ${embedded ? '' : 'apple-card p-6 sm:p-8'}`}>
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#CCFF00]/15 px-3 py-1 text-[11px] font-bold text-accent">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>方案预览 · 确认后启用</span>
          </div>
          <h2 className="mt-2.5 text-2xl font-black tracking-tight text-fg">
            {tp.payload.split_type}
          </h2>
          <p className="mt-1 text-xs text-muted">{tp.payload.weekly_frequency}</p>
        </div>

        {summary?.recommended_split_reason && (
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4 text-xs leading-relaxed text-secondary">
            <div className="mb-1 font-bold text-accent">排课与循环说明</div>
            <p>{summary.recommended_split_reason}</p>
            {summary.coach_note && (
              <p className="mt-1.5 text-muted">{summary.coach_note}</p>
            )}
          </div>
        )}

        <div className="grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-3.5">
            <div className="text-[11px] text-muted">练前热身</div>
            <div className="mt-1 font-bold text-fg">
              {summary?.warmup_duration_min ?? '8–10 分钟'}
            </div>
          </div>
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-3.5">
            <div className="text-[11px] text-muted">单次预计时长</div>
            <div className="mt-1 font-bold text-fg tabular-nums">
              约 {summary?.session_duration_min ?? sessionDurationMin} 分钟
            </div>
          </div>
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-3.5">
            <div className="text-[11px] text-muted">训练日饮食目标</div>
            <div className="mt-1 font-bold text-fg tabular-nums">
              {np.payload.training_day.calories_kcal} kcal（碳 {np.payload.training_day.carbs_g}g /
              蛋 {np.payload.training_day.protein_g}g）
            </div>
          </div>
        </div>

        {summary?.equipment_adaptations && summary.equipment_adaptations.length > 0 && (
          <div className="space-y-1 rounded-2xl border border-accent/25 bg-[#CCFF00]/[0.06] p-4 text-xs text-secondary">
            <div className="font-bold text-accent">已按你的可用器械自动平替：</div>
            {summary.equipment_adaptations.map((ad, idx) => (
              <div key={idx}>• {ad}</div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-bold text-subtle">
            计划结构（共 {tp.payload.days.length} 个循环日 · 按顺序轮转，每周 {trainingWeekdays.length} 练）
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {tp.payload.days.map((d) => (
              <div
                key={d.day_index}
                className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.02] p-3.5 text-xs"
              >
                <div className="font-bold text-fg">{d.day_label}</div>
                <div className="mt-1 text-[11px] text-muted">
                  {d.exercises.map((e) => e.name.split('（')[0]).join(' · ')}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`flex flex-wrap items-center justify-between gap-3 border-t border-contrast/[0.08] ${embedded ? sheetActions : 'pt-4'}`}>
          <button
            type="button"
            onClick={() => setPreviewResult(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-contrast/15 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-contrast/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回微调档案</span>
          </button>
          <button
            type="button"
            disabled={committing}
            onClick={handleConfirmCommit}
            className="volt-btn inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-black disabled:opacity-50"
          >
            {committing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4 stroke-[3]" />
            )}
            <span>{committing ? '正在保存并启用...' : '确认并启用这套方案'}</span>
          </button>
        </div>
      </div>
    );
  }

  // Read-Only Profile Detail Summary (when profile already exists and not editing)
  if (hasExistingProfile && !editingWizard) {
    const goalLabel = GOAL_CARDS.find((g) => g.id === goal)?.label ?? goal;
    const levelLabel =
      level === 'beginner' ? '新手入门' : level === 'intermediate' ? '有一定基础' : '中高阶训练者';
    const primarySceneLabel =
      SCENE_PRESETS.find((s) => s.id === effectivePrimaryScene)?.label ?? '未设置';
    const allSceneLabels = scenes
      .map((id) => SCENE_PRESETS.find((s) => s.id === id)?.label)
      .filter(Boolean);
    const weekdayText = trainingWeekdays
      .map((d) => WEEKDAY_OPTIONS.find((w) => w.id === d)?.label)
      .filter(Boolean)
      .join(' / ');
    const splitLabel =
      trainingWeekdays.length <= 2
        ? '上下肢 2 日循环'
        : trainingWeekdays.length === 3
          ? splitPreference === 'upper_lower'
            ? '上下肢 2 日交替滚动'
            : '经典推 / 拉 / 腿 3 日循环'
          : '推 / 拉 / 腿 3 日顺延轮转';

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Clean Full-Bleed Native Header on Mobile, Card on Desktop */}
        <section className="sm:apple-card sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-base font-black text-black">
                {(displayName || '学').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-lg font-black tracking-tight text-fg sm:text-xl">
                    {displayName || '学员'}
                  </h2>
                  {hasActivePlan ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#CCFF00]/15 px-2 py-0.5 text-[10px] font-bold text-accent">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>执行中</span>
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-raised px-2 py-0.5 text-[10px] font-semibold text-muted">
                      未启用计划
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {sex ? SEX_LABELS[sex] : '未设置'}
                  {age ? ` · ${age} 岁` : ''}
                  {heightCm ? ` · ${heightCm} cm` : ''}
                  {weightKg ? ` · ${weightKg} kg` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setStep(0);
                setEditingWizard(true);
              }}
              className="hidden shrink-0 rounded-full border border-contrast/15 px-4 py-2 text-xs font-bold text-fg transition hover:bg-contrast/10 sm:inline-flex"
            >
              修改 / 重新定制
            </button>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2.5 text-center text-xs">
            <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-2.5 py-3">
              <div className="text-[10px] text-faint">当前目标</div>
              <div className="mt-1 truncate font-extrabold text-fg">{goalLabel}</div>
            </div>
            <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-2.5 py-3">
              <div className="text-[10px] text-faint">训练基础</div>
              <div className="mt-1 truncate font-extrabold text-fg">{levelLabel}</div>
            </div>
            <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-2.5 py-3">
              <div className="text-[10px] text-faint">单次耗时</div>
              <div className="mt-1 font-extrabold text-fg tabular-nums">
                {sessionDurationMin} 分钟
              </div>
            </div>
          </div>

          {/* Native Grouped Detail List */}
          <div className="mt-4 divide-y divide-contrast/[0.06] rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] px-4 text-xs">
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="shrink-0 text-muted">训练场地</span>
              <span className="text-right font-bold text-fg">
                {primarySceneLabel}
                {allSceneLabels.length > 1
                  ? ` · 备选${allSceneLabels.filter((l) => l !== primarySceneLabel).join('、')}`
                  : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="shrink-0 text-muted">每周练休</span>
              <span className="text-right font-bold text-fg">
                每周 {trainingWeekdays.length} 练（{weekdayText}）
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="shrink-0 text-muted">分化循环</span>
              <span className="text-right font-bold text-accent">{splitLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="shrink-0 text-muted">重点强化</span>
              <span className="text-right font-bold text-fg">
                {focusAreas.length > 0 ? focusAreas.join('、') : '全身均衡'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="shrink-0 text-muted">关节保护</span>
              <span className="text-right font-bold text-fg">
                {injuries.length > 0 ? (
                  <span className="text-danger">{injuries.join('、')}</span>
                ) : (
                  '无特殊伤病'
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setStep(0);
              setEditingWizard(true);
            }}
            className="volt-btn mt-5 w-full rounded-full py-3.5 text-sm font-bold transition active:scale-[0.98] sm:hidden"
          >
            {hasActivePlan ? '修改档案 / 重新定制计划' : '添加训练计划'}
          </button>
        </section>
        <TrainingPlanManager userId={userId} onChanged={() => {
          setProfileRevision((revision) => revision + 1);
          onPlansChanged?.();
        }} />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSaveAndGenerate}
      className={`mx-auto max-w-2xl space-y-6 ${embedded ? '' : 'sm:apple-card sm:p-8'}`}
    >
      {!hasExistingProfile && step === 0 && onChallengeSignup && (
        <button type="button" onClick={onChallengeSignup}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent/10 px-3 py-2 text-left text-sm font-bold text-fg">
          <span>年前减脂大作战</span>
          <span className="shrink-0 text-xs text-accent">按挑战一键建档</span>
        </button>
      )}
      {/* Header + 4-Step Progress Bar */}
      <div>
        <div className="flex items-center justify-between gap-2">
          {!embedded && (
            <h2 className="text-[22px] font-bold tracking-tight text-fg">
              {hasPlanHistory ? '修改档案与计划' : '创建训练计划'}
            </h2>
          )}
          <div className="flex items-center gap-3">
            {hasPlanHistory && (
              <button
                type="button"
                onClick={() => setEditingWizard(false)}
                className="text-[13px] font-semibold text-muted hover:text-fg"
              >
                取消
              </button>
            )}
            <span className="text-[13px] font-medium text-muted tabular-nums">
              第 {step + 1} / {STEP_LABELS.length} 步
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2">
          {STEP_LABELS.map((label, idx) => {
            const active = idx === step;
            const done = idx < step;
            return (
              <button
                key={label}
                type="button"
                disabled={!hasExistingProfile && idx > furthestStep}
                aria-current={active ? 'step' : undefined}
                onClick={() => goToStep(idx)}
                className="text-left disabled:cursor-default"
              >
                <div
                  className={`h-1.5 w-full rounded-full transition ${
                    active || done ? 'bg-[#CCFF00]' : 'bg-contrast/10'
                  }`}
                />
                <div
                  className={`mt-1.5 truncate text-[11px] font-semibold ${
                    active ? 'text-fg' : 'text-faint'
                  }`}
                >
                  {label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 1: Goal & Basic Body Info */}
      {step === 0 && (
        <div className="space-y-5">
          <div>
            <div className="mb-2.5 text-xs font-bold text-subtle">你最想达成的目标</div>
            <div className="grid grid-cols-2 gap-2.5">
              {GOAL_CARDS.map((gc) => {
                const Icon = gc.icon;
                const active = goal === gc.id;
                return (
                  <button
                    type="button"
                    key={gc.id}
                    aria-pressed={active}
                    onClick={() => setGoal(gc.id)}
                    className={`rounded-2xl border p-4 text-left transition active:scale-[0.98] ${
                      active
                        ? 'border-accent bg-[#CCFF00] text-black'
                        : 'border-contrast/10 bg-contrast/[0.03] text-subtle hover:bg-contrast/[0.07]'
                    }`}
                  >
                    <Icon className={`mb-2 h-4 w-4 ${active ? 'text-black' : 'text-muted'}`} />
                    <div className={`text-sm font-extrabold ${active ? 'text-black' : 'text-fg'}`}>
                      {gc.label}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] ${active ? 'text-black/70' : 'text-faint'}`}
                    >
                      {gc.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            {!hasExistingProfile && (
              <div>
                <label htmlFor="profile-display-name" className="text-xs font-semibold text-muted">怎么称呼你</label>
                <input
                  id="profile-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例如：小陈"
                  required
                  className="mt-1.5 h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-sm font-semibold text-fg outline-none focus:border-accent"
                />
              </div>
            )}
            <fieldset className="min-w-0">
              <legend className="text-xs font-semibold text-muted">性别</legend>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {SEX_OPTIONS.map(([value, label]) => {
                  const selected = sex === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSex(value)}
                      className={`flex min-h-11 touch-manipulation select-none items-center justify-center rounded-xl border px-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-accent ${
                        selected
                          ? 'border-accent bg-[#CCFF00] text-black'
                          : 'border-contrast/10 bg-contrast/[0.07] text-subtle'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div>
              <label htmlFor="profile-height" className="text-xs font-semibold text-muted">身高 (cm，可选)</label>
              <input
                id="profile-height"
                type="number"
                placeholder="例如：175"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-sm font-bold text-fg tabular-nums outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor="profile-weight" className="text-xs font-semibold text-muted">当前体重 (kg)</label>
              <input
                id="profile-weight"
                type="number"
                step="0.1"
                placeholder="例如：72"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                required
                className="mt-1.5 h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-sm font-bold text-fg tabular-nums outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor="profile-age" className="text-xs font-semibold text-muted">年龄（选填）</label>
              <input
                id="profile-age"
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="例如：28"
                className="mt-1.5 h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-sm font-bold text-fg tabular-nums outline-none focus:border-accent"
              />
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Training Scene (Multi-select + Primary Preference) */}
      {step === 1 && (
        <div className="space-y-5">
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-bold text-subtle">平时都在哪些地方练？（可多选）</span>
              <span className="text-[11px] text-faint">已选 {scenes.length} 项</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {SCENE_PRESETS.map((sc) => {
                const isSelected = scenes.includes(sc.id);
                return (
                  <button
                    key={sc.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleScene(sc.id)}
                    className={`rounded-2xl border p-4 text-left transition active:scale-[0.98] ${
                      isSelected
                        ? 'border-accent bg-[#CCFF00]/12'
                        : 'border-contrast/10 bg-contrast/[0.03] hover:bg-contrast/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-fg">{sc.label}</span>
                      {isSelected && <Check className="h-4 w-4 text-accent" />}
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{sc.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {scenes.length > 1 && (
            <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.02] p-4">
              <div className="mb-2.5 text-xs font-bold text-secondary">
                更偏向以哪边为主？（主计划按它来排，另一边作为随时可切平替）
              </div>
              <div className="flex flex-wrap gap-2">
                {scenes.map((sid) => {
                  const info = SCENE_PRESETS.find((s) => s.id === sid);
                  if (!info) return null;
                  const active = primaryScene === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPrimaryScene(sid)}
                      className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                        active
                          ? 'bg-[#CCFF00] text-black'
                          : 'border border-contrast/10 bg-contrast/[0.03] text-subtle hover:text-fg'
                      }`}
                    >
                      {info.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Schedule & Focus Areas */}
      {step === 2 && (
        <div className="space-y-5">
          <div>
            <div className="mb-2.5 text-xs font-bold text-subtle">
              每周能稳定练几天？
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { d: 2, label: '每周 2 练', hint: '上下肢二分化' },
                { d: 3, label: '每周 3 练', hint: '经典三分化' },
                { d: 4, label: '每周 4 练', hint: '标准三分化' },
                { d: 5, label: '每周 5 练', hint: '高频三分化' },
              ].map((opt) => {
                const active = selectedFrequency === opt.d;
                return (
                  <button
                    key={opt.d}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectTrainingFrequency(opt.d)}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-accent bg-[#CCFF00] text-black'
                        : 'border-contrast/10 bg-contrast/[0.03] text-subtle hover:bg-contrast/[0.07]'
                    }`}
                  >
                    <div className={`text-sm font-extrabold ${active ? 'text-black' : 'text-fg'}`}>
                      {opt.label}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] ${active ? 'text-black/70' : 'text-faint'}`}
                    >
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.02] p-3.5">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-bold text-subtle">每周安排</span>
                <span className="text-faint tabular-nums">
                  {selectedFrequency ? `${selectedFrequency} 天训练 · ${7 - selectedFrequency} 天休息` : '尚未选择'}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_OPTIONS.map((wd) => {
                  const active = trainingWeekdays.includes(wd.id);
                  const pending = swapWeekday === wd.id;
                  const label = pending ? '待换' : active ? '训练' : selectedFrequency ? '休息' : '—';
                  return (
                    <button
                      key={wd.id}
                      type="button"
                      aria-label={`${wd.label}，${label}`}
                      aria-pressed={active}
                      disabled={!canSwapWeekdays}
                      onClick={() => selectWeekday(wd.id)}
                      className={`flex min-h-11 flex-col items-center justify-center rounded-xl border py-1 text-xs font-bold transition ${
                        pending
                          ? 'border-accent bg-[#CCFF00]/15 text-accent'
                          : active
                            ? 'border-accent bg-[#CCFF00] text-black'
                            : 'border-contrast/10 bg-contrast/[0.03] text-muted enabled:hover:text-fg'
                      }`}
                    >
                      <span>{wd.short}</span>
                      <span className="mt-0.5 whitespace-nowrap text-[9px] font-semibold opacity-80">{label}</span>
                    </button>
                  );
                })}
              </div>
              <p aria-live="polite" className="mt-2.5 text-xs leading-relaxed text-muted">
                {swapDayLabel
                  ? `已选${swapDayLabel}，点一个${swapTarget}互换。再点${swapDayLabel}可取消。`
                  : canSwapWeekdays
                    ? '先点要调整的日期，再点一天和它互换。'
                    : selectedFrequency
                      ? '调整训练频率后，可以交换训练日和休息日。'
                      : '选好训练频率，就会看到推荐的训练日和休息日。'}
              </p>
            </div>

            {trainingWeekdays.length === 3 && (
              <div className="mt-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.02] p-3.5">
                <div className="mb-2 text-[11px] font-bold text-subtle">
                  每周 3 练，你更喜欢哪种循环方式？
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      id: 'upper_lower' as const,
                      title: '上下肢交替滚动（2 日循环）',
                      desc: '第1周 上-下-上，第2周 下-上-下；每 4–5 天练一次，巩固发力更快',
                    },
                    {
                      id: 'ppl' as const,
                      title: '经典推 / 拉 / 腿（3 日循环）',
                      desc: '每周固定推、拉、腿各一天；部位专注、节奏最清晰好坚持',
                    },
                  ].map((opt) => {
                    const active = splitPreference === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSplitPreference(opt.id)}
                        className={`rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-accent bg-[#CCFF00]/12'
                            : 'border-contrast/10 bg-contrast/[0.02] hover:bg-contrast/[0.05]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-fg">
                          <span>{opt.title}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-accent" />}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {trainingWeekdays.length >= 4 && (
              <div className="mt-2.5 px-1 text-[11px] text-muted">
                每周 {trainingWeekdays.length} 练将采用「推 / 拉 / 下肢」3 日顺延轮转（如本周 推-拉-腿-推，下周 拉-腿-推-拉），让每个部位每{' '}
                {trainingWeekdays.length === 4 ? '5' : '4'} 天刺激一次。
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 text-xs font-bold text-subtle">每次训练可用时长</div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { m: 40, label: '30–45 分钟', hint: '精简高效' },
                { m: 55, label: '45–60 分钟', hint: '标准推荐' },
                { m: 75, label: '60–90 分钟', hint: '充足容量' },
              ].map((opt) => {
                const active = sessionDurationMin === opt.m;
                return (
                  <button
                    key={opt.m}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSessionDurationMin(opt.m)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      active
                        ? 'border-accent bg-[#CCFF00]/15 text-fg'
                        : 'border-contrast/10 bg-contrast/[0.03] text-muted hover:text-fg'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] text-faint">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-subtle">
                想重点强化的部位（选填，不选则全身均衡安排）
              </span>
              <span className="shrink-0 text-[11px] text-faint">
                {focusAreas.length}/3
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {FOCUS_AREA_PRESETS.map((area) => {
                const active = focusAreas.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => {
                      if (active) {
                        setFocusAreas(focusAreas.filter((a) => a !== area));
                      } else if (focusAreas.length < 3) {
                        setFocusAreas([...focusAreas, area]);
                      } else {
                        showToast('一次最多聚焦 3 个部位，避免单次训练过长影响恢复', 'info');
                      }
                    }}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-[#CCFF00] text-black'
                        : 'border border-contrast/10 bg-contrast/[0.03] text-muted hover:text-fg'
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Experience & Injury Guardrails */}
      {step === 3 && (
        <div className="space-y-5">
          <div>
            <div className="mb-2.5 text-xs font-bold text-subtle">你目前的训练基础</div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                { id: 'beginner' as const, label: '新手入门', desc: '0–6个月，先学发力与安全模式' },
                { id: 'intermediate' as const, label: '有一定基础', desc: '半年–2年，能稳定做复合动作' },
                { id: 'advanced' as const, label: '中高阶训练者', desc: '2年以上，追求细节与周期递进' },
              ].map((opt) => {
                const active = level === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLevel(opt.id)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-accent bg-[#CCFF00]/15'
                        : 'border-contrast/10 bg-contrast/[0.03] hover:bg-contrast/[0.06]'
                    }`}
                  >
                    <div className="text-sm font-bold text-fg">{opt.label}</div>
                    <div className="mt-1 text-[11px] text-muted">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2.5 text-xs font-bold text-danger">
              有没有以下关节不适或旧伤？（选填，会自动开启针对性热身与动作保护）
            </div>
            <div className="flex flex-wrap gap-2">
              {INJURY_PRESETS.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => toggleItem(injuries, item, setInjuries)}
                  className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                    injuries.includes(item)
                      ? 'bg-[#FA114F] text-black'
                      : 'border border-contrast/10 bg-contrast/[0.03] text-muted hover:text-fg'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Footer */}
      <div className={`border-t border-contrast/[0.06] ${embedded ? sheetActions : 'pt-5'}`}>
        {step < STEP_LABELS.length - 1 ? (
          <div className="flex items-center justify-between gap-2.5">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-5 text-[14px] font-semibold text-fg transition active:scale-[0.97]"
              >
                <ArrowLeft className="size-4" />
                <span>上一步</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              {hasPlanHistory && (
                <button
                  key="save-only-mid-btn"
                  type="button"
                  disabled={savingOnly}
                  onClick={handleSaveProfileOnly}
                  className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold text-muted transition hover:text-fg disabled:opacity-50"
                >
                  {savingOnly ? '保存中...' : '仅保存档案'}
                </button>
              )}
              <button
                key="next-step-btn"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  goToStep(step + 1);
                }}
                className="volt-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-6 text-[14px]"
              >
                <span>下一步</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          /* Clean inverted-pyramid (倒品字) footer: 2 equal buttons on top + full-width primary CTA below */
          <div className="space-y-2.5">
            <div className={hasExistingProfile ? 'grid grid-cols-2 gap-2.5' : 'flex'}>
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-4 text-[14px] font-semibold text-fg transition active:scale-[0.97]"
              >
                <ArrowLeft className="size-4" />
                <span>上一步</span>
              </button>
              {hasExistingProfile && (
                <button
                  key="save-only-end-btn"
                  type="button"
                  disabled={savingOnly}
                  onClick={handleSaveProfileOnly}
                  className="inline-flex min-h-11 w-full items-center justify-center whitespace-nowrap rounded-full bg-raised px-4 text-[14px] font-semibold text-secondary transition active:scale-[0.97] disabled:opacity-50"
                >
                  {savingOnly ? '保存中...' : '仅保存档案'}
                </button>
              )}
            </div>
            <button
              key="submit-profile-btn"
              type="button"
              disabled={saving}
              onClick={() => handleSaveAndGenerate()}
              className="volt-btn inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] disabled:opacity-50"
            >
              <Sparkles className={`size-4 ${saving ? 'animate-spin' : ''}`} />
              <span>
                {saving
                  ? '正在生成计划...'
                  : hasPlanHistory
                    ? '重新生成并预览计划'
                    : '生成并预览计划'}
              </span>
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
