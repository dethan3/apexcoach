import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Droplets,
  RefreshCw,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { api } from '../api';
import { showToast } from '../components/Toast';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

interface Props {
  userId: string;
  initialSubTab?: 'training' | 'nutrition';
  initialMacroMode?: 'training_day' | 'rest_day';
  intentNonce?: number;
  onGoToProfile: () => void;
}

const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function buildPlanWeekSlots(
  tp: NonNullable<Awaited<ReturnType<typeof api.getPlans>>['training_plan']>,
  overrideWeekdays?: number[],
) {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayWd = now.getDay() === 0 ? 7 : now.getDay();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (todayWd - 1));
  const raw = overrideWeekdays ?? tp.payload.training_weekdays;
  const rec = tp.payload.assessment_summary?.recommended_days_per_week ?? tp.payload.days.length;
  const weekdays = new Set(
    Array.isArray(raw) && raw.length > 0
      ? raw
      : rec <= 2
        ? [1, 4]
        : rec === 3
          ? [1, 3, 5]
          : rec === 4
            ? [1, 2, 4, 5]
            : [1, 2, 3, 5, 6],
  );
  const days = tp.payload.days;
  let trainIdx = 0;
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const wd = i + 1;
    const isTrain = weekdays.has(wd) && days.length > 0;
    let planIdx: number | null = null;
    let shortLabel = '休息';
    if (isTrain) {
      planIdx = trainIdx % days.length;
      const lbl = days[planIdx]!.day_label;
      shortLabel = /推/.test(lbl)
        ? '推日'
        : /拉/.test(lbl)
          ? '拉日'
          : /下肢|腿/.test(lbl)
            ? '腿日'
            : /上肢/.test(lbl)
              ? '上肢'
              : `Day ${planIdx + 1}`;
      trainIdx++;
    }
    return {
      iso,
      wd,
      mmdd: `${d.getMonth() + 1}/${d.getDate()}`,
      wdLabel: WEEKDAY_NAMES[wd]!,
      isToday: iso === todayIso,
      isTrain,
      planIdx,
      shortLabel,
    };
  });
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
  initialSubTab,
  initialMacroMode,
  intentNonce,
  onGoToProfile,
}: Props) {
  const [subTab, setSubTab] = useState<'training' | 'nutrition'>(initialSubTab ?? 'training');
  const [proNutritionMode, setProNutritionMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [draftWeekdays, setDraftWeekdays] = useState<number[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [expandedWarmupIdx, setExpandedWarmupIdx] = useState<number | null>(null);
  const [expandedExKey, setExpandedExKey] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [macroMode, setMacroMode] = useState<'training_day' | 'rest_day' | 'high_carb_refeed_day'>(
    initialMacroMode ?? 'training_day',
  );

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
    if (initialMacroMode) setMacroMode(initialMacroMode);
  }, [initialSubTab, initialMacroMode, intentNonce]);

  const [soyMl, setSoyMl] = useState('15');
  const [cookedRiceG, setCookedRiceG] = useState('250');
  const [convRes, setConvRes] = useState<Awaited<ReturnType<typeof api.convertTools>> | null>(null);

  async function loadPlans() {
    setLoading(true);
    try {
      const res = await api.getPlans(userId);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载规划失败，请稍后重试', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlans();
  }, [userId]);

  async function handleConfirmRegenerate() {
    setGenerating(true);
    try {
      await api.generatePlans(userId);
      setRegenConfirmOpen(false);
      await loadPlans();
      showToast('已生成新版训练与饮食规划（旧版本已自动归档）', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成失败，请先完善训练档案', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSwapInPlan(dayIndex: number, exerciseKey: string, altName: string) {
    setSwappingKey(exerciseKey);
    try {
      await api.swapExercise(userId, {
        day_index: dayIndex,
        exercise_key: exerciseKey,
        alternative_name: altName,
      });
      await loadPlans();
      showToast(`已切换为平替：${altName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换失败，请重试', 'error');
    } finally {
      setSwappingKey(null);
    }
  }

  function startEditSchedule() {
    if (!data?.training_plan) return;
    const slots = buildPlanWeekSlots(data.training_plan);
    setDraftWeekdays(slots.filter((s) => s.isTrain).map((s) => s.wd));
    setEditingSchedule(true);
  }

  function toggleDraftWeekday(wd: number) {
    if (draftWeekdays.includes(wd)) {
      if (draftWeekdays.length <= 1) {
        showToast('每周至少保留 1 个训练日', 'info');
        return;
      }
      setDraftWeekdays(draftWeekdays.filter((d) => d !== wd));
    } else {
      setDraftWeekdays([...draftWeekdays, wd].sort((a, b) => a - b));
    }
  }

  async function handleSaveSchedule() {
    setSavingSchedule(true);
    try {
      await api.updatePlanSchedule(userId, draftWeekdays);
      setEditingSchedule(false);
      showToast('训练与休息排期已更新', 'success');
      await loadPlans();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存排期失败，请重试', 'error');
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleConvert() {
    try {
      const res = await api.convertTools({
        light_soy_sauce_ml: soyMl ? Number(soyMl) : undefined,
        cooked_rice_g: cookedRiceG ? Number(cookedRiceG) : undefined,
      });
      setConvRes(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '换算失败，请检查输入数值', 'error');
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
        <div className="h-64 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
      </div>
    );
  }

  const tp = data?.training_plan;
  const np = data?.nutrition_plan;

  const converterCard = (
    <div className="apple-card p-5">
      <div className="mb-1 text-sm font-extrabold text-white">生熟米 & 控盐换算</div>
      <p className="mb-3.5 text-xs text-neutral-400">
        熟米饭折算碳水，生抽折算食盐，备餐少踩坑。
      </p>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label className="text-neutral-400">生抽用量 (ml)</label>
          <input
            type="number"
            value={soyMl}
            onChange={(e) => setSoyMl(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]"
          />
        </div>
        <div>
          <label className="text-neutral-400">熟米饭重量 (g)</label>
          <input
            type="number"
            value={cookedRiceG}
            onChange={(e) => setCookedRiceG(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:border-[#CCFF00]"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={handleConvert}
        className="volt-btn mt-3.5 rounded-full px-5 py-2.5 text-xs"
      >
        立即换算
      </button>
      {convRes && (
        <div className="mt-3.5 space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 text-xs text-neutral-300 tabular-nums">
          {convRes.sodium && (
            <div>
              生抽 {soyMl}ml ≈ <strong className="text-white">{convRes.sodium.salt_g}g 食盐</strong>
              （含钠 {convRes.sodium.sodium_mg}mg）
            </div>
          )}
          {convRes.rice && (
            <div>
              熟米饭 {cookedRiceG}g ≈{' '}
              <strong className="text-white">{convRes.rice.raw_rice_g}g 生米</strong> ≈{' '}
              <strong className="text-[#FF9F0A]">{convRes.rice.carbs_g}g 碳水</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (!tp && !np) {
    return (
      <div className="space-y-5">
        {/* Direct Value Prop Header */}
        <section className="apple-card p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                练什么、吃多少，一次排明白
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-neutral-400 sm:text-sm">
                不用再临时翻攻略。按你每周能练几天、手头有什么器械，排好训练周期和每日三餐。
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToProfile}
              className="volt-btn shrink-0 rounded-full px-6 py-2.5 text-xs font-black transition active:scale-95 sm:text-sm"
            >
              定制我的方案
            </button>
          </div>
        </section>

        {/* Two-Column Core Modules */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="apple-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                <Calendar className="h-4 w-4 text-[#CCFF00]" />
                <span>训练排期</span>
              </div>
              <span className="text-[11px] font-semibold text-neutral-500">
                每周节奏，清清楚楚
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {['推日 · 胸肩三头', '拉日 · 背二头', '腿日 · 臀腿核心'].map((label, i) => (
                <span
                  key={label}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    i === 0
                      ? 'bg-white text-black'
                      : 'border border-white/10 bg-white/[0.03] text-neutral-400'
                  }`}
                >
                  {label}
                </span>
              ))}
            </div>
            <div className="mt-3.5 space-y-2 text-xs">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between font-bold text-white">
                  <span>01 哑铃平板卧推</span>
                  <span className="text-[#CCFF00] tabular-nums">4 组 × 8–12 次</span>
                </div>
                <div className="mt-1 text-neutral-400">
                  配动作演示，器械被占可一键换平替
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between font-bold text-white">
                  <span>02 坐姿哑铃推举</span>
                  <span className="text-[#CCFF00] tabular-nums">3 组 × 10–12 次</span>
                </div>
                <div className="mt-1 text-neutral-400">
                  居家也能练，没器械自动给替代动作
                </div>
              </div>
            </div>
          </div>

          <div className="apple-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                <Utensils className="h-4 w-4 text-[#FF9F0A]" />
                <span>三餐营养</span>
              </div>
              <span className="text-[11px] font-semibold text-neutral-500">
                训练日加碳，休息日稳蛋白
              </span>
            </div>
            <div className="mt-3.5 grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="text-[10px] font-bold text-[#FF9F0A]">碳水</div>
                <div className="mt-0.5 text-lg font-black text-[#FF9F0A]">240g</div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="text-[10px] font-bold text-[#CCFF00]">蛋白</div>
                <div className="mt-0.5 text-lg font-black text-[#CCFF00]">165g</div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="text-[10px] font-bold text-emerald-400">脂肪</div>
                <div className="mt-0.5 text-lg font-black text-emerald-400">58g</div>
              </div>
            </div>
            <div className="mt-3.5">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div className="bg-[#FF9F0A]" style={{ width: '45%' }} />
                <div className="bg-[#CCFF00]" style={{ width: '31%' }} />
                <div className="bg-emerald-400" style={{ width: '24%' }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-neutral-400">
                <span className="rounded-full border border-white/10 px-2.5 py-0.5">约 2150 kcal</span>
                <span className="rounded-full border border-white/10 px-2.5 py-0.5">三餐克重</span>
                <span className="rounded-full border border-white/10 px-2.5 py-0.5">饮水与控盐</span>
              </div>
            </div>
          </div>
        </div>

        {/* Immediately Usable Converter */}
        {converterCard}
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-1">
          <button
            onClick={() => setSubTab('training')}
            className={`flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold transition sm:text-sm ${
              subTab === 'training' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>周期训练课表</span>
          </button>
          <button
            onClick={() => setSubTab('nutrition')}
            className={`flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold transition sm:text-sm ${
              subTab === 'nutrition' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Utensils className="h-4 w-4" />
            <span>饮食与补剂</span>
          </button>
        </div>

        <button
          onClick={() => setRegenConfirmOpen(true)}
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
          <span>{generating ? '生成中...' : '升级新版本规划'}</span>
        </button>
      </div>

      {subTab === 'training' && tp && (
        <div className="space-y-4">
          <div className="apple-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-black tracking-tight text-white sm:text-xl">
                  {tp.payload.split_type}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-400">{tp.payload.weekly_frequency}</p>
              </div>
              {editingSchedule ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingSchedule(false)}
                    className="rounded-full border border-white/12 px-3 py-1 text-[11px] font-bold text-neutral-300 hover:bg-white/10"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={savingSchedule}
                    onClick={handleSaveSchedule}
                    className="volt-btn rounded-full px-3.5 py-1 text-[11px] font-black disabled:opacity-50"
                  >
                    {savingSchedule ? '保存中...' : '保存排期'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startEditSchedule}
                  className="shrink-0 rounded-full border border-white/12 px-3 py-1 text-[11px] font-bold text-neutral-300 transition hover:border-[#CCFF00] hover:text-[#CCFF00]"
                >
                  调整排期
                </button>
              )}
            </div>

            {/* Compact 7-Day Calendar directly at top */}
            <div className="mt-3.5 grid grid-cols-7 gap-1.5">
              {buildPlanWeekSlots(tp, editingSchedule ? draftWeekdays : undefined).map((slot) => (
                <button
                  key={slot.iso}
                  type="button"
                  disabled={!editingSchedule && !slot.isTrain}
                  onClick={() => {
                    if (editingSchedule) {
                      toggleDraftWeekday(slot.wd);
                      return;
                    }
                    if (slot.planIdx != null) setSelectedDay(slot.planIdx);
                  }}
                  className={`flex flex-col items-center rounded-xl border px-1 py-1.5 text-center transition ${
                    editingSchedule
                      ? slot.isTrain
                        ? 'cursor-pointer border-[#CCFF00] bg-[#CCFF00]/15'
                        : 'cursor-pointer border-white/10 bg-transparent opacity-60 hover:opacity-100'
                      : slot.isToday
                        ? 'border-[#CCFF00] bg-[#CCFF00]/12'
                        : slot.isTrain && slot.planIdx === selectedDay
                          ? 'border-white/30 bg-white/[0.08]'
                          : 'border-white/[0.07] bg-transparent'
                  } ${!editingSchedule && slot.isTrain ? 'cursor-pointer hover:bg-white/[0.06]' : !editingSchedule ? 'cursor-default opacity-65' : ''}`}
                >
                  <span
                    className={`text-[10px] font-bold ${
                      slot.isToday ? 'text-[#CCFF00]' : 'text-neutral-400'
                    }`}
                  >
                    {slot.isToday ? '今天' : slot.wdLabel.replace('周', '')}
                  </span>
                  <span className="text-[10px] text-neutral-500 tabular-nums">{slot.mmdd}</span>
                  <span
                    className={`mt-0.5 text-[11px] font-extrabold ${
                      slot.isTrain ? 'text-white' : 'text-neutral-500'
                    }`}
                  >
                    {slot.shortLabel}
                  </span>
                </button>
              ))}
            </div>

            {/* Collapsible Assessment & Safety Guardrails (collapsed by default to save mobile height) */}
            {(tp.payload.assessment_summary || tp.payload.safety_guardrails.length > 0) && (
              <div className="mt-3.5 border-t border-white/[0.07] pt-3">
                <button
                  type="button"
                  onClick={() => setNotesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-bold text-neutral-300 transition hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#CCFF00]" />
                    <span>初评说明与防伤提示</span>
                  </span>
                  {notesExpanded ? (
                    <ChevronUp className="h-4 w-4 text-neutral-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-neutral-400" />
                  )}
                </button>

                {notesExpanded && (
                  <div className="mt-3 space-y-3">
                    {tp.payload.assessment_summary && (
                      <div className="space-y-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-xs">
                        {tp.payload.assessment_summary.coach_note && (
                          <p className="leading-relaxed text-neutral-200">
                            {tp.payload.assessment_summary.coach_note}
                          </p>
                        )}
                        <p className="leading-relaxed text-neutral-400">
                          {tp.payload.assessment_summary.recommended_split_reason}
                        </p>
                        {tp.payload.assessment_summary.equipment_adaptations &&
                          tp.payload.assessment_summary.equipment_adaptations.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-[#CCFF00]/20 bg-[#CCFF00]/[0.05] px-3 py-2 text-[11px] text-neutral-300">
                              <div className="font-bold text-[#CCFF00]">已按你的器械自动适配：</div>
                              {tp.payload.assessment_summary.equipment_adaptations.map((ad, idx) => (
                                <div key={idx}>• {ad}</div>
                              ))}
                            </div>
                          )}
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="rounded-xl border border-white/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-neutral-500">热身</div>
                            <div className="mt-0.5 font-bold text-white">
                              {tp.payload.assessment_summary.warmup_duration_min.split('（')[0]}
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-neutral-500">单次耗时</div>
                            <div className="mt-0.5 font-bold text-white tabular-nums">
                              约 {tp.payload.assessment_summary.session_duration_min} 分钟
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/[0.07] px-2 py-1.5">
                            <div className="text-[10px] text-neutral-500">每周频率</div>
                            <div className="mt-0.5 font-bold text-white tabular-nums">
                              每周 {tp.payload.assessment_summary.recommended_days_per_week} 练
                            </div>
                          </div>
                        </div>
                        <div className="text-neutral-300">
                          <span className="font-bold text-white">初始强度：</span>
                          {tp.payload.assessment_summary.initial_intensity}
                        </div>
                      </div>
                    )}

                    {tp.payload.safety_guardrails.length > 0 && (
                      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                        <div className="mb-1.5 text-xs font-bold text-[#FA114F]">训练注意与防伤提示</div>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-neutral-300">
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
                    ? 'bg-white text-black'
                    : 'border border-white/10 bg-white/[0.03] text-neutral-400 hover:text-white'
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
                    <span className="font-bold text-[#CCFF00]">练前热身与激活</span>
                    <span className="text-[11px] text-neutral-500">点击展开做法详解</span>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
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
                                <div className="font-bold text-white">
                                  {w.name}{' '}
                                  <span className="ml-1 font-semibold text-[#FF9F0A]">
                                    {w.prescription}
                                  </span>
                                </div>
                              </div>
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                              )}
                            </button>
                            <VideoDemoBadge demo={w.video_demo} compact />
                          </div>
                          {isOpen && (
                            <p className="mt-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs leading-relaxed text-neutral-300">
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
                  <span className="font-bold text-white">
                    正式训练动作（{tp.payload.days[selectedDay]!.exercises.length} 个）
                  </span>
                  <span className="text-[11px] text-neutral-500">点击展开要领与换平替</span>
                </div>
                <div className="divide-y divide-white/[0.06]">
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
                                <span className="text-xs font-black text-[#CCFF00] tabular-nums">
                                  0{idx + 1}
                                </span>
                                <h3 className="text-sm font-extrabold text-white sm:text-base">
                                  {ex.name}
                                </h3>
                                <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-semibold text-neutral-400">
                                  {ex.target_muscle}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-neutral-400 tabular-nums">
                                {ex.sets} 组 × {ex.rep_range} 次 · 组休 {ex.rest_sec}s
                              </div>
                            </div>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 shrink-0 text-neutral-500" />
                            ) : (
                              <ChevronDown className="h-4 w-4 shrink-0 text-neutral-500" />
                            )}
                          </button>
                          <div className="shrink-0">
                            <VideoDemoBadge demo={ex.video_demo} compact />
                          </div>
                        </div>

                        {isOpen && (
                          <div className="mt-3 space-y-2.5 border-t border-white/[0.06] pt-3">
                            <div className="text-xs font-medium text-[#CCFF00]/90">
                              递进：{ex.progression_rule}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {ex.cues.map((c, i) => (
                                <span
                                  key={i}
                                  className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-neutral-300"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                            {ex.alternatives && ex.alternatives.length > 0 && (
                              <div className="space-y-1.5 pt-1 text-xs text-neutral-400">
                                <div className="text-[11px] font-semibold text-neutral-500">
                                  可选平替动作：
                                </div>
                                {ex.alternatives.map((alt, aIdx) => (
                                  <div
                                    key={`${alt.name}-${aIdx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-neutral-200">
                                        {alt.name}
                                      </span>
                                      <VideoDemoBadge demo={alt.video_demo} compact />
                                    </div>
                                    <button
                                      type="button"
                                      disabled={swappingKey === ex.exercise_key}
                                      onClick={() =>
                                        handleSwapInPlan(
                                          tp.payload.days[selectedDay]!.day_index,
                                          ex.exercise_key,
                                          alt.name,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-full border border-white/12 px-3 py-1 text-[11px] font-bold text-neutral-200 transition hover:border-[#CCFF00] hover:text-[#CCFF00] disabled:opacity-50"
                                    >
                                      <ArrowLeftRight className="h-3 w-3" />
                                      <span>
                                        {swappingKey === ex.exercise_key ? '切换中...' : '切换'}
                                      </span>
                                    </button>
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
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-neutral-200">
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
                <h2 className="text-lg font-black text-white sm:text-xl">
                  {proNutritionMode ? np.title : '日常饮食参考'}
                </h2>
                <div className="mt-0.5 text-xs text-neutral-400">
                  {proNutritionMode
                    ? `精确备餐模式 · 参考体重 ${np.payload.weight_kg} kg`
                    : '不用死磕克重：守住蛋白质与大致主食量，80% 吃干净就能稳步出效果'}
                </div>
              </div>
              <div className="flex gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1">
                <button
                  onClick={() => setMacroMode('training_day')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    macroMode === 'training_day' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400'
                  }`}
                >
                  训练日
                </button>
                <button
                  onClick={() => setMacroMode('rest_day')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                    macroMode === 'rest_day' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400'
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
                        : 'text-neutral-400'
                    }`}
                  >
                    10天高碳日
                  </button>
                )}
              </div>
            </div>

            {/* Pro Nutrition Recipe Toggle Switch */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">专业营养学推荐食谱（精确称重）</div>
                <div className="mt-0.5 text-[11px] text-neutral-400">
                  {proNutritionMode
                    ? '已展开：显示精确生熟克重、g/kg 系数、补剂清单与备餐换算器'
                    : '默认仅做日常份量参考；有厨房秤想精准备餐时再打开'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={proNutritionMode}
                onClick={() => {
                  const next = !proNutritionMode;
                  setProNutritionMode(next);
                  if (!next && macroMode === 'high_carb_refeed_day') {
                    setMacroMode('training_day');
                  }
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  proNutritionMode ? 'bg-[#CCFF00]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    proNutritionMode ? 'translate-x-6 bg-black' : 'translate-x-1 bg-white'
                  }`}
                />
              </button>
            </div>

            {proNutritionMode ? (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="text-[11px] font-medium text-neutral-500">每日热量</div>
                    <div className="mt-1 text-2xl font-black text-white">
                      {activeMacros.calories_kcal}
                      <span className="ml-0.5 text-xs font-medium text-neutral-500">kcal</span>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="text-[11px] font-bold text-[#FF9F0A]">
                      碳水 · {activeMacros.carbs_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-[#FF9F0A]">
                      {activeMacros.carbs_g}g
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="text-[11px] font-bold text-[#CCFF00]">
                      蛋白 · {activeMacros.protein_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-[#CCFF00]">
                      {activeMacros.protein_g}g
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="text-[11px] font-bold text-emerald-400">
                      脂肪 · {activeMacros.fat_per_kg} g/kg
                    </div>
                    <div className="mt-1 text-2xl font-black text-emerald-400">
                      {activeMacros.fat_g}g
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="bg-[#FF9F0A]" style={{ width: `${carbPct}%` }} />
                    <div className="bg-[#CCFF00]" style={{ width: `${protPct}%` }} />
                    <div className="bg-emerald-400" style={{ width: `${fatPct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] font-semibold text-neutral-400 tabular-nums">
                    <span>碳水 {carbPct}%</span>
                    <span>蛋白 {protPct}%</span>
                    <span>脂肪 {fatPct}%</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-xs text-neutral-200">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5">
                    <Droplets className="h-3.5 w-3.5 text-emerald-400" />
                    饮水 {np.payload.hydration_liters.join('–')}L（{np.payload.hydration_cutoff}）
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5">
                    食盐 {np.payload.daily_salt_g}g/天（练前 {np.payload.preworkout_salt_g}g）
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5">
                    蔬菜 {np.payload.vegetables_g.join('–')}g/天
                  </span>
                </div>
              </>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-neutral-400">
                    每日大致参考热量{' '}
                    <strong className="text-base font-black text-white">
                      约 {activeMacros.calories_kcal} kcal
                    </strong>
                  </span>
                  <span className="text-neutral-400">
                    饮水 {np.payload.hydration_liters.join('–')}L · 多吃绿叶菜
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="bg-[#FF9F0A]" style={{ width: `${carbPct}%` }} />
                  <div className="bg-[#CCFF00]" style={{ width: `${protPct}%` }} />
                  <div className="bg-emerald-400" style={{ width: `${fatPct}%` }} />
                </div>
                <div className="flex justify-between text-[11px] font-semibold text-neutral-400 tabular-nums">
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
                    <div className="text-base font-extrabold text-white">{m.meal_name}</div>
                    <div className="text-xs text-neutral-400">{m.timing}</div>
                    <ul className="mt-3 divide-y divide-white/[0.06] text-xs">
                      {m.items.map((item, i) => (
                        <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex justify-between gap-2 font-bold text-white">
                            <span>{item.food}</span>
                            <span className="shrink-0 tabular-nums text-[#CCFF00]">
                              {item.amount_g} {item.unit}
                            </span>
                          </div>
                          {item.note && (
                            <div className="mt-0.5 text-[11px] text-neutral-400">{item.note}</div>
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 border-t border-white/[0.06] pt-2.5 text-[11px] font-semibold text-neutral-400 tabular-nums">
                      碳 {m.est_carbs_g}g · 蛋 {m.est_protein_g}g · 脂 {m.est_fat_g}g
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="apple-card p-5">
                  <div className="mb-3 text-sm font-extrabold text-white">基础补剂清单</div>
                  <div className="divide-y divide-white/[0.06]">
                    {np.payload.supplements.map((s, i) => (
                      <div key={i} className="py-3 text-xs first:pt-0 last:pb-0">
                        <div className="flex justify-between gap-2 font-bold text-[#CCFF00]">
                          <span>{s.name}</span>
                          <span className="shrink-0">{s.dosage}</span>
                        </div>
                        <div className="mt-1 text-neutral-200">时机：{s.timing}</div>
                        <div className="mt-0.5 text-neutral-400">{s.note}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {converterCard}
              </div>

              {np.payload.execution_rules && np.payload.execution_rules.length > 0 && (
                <div className="apple-card p-5">
                  <div className="mb-3 text-sm font-extrabold text-white">日常执行与饮食习惯</div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {np.payload.execution_rules.map((rule, i) => (
                      <div
                        key={i}
                        className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-xs"
                      >
                        <div className="font-bold text-[#CCFF00]">{rule.title}</div>
                        <p className="mt-1.5 leading-relaxed text-neutral-300">{rule.detail}</p>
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
                    <div className="text-base font-extrabold text-white">
                      {idx === 0 ? '早餐参考' : idx === 1 ? '午餐 / 练后主餐' : '晚餐参考'}
                    </div>
                    <div className="text-xs text-neutral-400">{m.timing}</div>
                    <ul className="mt-3 divide-y divide-white/[0.06] text-xs">
                      {m.items.map((item, i) => {
                        const est = formatPortionEstimate(item.food, item.amount_g, item.unit);
                        return (
                          <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                            <div className="font-bold text-white">{est.label}</div>
                            <div className="mt-0.5 text-[#CCFF00]">{est.portion}</div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <p className="mt-3 border-t border-white/[0.06] pt-2.5 text-[11px] leading-relaxed text-neutral-400">
                    {MEAL_CASUAL_TIPS[idx] ?? MEAL_CASUAL_TIPS[1]}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {regenConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setRegenConfirmOpen(false)}
        >
          <div
            className="apple-card w-full max-w-sm p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-white">生成新版本规划？</h3>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">
              将按你当前的训练档案重新生成新版课表与饮食方案，现有版本会自动保留在历史记录中，不会丢失历史打卡。
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRegenConfirmOpen(false)}
                className="rounded-full border border-white/15 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={handleConfirmRegenerate}
                className="volt-btn rounded-full py-2.5 text-xs font-black disabled:opacity-50"
              >
                {generating ? '生成中...' : '确认生成'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
