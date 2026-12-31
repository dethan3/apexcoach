import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Flame,
  SlidersHorizontal,
  Utensils,
} from 'lucide-react';
import { api } from '../api';
import { BottomSheet } from '../components/BottomSheet';
import { showToast } from '../components/Toast';
import { TrainingPlanManager } from '../components/TrainingPlanManager';
import { VideoDemoBadge } from '../components/VideoDemoBadge';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { parseDayLabel } from '../local/dayLabel';
import {
  CHALLENGE_DAYS,
  CHALLENGE_TITLE,
  challengeDay,
  getFatLossChallenge,
  isSummaryChallengeHidden,
  setSummaryChallengeHidden,
  type FatLossChallenge,
} from '../local/fatLossChallenge';

interface Props {
  userId: string;
  hasProfile: boolean;
  initialSubTab?: 'training' | 'nutrition';
  initialMacroMode?: 'training_day' | 'rest_day';
  initialPlanId?: string;
  intentNonce?: number;
  trainingDataRevision: number;
  onGoToProfile: (subTab: 'training' | 'nutrition') => void;
  onOpenChallenge?: () => void;
  onPlansChanged?: () => void;
}

function formatPortionEstimate(food: string, amount: number, unit: string): { label: string; portion: string } {
  if (food.includes('燕麦')) {
    const spoons = Math.max(2, Math.round(amount / 15));
    return { label: '燕麦 / 全麦主食', portion: `约 ${spoons} 勺` };
  }
  if (food.includes('全蛋')) {
    return { label: '鸡蛋', portion: `${amount} 个` };
  }
  if (food.includes('坚果')) {
    return { label: '原味坚果', portion: amount >= 15 ? '约 1 小把' : '约半小把' };
  }
  if (food.includes('蓝莓') || food.includes('西红柿')) {
    return { label: '低糖水果', portion: '约 1 小捧' };
  }
  if (food.includes('生米')) {
    const cooked = Math.round(amount * 2.5);
    const bowls = Math.max(0.5, Math.round((cooked / 170) * 2) / 2);
    return { label: '主食（米饭 / 杂粮）', portion: `约 ${bowls} 碗熟饭` };
  }
  if (food.includes('红薯')) {
    const pieces = Math.max(0.5, Math.round((amount / 250) * 2) / 2);
    return { label: '粗粮主食', portion: `约 ${pieces} 个红薯` };
  }
  if (food.includes('鸡') || food.includes('牛肉')) {
    const palms = Math.max(1, Math.round((amount / 120) * 2) / 2);
    return {
      label: food.includes('牛肉') ? '牛肉 / 瘦肉' : '鸡肉 / 鱼虾',
      portion: `约 ${palms} 掌心`,
    };
  }
  if (food.includes('油')) {
    const spoons = Math.max(0.5, Math.round((amount / 10) * 2) / 2);
    return { label: '烹调油', portion: `约 ${spoons} 勺` };
  }
  if (food.includes('蔬菜')) {
    return { label: '深色蔬菜', portion: '约 2 捧' };
  }
  return { label: food, portion: `${amount} ${unit}` };
}

