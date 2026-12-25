import { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Droplets,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { api } from '../api';
import { showToast } from '../components/Toast';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

interface Props {
  userId: string;
  hasProfile: boolean;
  initialSubTab?: 'training' | 'nutrition';
  initialMacroMode?: 'training_day' | 'rest_day';
  initialPlanId?: string;
  intentNonce?: number;
  trainingDataRevision: number;
  onGoToProfile: (subTab: 'training' | 'nutrition') => void;
}

function formatPortionEstimate(food: string, amount: number, unit: string): { label: string; portion: string } {
  if (food.includes('燕麦')) {
    const spoons = Math.max(2, Math.round(amount / 15));
    return { label: '燕麦 / 全麦主食', portion: `约 ${spoons} 满勺干燕麦（或 2 片全麦吐司）` };
  }
  if (food.includes('全蛋')) {
    return { label: '鸡蛋', portion: `${amount} 个` };
  }
  if (food.includes('坚果')) {
    return { label: '原味坚果', portion: amount >= 15 ? '约 1 小把' : '约半小把' };
  }
  if (food.includes('蓝莓') || food.includes('西红柿')) {
    return { label: '低糖水果', portion: '约 1 小捧（蓝莓 / 圣女果 / 苹果半个）' };
  }
  if (food.includes('生米')) {
    const cooked = Math.round(amount * 2.5);
    const bowls = Math.max(0.5, Math.round((cooked / 170) * 2) / 2);
    return { label: '主食（米饭 / 面条 / 杂粮）', portion: `约 ${bowls} 碗熟米饭` };
  }
  if (food.includes('红薯')) {
    const pieces = Math.max(0.5, Math.round((amount / 250) * 2) / 2);
    return { label: '粗粮主食（红薯 / 玉米 / 土豆）', portion: `约 ${pieces} 个中等红薯（或 1 根甜玉米）` };
  }
  if (food.includes('鸡') || food.includes('牛肉')) {
    const palms = Math.max(1, Math.round((amount / 120) * 2) / 2);
    return {
      label: food.includes('牛肉') ? '优质蛋白（牛肉 / 瘦肉 / 豆制品）' : '优质蛋白（鸡肉 / 鱼虾 / 瘦肉）',
      portion: `约 ${palms} 掌心份量`,
    };
  }
  if (food.includes('油')) {
    const spoons = Math.max(0.5, Math.round((amount / 10) * 2) / 2);
    return { label: '烹调油', portion: `约 ${spoons} 瓷勺（外食避开红油汤汁即可）` };
  }
  if (food.includes('蔬菜')) {
    return { label: '蔬菜', portion: '约 2 捧青菜（尽量多吃深色绿叶菜）' };
  }
  return { label: food, portion: `${amount} ${unit}` };
}

const MEAL_CASUAL_TIPS = [
  '外食/赶时间：全麦三明治或 2 个水煮蛋 + 1 杯无糖豆浆/牛奶 + 1 个小玉米就能搞定。',
  '食堂/外卖参考：1 份白切鸡/卤牛肉/清蒸鱼 + 正常米饭 + 1 份清炒时蔬，少淋浓油酱汁。',
  '晚餐轻松吃：瘦肉/鱼虾/豆腐为主 + 适量粗粮 + 多吃蔬菜，睡前 3 小时吃完更好睡。',
];

export function PlansView({
  userId,
  hasProfile,
  initialSubTab,
  initialMacroMode,
  initialPlanId,
  intentNonce,
  onGoToProfile,
  trainingDataRevision,
}: Props) {
  const [subTab, setSubTab] = useState<'training' | 'nutrition'>(initialSubTab ?? 'training');
  const [proNutritionMode, setProNutritionMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [expandedWarmupIdx, setExpandedWarmupIdx] = useState<number | null>(null);
  const [expandedExKey, setExpandedExKey] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    void api.getPlans(userId).then((result) => {
      if (active) setData(result);
    }).catch((err) => {
      if (active) showToast(err instanceof Error ? err.message : '加载规划失败，请稍后重试', 'error');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId, trainingDataRevision]);

  function selectRoutine(planId: string) {
    setSelectedPlanId(planId);
    setSelectedDay(0);
    setNotesExpanded(false);
    setExpandedWarmupIdx(null);
    setExpandedExKey(null);
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-64 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const routines = data?.training_plans ?? [];
  const tp = routines.find((plan) => plan.plan_id === selectedPlanId) ?? data?.training_plan;
  const multiRoutine = routines.length > 1;
  const np = data?.nutrition_plan;

  const planTabs = (
    <div role="group" aria-label="规划类型" className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 sm:inline-grid sm:w-auto">
      <button
        type="button"
        aria-pressed={subTab === 'training'}
        onClick={() => setSubTab('training')}
        className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-5 text-[13px] font-semibold transition ${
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
        className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-5 text-[13px] font-semibold transition ${
          subTab === 'nutrition' ? 'bg-fg text-canvas' : 'text-muted hover:text-fg'
        }`}
      >
        <Utensils className="size-4" />
        <span>饮食与补剂</span>
      </button>
    </div>
  );

  if (subTab === 'training' ? !tp : !np) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        {planTabs}
        <section className="apple-card p-5 sm:p-6">
          <h2 className="text-xl font-black tracking-tight text-fg">
            {subTab === 'training' ? '暂无训练计划' : '暂无饮食计划'}
          </h2>
          <button
            type="button"
            onClick={() => onGoToProfile(subTab)}
            className="mt-3 min-h-11 text-sm font-bold text-accent"
          >
            {hasProfile ? '查看训练档案' : '创建训练档案'}
          </button>
        </section>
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
  const totalKcal = activeMacros ? Math.max(1, activeMacros.calories_kcal) : 1;
  const carbPct = activeMacros ? Math.round(((activeMacros.carbs_g * 4) / totalKcal) * 100) : 0;
  const protPct = activeMacros ? Math.round(((activeMacros.protein_g * 4) / totalKcal) * 100) : 0;
  const fatPct = Math.max(0, 100 - carbPct - protPct);

  return (
    <div className="space-y-5">
      {planTabs}

      {subTab === 'training' && tp && (
        <div className="space-y-4">
          {multiRoutine && (
            <div className="flex flex-wrap items-center gap-2">
              {routines.map((plan) => (
                <button key={plan.plan_id} type="button" onClick={() => selectRoutine(plan.plan_id)}
                  aria-pressed={tp.plan_id === plan.plan_id}
                  className="min-h-10 rounded-full border border-contrast/15 px-3 text-left text-xs font-bold text-fg aria-pressed:border-accent">
                  {plan.title}
                </button>
              ))}
            </div>
          )}
          <div className="apple-card p-4 sm:p-5">
            <h2 className="text-lg font-black tracking-tight text-fg sm:text-xl">{tp.payload.split_type}</h2>
            <p className="mt-0.5 text-xs text-muted">{tp.payload.weekly_frequency}</p>

            {/* Collapsible Assessment & Safety Guardrails (collapsed by default to save mobile height) */}
            {(tp.payload.assessment_summary || tp.payload.safety_guardrails.length > 0) && (
              <div className="mt-3.5 border-t border-contrast/[0.07] pt-3">
                <button
                  type="button"
                  onClick={() => setNotesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-bold text-subtle transition hover:text-fg"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-accent" />
                    <span>初评说明与防伤提示</span>
                  </span>
                  {notesExpanded ? (
                    <ChevronUp className="h-4 w-4 text-muted" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted" />
                  )}
                </button>

                {notesExpanded && (
                  <div className="mt-3 space-y-3">
                    {tp.payload.assessment_summary && (
                      <div className="space-y-2 rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-3.5 text-xs">
                        {tp.payload.assessment_summary.coach_note && (
                          <p className="leading-relaxed text-secondary">
                            {tp.payload.assessment_summary.coach_note}
                          </p>
                        )}
                        <p className="leading-relaxed text-muted">
                          {tp.payload.assessment_summary.recommended_split_reason}
                        </p>
                        {tp.payload.assessment_summary.equipment_adaptations &&
                          tp.payload.assessment_summary.equipment_adaptations.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-accent/20 bg-[#CCFF00]/[0.05] px-3 py-2 text-[11px] text-subtle">
                              <div className="font-bold text-accent">已按你的器械自动适配：</div>
                              {tp.payload.assessment_summary.equipment_adaptations.map((ad, idx) => (
                                <div key={idx}>• {ad}</div>
                              ))}
                            </div>
                          )}
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="rounded-xl border border-contrast/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-faint">热身</div>
                            <div className="mt-0.5 font-bold text-fg">
                              {tp.payload.assessment_summary.warmup_duration_min.split('（')[0]}
                            </div>
                          </div>
                          <div className="rounded-xl border border-contrast/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-faint">单次耗时</div>
                            <div className="mt-0.5 font-bold text-fg tabular-nums">
                              约 {tp.payload.assessment_summary.session_duration_min} 分钟
                            </div>
                          </div>
                          <div className="rounded-xl border border-contrast/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-faint">每周频率</div>
                            <div className="mt-0.5 font-bold text-fg tabular-nums">
                              每周 {tp.payload.assessment_summary.recommended_days_per_week} 练
                            </div>
                          </div>
                        </div>
                        <div className="text-subtle">
                          <span className="font-bold text-fg">初始强度：</span>
                          {tp.payload.assessment_summary.initial_intensity}
                        </div>
                      </div>
                    )}

                    {tp.payload.safety_guardrails.length > 0 && (
                      <div className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-3.5">
                        <div className="mb-1.5 text-xs font-bold text-danger">训练注意与防伤提示</div>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-subtle">
                          {tp.payload.safety_guardrails.map((g, i) => (
                            <li key={i}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {tp.payload.days.map((d, idx) => (
              <button
                key={d.day_index}
                onClick={() => setSelectedDay(idx)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  selectedDay === idx
                    ? 'bg-fg text-canvas'
                    : 'border border-contrast/10 bg-contrast/[0.03] text-muted hover:text-fg'
                }`}
              >
                {d.day_label.split('（')[0]}
              </button>
            ))}
          </div>

          {tp.payload.days[selectedDay] && (
            <div className="space-y-3">
              {tp.payload.days[selectedDay]!.warmups.length > 0 && (
                <div className="apple-card p-4 sm:p-5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-bold text-accent">练前热身与激活</span>
                    <span className="text-[11px] text-faint">点击展开做法详解</span>
                  </div>
                  <div className="divide-y divide-contrast/[0.06]">
                    {tp.payload.days[selectedDay]!.warmups.map((w, i) => {
                      const isOpen = expandedWarmupIdx === i;
                      return (
                        <div key={i} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setExpandedWarmupIdx(isOpen ? null : i)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-fg">
                                  {w.name}{' '}
                                  <span className="ml-1 font-semibold text-warning">
                                    {w.prescription}
                                  </span>
                                </div>
                              </div>
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-faint" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-faint" />
                              )}
                            </button>
                            <VideoDemoBadge demo={w.video_demo} cardId={w.card_id} compact />
                          </div>
                          {isOpen && (
                            <p className="mt-2 rounded-xl border border-contrast/[0.07] bg-contrast/[0.02] px-3 py-2 text-xs leading-relaxed text-subtle">
                              {w.purpose}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Compact Collapsible Exercise List */}
              <div className="apple-card p-4 sm:p-5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-fg">
                    正式训练动作（{tp.payload.days[selectedDay]!.exercises.length} 个）
                  </span>
                  <span className="text-[11px] text-faint">点击展开要领与换平替</span>
                </div>
                <div className="divide-y divide-contrast/[0.06]">
                  {tp.payload.days[selectedDay]!.exercises.map((ex, idx) => {
                    const isOpen = expandedExKey === ex.exercise_key;
                    return (
                      <div key={ex.exercise_key} className="py-3 first:pt-1 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedExKey(isOpen ? null : ex.exercise_key)
                            }
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-black text-accent tabular-nums">
                                  0{idx + 1}
                                </span>
                                <h3 className="text-sm font-extrabold text-fg sm:text-base">
                                  {ex.name}
                                </h3>
                                <span className="rounded-full border border-contrast/10 px-2 py-0.5 text-[10px] font-semibold text-muted">
                                  {ex.target_muscle}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-muted tabular-nums">
                                {ex.sets} 组 × {ex.rep_range} 次 · 组休 {ex.rest_sec}s
                              </div>
                            </div>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 shrink-0 text-faint" />
                            ) : (
                              <ChevronDown className="h-4 w-4 shrink-0 text-faint" />
                            )}
                          </button>
                          <div className="shrink-0">
                            <VideoDemoBadge demo={ex.video_demo} cardId={ex.card_id} compact />
                          </div>
                        </div>

                        {isOpen && (
                          <div className="mt-3 space-y-2.5 border-t border-contrast/[0.06] pt-3">
                            <div className="text-xs font-medium text-accent/90">
                              递进：{ex.progression_rule}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {ex.cues.map((c, i) => (
                                <span
                                  key={i}
                                  className="rounded-full border border-contrast/[0.08] bg-contrast/[0.03] px-2.5 py-1 text-[11px] text-subtle"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                            {ex.alternatives && ex.alternatives.length > 0 && (
                              <div className="space-y-1.5 pt-1 text-xs text-muted">
                                <div className="text-[11px] font-semibold text-faint">
                                  可选平替动作：
                                </div>
                                {ex.alternatives.map((alt, aIdx) => (
                                  <div
                                    key={`${alt.name}-${aIdx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-contrast/[0.07] bg-contrast/[0.02] px-3 py-2"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-secondary">
                                        {alt.name}
                                      </span>
                                      <VideoDemoBadge demo={alt.video_demo} cardId={alt.card_id} compact />
                                    </div>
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

              {tp.payload.days[selectedDay]!.notes && (
                <div className="rounded-2xl border border-contrast/10 bg-contrast/[0.03] px-4 py-3 text-xs text-secondary">
                  {tp.payload.days[selectedDay]!.notes}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'nutrition' && np && activeMacros && (
        <div className="space-y-4">
          <div className="apple-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-fg sm:text-xl">
                  {proNutritionMode ? np.title : '日常饮食参考'}
                </h2>
                <div className="mt-0.5 text-xs text-muted">
                  {proNutritionMode
                    ? `精确备餐模式 · 参考体重 ${np.payload.weight_kg} kg`
                    : '不用死磕克重：守住蛋白质与大致主食量，80% 吃干净就能稳步出效果'}
                </div>
                {(np.payload.sex === 'private' || np.payload.sex === 'unspecified') && (
                  <p className="mt-1 text-xs text-muted">这份饮食方案使用不区分性别的粗略估算。</p>
                )}
              </div>
              <div className="flex gap-1 rounded-full border border-contrast/10 bg-contrast/[0.04] p-1">
                <button
                  onClick={() => setMacroMode('training_day')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    macroMode === 'training_day' ? 'bg-[#CCFF00] text-black' : 'text-muted'
                  }`}
                >
                  训练日
                </button>
                <button
                  onClick={() => setMacroMode('rest_day')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    macroMode === 'rest_day' ? 'bg-[#CCFF00] text-black' : 'text-muted'
                  }`}
                >
                  休息日
                </button>
                {proNutritionMode && np.payload.high_carb_refeed_day && (
                  <button
                    onClick={() => setMacroMode('high_carb_refeed_day')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                      macroMode === 'high_carb_refeed_day'
                        ? 'bg-[#FF9F0A] text-black'
                        : 'text-muted'
                    }`}
                  >
                    10天高碳日
                  </button>
                )}
              </div>
            </div>

            {/* Pro Nutrition Recipe Toggle Switch */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-contrast/[0.08] bg-contrast/[0.02] px-4 py-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-fg">专业营养学推荐食谱（精确称重）</div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {proNutritionMode
                    ? '已展开：显示精确生熟克重、g/kg 系数、补剂清单'
                    : '默认仅做日常份量参考；有厨房秤想精准备餐时再打开'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="精确备餐模式"
                aria-checked={proNutritionMode}
                onClick={() => {
                  const next = !proNutritionMode;
                  setProNutritionMode(next);
                  if (!next && macroMode === 'high_carb_refeed_day') {
                    setMacroMode('training_day');
                  }
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  proNutritionMode ? 'bg-[#CCFF00]' : 'bg-contrast/15'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    proNutritionMode ? 'translate-x-6 bg-black' : 'translate-x-1 bg-fg'
                  }`}
                />
              </button>
            </div>

            {proNutritionMode ? (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                  <div className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-4">
                    <div className="text-[11px] font-medium text-faint">每日热量</div>
                    <div className="mt-1 text-2xl font-black text-fg">
                      {activeMacros.calories_kcal}
                      <span className="ml-0.5 text-xs font-medium text-faint">kcal</span>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-4">
                    <div className="text-[11px] font-bold text-warning">
                      碳水 · {activeMacros.carbs_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-warning">
                      {activeMacros.carbs_g}g
                    </div>
                  </div>
                  <div className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-4">
                    <div className="text-[11px] font-bold text-accent">
                      蛋白 · {activeMacros.protein_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-accent">
                      {activeMacros.protein_g}g
                    </div>
                  </div>
                  <div className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-4">
                    <div className="text-[11px] font-bold text-success">
                      脂肪 · {activeMacros.fat_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-success">
                      {activeMacros.fat_g}g
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-contrast/10">
                    <div className="bg-[#FF9F0A]" style={{ width: `${carbPct}%` }} />
                    <div className="bg-[#CCFF00]" style={{ width: `${protPct}%` }} />
                    <div className="bg-emerald-400" style={{ width: `${fatPct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] font-semibold text-muted tabular-nums">
                    <span>碳水 {carbPct}%</span>
                    <span>蛋白 {protPct}%</span>
                    <span>脂肪 {fatPct}%</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-xs text-secondary">
                  {np.payload.hydration_liters && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-contrast/10 bg-contrast/[0.03] px-3.5 py-1.5">
                      <Droplets className="h-3.5 w-3.5 text-success" />
                      饮水 {np.payload.hydration_liters.join('–')}L（{np.payload.hydration_cutoff}）
                    </span>
                  )}
                  {np.payload.daily_salt_g != null && (
                    <span className="rounded-full border border-contrast/10 bg-contrast/[0.03] px-3.5 py-1.5">
                      食盐 {np.payload.daily_salt_g}g/天（练前 {np.payload.preworkout_salt_g}g）
                    </span>
                  )}
                  <span className="rounded-full border border-contrast/10 bg-contrast/[0.03] px-3.5 py-1.5">
                    蔬菜 {np.payload.vegetables_g.join('–')}g/天
                  </span>
                </div>
              </>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-muted">
                    每日大致参考热量{' '}
                    <strong className="text-base font-black text-fg">
                      约 {activeMacros.calories_kcal} kcal
                    </strong>
                  </span>
                  <span className="text-muted">
                    {np.payload.hydration_liters && `饮水 ${np.payload.hydration_liters.join('–')}L · `}多吃绿叶菜
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-contrast/10">
                  <div className="bg-[#FF9F0A]" style={{ width: `${carbPct}%` }} />
                  <div className="bg-[#CCFF00]" style={{ width: `${protPct}%` }} />
                  <div className="bg-emerald-400" style={{ width: `${fatPct}%` }} />
                </div>
                <div className="flex justify-between text-[11px] font-semibold text-muted tabular-nums">
                  <span>主食碳水 {carbPct}%</span>
                  <span>优质蛋白 {protPct}%</span>
                  <span>健康脂肪 {fatPct}%</span>
                </div>
              </div>
            )}
          </div>

          {proNutritionMode ? (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                {activeMeals.map((m, idx) => (
                  <div key={idx} className="apple-card p-5">
                    <div className="text-base font-extrabold text-fg">{m.meal_name}</div>
                    <div className="text-xs text-muted">{m.timing}</div>
                    <ul className="mt-3 divide-y divide-contrast/[0.06] text-xs">
                      {m.items.map((item, i) => (
                        <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex justify-between gap-2 font-bold text-fg">
                            <span>{item.food}</span>
                            <span className="shrink-0 tabular-nums text-accent">
                              {item.amount_g} {item.unit}
                            </span>
                          </div>
                          {item.note && (
                            <div className="mt-0.5 text-[11px] text-muted">{item.note}</div>
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 border-t border-contrast/[0.06] pt-2.5 text-[11px] font-semibold text-muted tabular-nums">
                      碳 {m.est_carbs_g}g · 蛋 {m.est_protein_g}g · 脂 {m.est_fat_g}g
                    </div>
                  </div>
                ))}
              </div>

              <div className="apple-card p-5">
                <div className="mb-3 text-sm font-extrabold text-fg">基础补剂清单</div>
                <div className="divide-y divide-contrast/[0.06]">
                  {np.payload.supplements.map((s, i) => (
                    <div key={i} className="py-3 text-xs first:pt-0 last:pb-0">
                      <div className="flex justify-between gap-2 font-bold text-accent">
                        <span>{s.name}</span>
                        <span className="shrink-0">{s.dosage}</span>
                      </div>
                      <div className="mt-1 text-secondary">时机：{s.timing}</div>
                      <div className="mt-0.5 text-muted">{s.note}</div>
                    </div>
                  ))}
                </div>
              </div>

              {np.payload.execution_rules && np.payload.execution_rules.length > 0 && (
                <div className="apple-card p-5">
                  <div className="mb-3 text-sm font-extrabold text-fg">日常执行与饮食习惯</div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {np.payload.execution_rules.map((rule, i) => (
                      <div
                        key={i}
                        className="rounded-2xl border border-contrast/[0.07] bg-contrast/[0.02] p-3.5 text-xs"
                      >
                        <div className="font-bold text-accent">{rule.title}</div>
                        <p className="mt-1.5 leading-relaxed text-subtle">{rule.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {activeMeals.map((m, idx) => (
                <div key={idx} className="apple-card flex flex-col justify-between p-5">
                  <div>
                    <div className="text-base font-extrabold text-fg">
                      {idx === 0 ? '早餐参考' : idx === 1 ? '午餐 / 练后主餐' : '晚餐参考'}
                    </div>
                    <div className="text-xs text-muted">{m.timing}</div>
                    <ul className="mt-3 divide-y divide-contrast/[0.06] text-xs">
                      {m.items.map((item, i) => {
                        const est = formatPortionEstimate(item.food, item.amount_g, item.unit);
                        return (
                          <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                            <div className="font-bold text-fg">{est.label}</div>
                            <div className="mt-0.5 text-accent">{est.portion}</div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <p className="mt-3 border-t border-contrast/[0.06] pt-2.5 text-[11px] leading-relaxed text-muted">
                    {MEAL_CASUAL_TIPS[idx] ?? MEAL_CASUAL_TIPS[1]}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