export function PlansView({
  userId,
  hasProfile,
  initialSubTab,
  initialMacroMode,
  initialPlanId,
  intentNonce,
  onGoToProfile,
  onOpenChallenge,
  onPlansChanged,
  trainingDataRevision,
}: Props) {
  const { data: bundle, loading, reload: reloadPlans } = useCachedQuery<{
    plans: Awaited<ReturnType<typeof api.getPlans>>;
    challenge: FatLossChallenge | null;
  }>({
    cacheKey: `plans:${userId}`,
    query: async () => {
      const [plans, challenge] = await Promise.all([
        api.getPlans(userId),
        getFatLossChallenge(userId),
      ]);
      return { plans, challenge };
    },
    deps: [userId, trainingDataRevision],
    onError: (err) =>
      showToast(err instanceof Error ? err.message : '加载规划失败，请稍后重试', 'error'),
  });
  const data = bundle?.plans ?? null;
  const challenge = bundle?.challenge ?? null;
  const [subTab, setSubTab] = useState<'training' | 'nutrition'>(initialSubTab ?? 'training');
  const [proNutritionMode, setProNutritionMode] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [planNotesOpen, setPlanNotesOpen] = useState(false);
  const [nutritionDetailsOpen, setNutritionDetailsOpen] = useState(false);
  const [warmupsOpen, setWarmupsOpen] = useState(false);
  const [expandedExKey, setExpandedExKey] = useState<string | null>(null);
  const [summaryChallengeHidden, setSummaryChallengeHiddenState] = useState(() =>
    isSummaryChallengeHidden(),
  );
  const [selectedPlanId, setSelectedPlanId] = useState(initialPlanId);
  const [selectedDay, setSelectedDay] = useState(0);
  const [macroMode, setMacroMode] = useState<'training_day' | 'rest_day' | 'high_carb_refeed_day'>(
    initialMacroMode ?? 'training_day',
  );

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
    if (initialMacroMode) setMacroMode(initialMacroMode);
    if (initialPlanId) selectRoutine(initialPlanId);
  }, [initialSubTab, initialMacroMode, initialPlanId, intentNonce]);

  function selectRoutine(planId: string) {
    setSelectedPlanId(planId);
    setSelectedDay(0);
    setWarmupsOpen(false);
    setExpandedExKey(null);
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="h-11 animate-pulse rounded-xl bg-surface" />
        <div className="h-64 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const routines = data?.training_plans ?? [];
  const tp = routines.find((plan) => plan.plan_id === selectedPlanId) ?? data?.training_plan;
  const multiRoutine = routines.length > 1;
  const np = data?.nutrition_plan;

  const planTabs = (
    <div className="flex items-center justify-between gap-2.5">
      <div
        role="group"
        aria-label="规划类型"
        className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-surface p-1 sm:inline-grid sm:flex-none sm:w-auto"
      >
        <button
          type="button"
          aria-pressed={subTab === 'training'}
          onClick={() => setSubTab('training')}
          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold transition sm:px-5 ${
            subTab === 'training' ? 'bg-fg text-canvas' : 'text-muted hover:text-fg'
          }`}
        >
          <Calendar className="size-4" aria-hidden="true" />
          <span>训练计划</span>
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'nutrition'}
          onClick={() => setSubTab('nutrition')}
          className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold transition sm:px-5 ${
            subTab === 'nutrition' ? 'bg-fg text-canvas' : 'text-muted hover:text-fg'
          }`}
        >
          <Utensils className="size-4" />
          <span>饮食参考</span>
        </button>
      </div>
      {hasProfile && (
        <button
          type="button"
          onClick={() => setManageOpen(true)}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-[13px] font-semibold text-fg transition active:bg-raised"
        >
          <SlidersHorizontal className="size-3.5 text-muted" aria-hidden="true" />
          <span>管理</span>
        </button>
      )}
    </div>
  );

  const manageSheet = manageOpen && (
    <BottomSheet
      title="管理训练计划"
      onClose={() => setManageOpen(false)}
      tall
      desktopCentered
      swipeToClose
    >
      <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-4">
        <TrainingPlanManager
          userId={userId}
          onChanged={() => {
            onPlansChanged?.();
            void reloadPlans();
          }}
        />
        <button
          type="button"
          onClick={() => {
            setManageOpen(false);
            onGoToProfile(subTab);
          }}
          className="volt-btn flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px]"
        >
          <span>定制新训练计划</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </BottomSheet>
  );

  const challengeDayNum = challenge ? challengeDay(challenge.startDate) : 0;
  const challengeStatusLabel = challenge?.withdrawnOn
    ? '已退出'
    : challengeDayNum > CHALLENGE_DAYS
      ? '已结束'
      : challengeDayNum > 0
        ? `第 ${challengeDayNum}/${CHALLENGE_DAYS} 天`
        : `${CHALLENGE_DAYS} 天限时`;

  const challengeSection = onOpenChallenge ? (
    <section className="space-y-2.5 pt-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-[13px] font-medium text-muted">限时活动</span>
        {summaryChallengeHidden && (
          <button
            type="button"
            onClick={() => {
              setSummaryChallengeHidden(false);
              setSummaryChallengeHiddenState(false);
              showToast('已恢复在摘要页显示', 'success');
            }}
            className="text-[12px] font-medium text-accent"
          >
            恢复在摘要页显示
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onOpenChallenge}
        className="apple-card flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition active:bg-raised"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
            <Flame className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-fg">{CHALLENGE_TITLE}</div>
            <div className="mt-0.5 text-[12px] text-muted tabular-nums">
              阶段性有氧挑战 · {challengeStatusLabel}
            </div>
          </div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </button>
    </section>
  ) : null;

  if (subTab === 'training' ? !tp : !np) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        {planTabs}
        <section className="apple-card p-6">
          <h2 className="text-[22px] font-bold tracking-tight text-fg">
            {subTab === 'training' ? '还没有训练计划' : '还没有饮食参考'}
          </h2>
          <p className="mt-1.5 text-[14px] text-muted">
            {subTab === 'training' ? '按目标和器械生成专属计划' : '完善体重信息后自动核算热量'}
          </p>
          <button
            type="button"
            onClick={() => onGoToProfile(subTab)}
            className="volt-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px]"
          >
            <span>{subTab === 'training' ? '添加训练计划' : '完善训练档案'}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
        {subTab === 'training' && challengeSection}
        {manageSheet}
      </div>
    );
  }

  const activeMacros = np?.payload[macroMode] ?? np?.payload.training_day;
  const activeMeals =
    macroMode === 'rest_day'
      ? (np?.payload.rest_day_meals ?? np?.payload.meals ?? [])
      : macroMode === 'high_carb_refeed_day'
        ? (np?.payload.high_carb_meals ?? np?.payload.meals ?? [])
        : (np?.payload.meals ?? []);
  const currentDay = tp?.payload.days[selectedDay];
  const parsedCurrentDay = currentDay ? parseDayLabel(currentDay.day_label) : null;
  const currentDayTotalSets =
    currentDay?.exercises.reduce((sum, ex) => sum + ex.sets, 0) ?? 0;

  const macroKcal = activeMacros
    ? {
        carbs: activeMacros.carbs_g * 4,
        protein: activeMacros.protein_g * 4,
        fat: activeMacros.fat_g * 9,
      }
    : null;
  const macroTotalKcal = macroKcal
    ? Math.max(1, macroKcal.carbs + macroKcal.protein + macroKcal.fat)
    : 1;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {planTabs}

      {subTab === 'training' && tp && (
        <div className="space-y-5">
          {multiRoutine && (
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
              {routines.map((plan) => (
                <button
                  key={plan.plan_id}
                  type="button"
                  onClick={() => selectRoutine(plan.plan_id)}
                  aria-pressed={tp.plan_id === plan.plan_id}
                  className={`min-h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition ${
                    tp.plan_id === plan.plan_id
                      ? 'bg-fg text-canvas'
                      : 'bg-surface text-muted hover:text-fg'
                  }`}
                >
                  {plan.title}
                </button>
              ))}
            </div>
          )}

          {/* Naked Plan Header on Canvas */}
          <div className="flex items-start justify-between gap-3 px-1">
            <div className="min-w-0">
              <h2 className="text-[22px] font-bold tracking-tight text-fg">
                {tp.payload.split_type}
              </h2>
              <p className="mt-1 text-[13px] text-muted">{tp.payload.weekly_frequency}</p>
            </div>
            {(tp.payload.assessment_summary || tp.payload.safety_guardrails.length > 0) && (
              <button
                type="button"
                onClick={() => setPlanNotesOpen(true)}
                className="inline-flex min-h-9 shrink-0 items-center gap-0.5 text-[13px] font-medium text-muted transition hover:text-fg"
              >
                <span>说明</span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Clean Day Selector */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {tp.payload.days.map((d, idx) => {
              const parsed = parseDayLabel(d.day_label);
              return (
                <button
                  key={d.day_index}
                  type="button"
                  onClick={() => {
                    setSelectedDay(idx);
                    setExpandedExKey(null);
                    setWarmupsOpen(false);
                  }}
                  className={`min-h-9 shrink-0 rounded-full px-4 text-[13px] font-semibold transition ${
                    selectedDay === idx
                      ? 'bg-fg text-canvas'
                      : 'bg-surface text-muted hover:text-fg'
                  }`}
                >
                  {parsed.dayTag ? `${parsed.dayTag} · ${parsed.title}` : parsed.title}
                </button>
              );
            })}
          </div>

          {currentDay && (
            <div className="space-y-4">
              {/* Quiet Focus & Volume Strip */}
              {parsedCurrentDay && (
                <div className="flex flex-wrap items-center gap-1.5 px-1 text-[12px] text-muted tabular-nums">
                  {parsedCurrentDay.muscles.map((muscle) => (
                    <span
                      key={muscle}
                      className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-subtle"
                    >
                      {muscle}
                    </span>
                  ))}
                  <span className={parsedCurrentDay.muscles.length > 0 ? 'ml-0.5' : ''}>
                    {currentDay.exercises.length} 个动作 · {currentDayTotalSets} 组
                  </span>
                </div>
              )}

              {/* Quiet Collapsible Warmups */}
              {currentDay.warmups.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setWarmupsOpen((v) => !v)}
                    className="flex min-h-10 w-full items-center justify-between px-1 text-left"
                  >
                    <span className="text-[13px] font-medium text-muted">
                      练前热身 · {currentDay.warmups.length} 项
                    </span>
                    <ChevronDown
                      className={`size-4 text-faint transition-transform ${
                        warmupsOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {warmupsOpen && (
                    <div className="apple-card mt-2 divide-y divide-contrast/[0.06] px-4">
                      {currentDay.warmups.map((w, i) => (
                        <div key={i} className="flex items-center justify-between gap-3 py-3.5">
                          <div className="min-w-0">
                            <div className="text-[15px] font-semibold text-fg">
                              {w.name}{' '}
                              <span className="ml-1.5 text-[13px] font-normal text-muted">
                                {w.prescription}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[12px] text-muted">{w.purpose}</p>
                          </div>
                          <VideoDemoBadge
                            demo={w.video_demo}
                            cardId={w.card_id}
                            exerciseName={w.name}
                            cues={w.purpose ? [w.purpose] : undefined}
                            iconOnly
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Scannable Exercise List — Clean rows, tap for cues/alternatives */}
              <div className="apple-card divide-y divide-contrast/[0.06] px-4">
                {currentDay.exercises.map((ex, idx) => {
                  const isOpen = expandedExKey === ex.exercise_key;
                  return (
                    <div key={ex.exercise_key} className="py-1">
                      <div className="flex items-center justify-between gap-2.5 py-3">
                        <button
                          type="button"
                          onClick={() => setExpandedExKey(isOpen ? null : ex.exercise_key)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-2">
                              <span className="text-[12px] font-medium text-muted tabular-nums">
                                0{idx + 1}
                              </span>
                              <h3 className="truncate text-[15px] font-semibold text-fg">
                                {ex.name}
                              </h3>
                            </div>
                            <div className="mt-0.5 pl-6 text-[13px] text-muted tabular-nums">
                              {ex.sets} 组 × {ex.rep_range} 次
                            </div>
                          </div>
                          <ChevronDown
                            className={`size-4 shrink-0 text-faint transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        <VideoDemoBadge
                          demo={ex.video_demo}
                          cardId={ex.card_id}
                          exerciseName={ex.name}
                          cues={ex.cues}
                          iconOnly
                        />
                      </div>

                      {isOpen && (
                        <div className="space-y-3 pb-3.5 pl-6 text-[13px]">
                          <div className="text-muted">
                            {ex.target_muscle} · 组间休息 {ex.rest_sec}s
                          </div>
                          <div className="text-subtle">{ex.progression_rule}</div>
                          {ex.cues.length > 0 && (
                            <ul className="list-disc space-y-1 pl-4 text-[12px] text-muted">
                              {ex.cues.map((c, i) => (
                                <li key={i}>{c}</li>
                              ))}
                            </ul>
                          )}
                          {ex.alternatives && ex.alternatives.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <div className="text-[12px] text-faint">平替动作</div>
                              {ex.alternatives.map((alt, aIdx) => (
                                <div
                                  key={`${alt.name}-${aIdx}`}
                                  className="flex items-center justify-between gap-2 rounded-xl bg-raised px-3 py-2"
                                >
                                  <span className="text-[13px] font-medium text-fg">
                                    {alt.name}
                                  </span>
                                  <VideoDemoBadge
                                    demo={alt.video_demo}
                                    cardId={alt.card_id}
                                    iconOnly
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {challengeSection}

          {/* Plan Assessment & Safety Sheet */}
          {planNotesOpen && (
            <BottomSheet
              title="计划说明与安全提示"
              onClose={() => setPlanNotesOpen(false)}
              tall
              desktopCentered
              swipeToClose
            >
              <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-4 text-[13px]">
                {tp.payload.assessment_summary && (
                  <div className="space-y-3 rounded-[18px] bg-raised p-4">
                    {tp.payload.assessment_summary.coach_note && (
                      <p className="leading-relaxed text-fg">
                        {tp.payload.assessment_summary.coach_note}
                      </p>
                    )}
                    <p className="leading-relaxed text-muted">
                      {tp.payload.assessment_summary.recommended_split_reason}
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center tabular-nums">
                      <div className="rounded-xl bg-surface py-2.5">
                        <div className="text-[11px] text-muted">热身</div>
                        <div className="mt-0.5 font-semibold text-fg">
                          {tp.payload.assessment_summary.warmup_duration_min.split('（')[0]}
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface py-2.5">
                        <div className="text-[11px] text-muted">耗时</div>
                        <div className="mt-0.5 font-semibold text-fg">
                          约 {tp.payload.assessment_summary.session_duration_min} 分
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface py-2.5">
                        <div className="text-[11px] text-muted">频率</div>
                        <div className="mt-0.5 font-semibold text-fg">
                          每周 {tp.payload.assessment_summary.recommended_days_per_week} 练
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {tp.payload.safety_guardrails.length > 0 && (
                  <div>
                    <div className="mb-2 px-1 text-[13px] font-semibold text-danger">防伤提示</div>
                    <ul className="list-disc space-y-1.5 rounded-[18px] bg-raised py-4 pl-8 pr-4 text-subtle">
                      {tp.payload.safety_guardrails.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </BottomSheet>
          )}
        </div>
      )}

      {subTab === 'nutrition' && np && activeMacros && (
        <div className="space-y-6">
          {/* Serene Hero Calorie Card */}
          <section className="apple-card p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-muted">每日参考热量</span>
              <div className="inline-flex rounded-full bg-raised p-0.5 text-[12px] font-semibold">
                <button
                  type="button"
                  onClick={() => setMacroMode('training_day')}
                  className={`rounded-full px-3 py-1 transition ${
                    macroMode === 'training_day' ? 'bg-fg text-canvas' : 'text-muted'
                  }`}
                >
                  训练日
                </button>
                <button
                  type="button"
                  onClick={() => setMacroMode('rest_day')}
                  className={`rounded-full px-3 py-1 transition ${
                    macroMode === 'rest_day' ? 'bg-fg text-canvas' : 'text-muted'
                  }`}
                >
                  休息日
                </button>
                {proNutritionMode && np.payload.high_carb_refeed_day && (
                  <button
                    type="button"
                    onClick={() => setMacroMode('high_carb_refeed_day')}
                    className={`rounded-full px-3 py-1 transition ${
                      macroMode === 'high_carb_refeed_day'
                        ? 'bg-[#FF9F0A] text-black'
                        : 'text-muted'
                    }`}
                  >
                    高碳日
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 tabular-nums">
              <span className="text-[36px] font-bold leading-none tracking-tight text-fg">
                {activeMacros.calories_kcal.toLocaleString()}
              </span>
              <span className="ml-1.5 text-[14px] font-medium text-muted">kcal</span>
            </div>

            {macroKcal && (
              <div
                className="mt-4 flex h-[3px] w-full overflow-hidden rounded-full bg-raised"
                aria-hidden="true"
              >
                <div
                  className="bg-sky-400"
                  style={{ width: `${(macroKcal.carbs / macroTotalKcal) * 100}%` }}
                />
                <div
                  className="bg-[#CCFF00]"
                  style={{ width: `${(macroKcal.protein / macroTotalKcal) * 100}%` }}
                />
                <div
                  className="bg-amber-400"
                  style={{ width: `${(macroKcal.fat / macroTotalKcal) * 100}%` }}
                />
              </div>
            )}

            {/* Clean 3-column Macro Numbers directly on card (no nested boxes) */}
            <div className="mt-4 grid grid-cols-3 divide-x divide-contrast/[0.06] pt-1 tabular-nums">
              <div className="pr-3">
                <div className="flex items-center gap-1.5 text-[12px] text-muted">
                  <span className="size-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                  <span>碳水</span>
                </div>
                <div className="mt-1 text-[18px] font-bold text-fg">{activeMacros.carbs_g}g</div>
              </div>
              <div className="px-3">
                <div className="flex items-center gap-1.5 text-[12px] text-muted">
                  <span className="size-1.5 rounded-full bg-[#CCFF00]" aria-hidden="true" />
                  <span>蛋白</span>
                </div>
                <div className="mt-1 text-[18px] font-bold text-fg">{activeMacros.protein_g}g</div>
              </div>
              <div className="pl-3">
                <div className="flex items-center gap-1.5 text-[12px] text-muted">
                  <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                  <span>脂肪</span>
                </div>
                <div className="mt-1 text-[18px] font-bold text-fg">{activeMacros.fat_g}g</div>
              </div>
            </div>
          </section>

          {/* Clean Scannable Meals List */}
          <div>
            <div className="mb-2.5 flex items-center justify-between px-1">
              <h3 className="text-[13px] font-medium text-muted">三餐参考</h3>
              <button
                type="button"
                onClick={() => {
                  const next = !proNutritionMode;
                  setProNutritionMode(next);
                  if (!next && macroMode === 'high_carb_refeed_day') setMacroMode('training_day');
                }}
                className="text-[13px] font-medium text-accent"
              >
                {proNutritionMode ? '切换份量估算' : '精确克重'}
              </button>
            </div>
            <div className="apple-card divide-y divide-contrast/[0.06] px-5">
              {activeMeals.map((m, idx) => (
                <div key={idx} className="py-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-[15px] font-semibold text-fg">
                      {proNutritionMode
                        ? m.meal_name
                        : idx === 0
                          ? '早餐'
                          : idx === 1
                            ? '午餐 / 练后餐'
                            : '晚餐'}
                    </div>
                    <span className="text-[12px] text-muted">{m.timing}</span>
                  </div>
                  <div className="mt-2.5 space-y-1.5 text-[13px]">
                    {m.items.map((item, i) => {
                      const est = formatPortionEstimate(item.food, item.amount_g, item.unit);
                      return (
                        <div key={i} className="flex items-baseline justify-between gap-3">
                          <span className="text-subtle">
                            {proNutritionMode ? item.food : est.label}
                          </span>
                          <span className="shrink-0 font-medium text-fg tabular-nums">
                            {proNutritionMode ? `${item.amount_g} ${item.unit}` : est.portion}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Progressive Disclosure Row for Hydration, Supplements & Execution Rules */}
          <button
            type="button"
            onClick={() => setNutritionDetailsOpen(true)}
            className="apple-card flex min-h-14 w-full items-center justify-between px-5 text-left transition active:bg-raised"
          >
            <span className="text-[15px] font-semibold text-fg">饮水、补剂与执行细则</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>

          {nutritionDetailsOpen && (
            <BottomSheet
              title="饮水、补剂与细则"
              onClose={() => setNutritionDetailsOpen(false)}
              tall
              desktopCentered
              swipeToClose
            >
              <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-4 text-[13px]">
                <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised px-4">
                  {np.payload.hydration_liters && (
                    <div className="flex justify-between py-3.5">
                      <span className="text-muted">每日饮水</span>
                      <span className="font-semibold text-fg">
                        {np.payload.hydration_liters.join('–')}L（{np.payload.hydration_cutoff}）
                      </span>
                    </div>
                  )}
                  {np.payload.daily_salt_g != null && (
                    <div className="flex justify-between py-3.5">
                      <span className="text-muted">每日食盐</span>
                      <span className="font-semibold text-fg">
                        {np.payload.daily_salt_g}g（练前 {np.payload.preworkout_salt_g}g）
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-3.5">
                    <span className="text-muted">每日蔬菜</span>
                    <span className="font-semibold text-fg">
                      {np.payload.vegetables_g.join('–')}g
                    </span>
                  </div>
                </div>

                {np.payload.supplements.length > 0 && (
                  <div>
                    <div className="mb-2 px-1 text-[13px] font-semibold text-muted">基础补剂</div>
                    <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised px-4">
                      {np.payload.supplements.map((s, i) => (
                        <div key={i} className="py-3.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-fg">{s.name}</span>
                            <span className="text-[12px] text-accent">{s.dosage}</span>
                          </div>
                          <div className="mt-0.5 text-[12px] text-muted">
                            {s.timing} · {s.note}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {np.payload.execution_rules && np.payload.execution_rules.length > 0 && (
                  <div>
                    <div className="mb-2 px-1 text-[13px] font-semibold text-muted">执行原则</div>
                    <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised px-4">
                      {np.payload.execution_rules.map((rule, i) => (
                        <div key={i} className="py-3.5">
                          <div className="font-semibold text-fg">{rule.title}</div>
                          <p className="mt-1 leading-relaxed text-muted">{rule.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </BottomSheet>
          )}
        </div>
      )}

      {manageSheet}
    </div>
  );
}
