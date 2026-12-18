import { useEffect, useState } from 'react';
import { Calendar, Droplets, RefreshCw, ShieldAlert, Utensils } from 'lucide-react';
import { api } from '../api';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

interface Props {
  userId: string;
  onGoToProfile: () => void;
}

export function PlansView({ userId, onGoToProfile }: Props) {
  const [subTab, setSubTab] = useState<'training' | 'nutrition'>('training');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [macroMode, setMacroMode] = useState<'training_day' | 'rest_day' | 'high_carb_refeed_day'>(
    'training_day',
  );

  const [soyMl, setSoyMl] = useState('15');
  const [cookedRiceG, setCookedRiceG] = useState('250');
  const [convRes, setConvRes] = useState<Awaited<ReturnType<typeof api.convertTools>> | null>(null);

  async function loadPlans() {
    setLoading(true);
    try {
      const res = await api.getPlans(userId);
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlans();
  }, [userId]);

  async function handleRegenerate() {
    setGenerating(true);
    try {
      await api.generatePlans(userId);
      await loadPlans();
    } catch (err) {
      alert(err instanceof Error ? err.message : '生成失败，请先创建学员档案');
    } finally {
      setGenerating(false);
    }
  }

  async function handleConvert() {
    const res = await api.convertTools({
      light_soy_sauce_ml: soyMl ? Number(soyMl) : undefined,
      cooked_rice_g: cookedRiceG ? Number(cookedRiceG) : undefined,
    });
    setConvRes(res);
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

  if (!tp && !np) {
    return (
      <div className="nike-hero mx-auto max-w-lg p-8 text-center">
        <Calendar className="mx-auto mb-3 h-10 w-10 text-[#CCFF00]" />
        <h2 className="text-2xl font-black text-white">尚未生成周期规划</h2>
        <p className="mt-2 text-sm text-neutral-400">
          完成学员档案后，即刻生成带安全护栏与视频演示的周期课表与三餐方案。
        </p>
        <button
          onClick={onGoToProfile}
          className="volt-btn mt-6 rounded-full px-7 py-3 text-sm"
        >
          去填写学员档案
        </button>
      </div>
    );
  }

  const activeMacros = np?.payload[macroMode] ?? np?.payload.training_day;
  const totalKcal = activeMacros ? Math.max(1, activeMacros.calories_kcal) : 1;
  const carbPct = activeMacros ? Math.round(((activeMacros.carbs_g * 4) / totalKcal) * 100) : 0;
  const protPct = activeMacros ? Math.round(((activeMacros.protein_g * 4) / totalKcal) * 100) : 0;
  const fatPct = Math.max(0, 100 - carbPct - protPct);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-[#1C1C1E] p-1">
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
            <span>确定性饮食与补剂</span>
          </button>
        </div>

        <button
          onClick={handleRegenerate}
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
          <span>{generating ? '生成中...' : '升级新版本规划'}</span>
        </button>
      </div>

      {subTab === 'training' && tp && (
        <div className="space-y-4">
          <div className="nike-hero p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#CCFF00]">
                  ACTIVE PROGRAM · V{tp.version}
                </div>
                <h2 className="mt-1 text-2xl font-black tracking-tight text-white">{tp.title}</h2>
                <p className="mt-1 text-xs text-neutral-400">
                  {tp.payload.split_type} · {tp.payload.weekly_frequency}
                </p>
              </div>
            </div>

            {tp.payload.safety_guardrails.length > 0 && (
              <div className="mt-4 rounded-2xl bg-black/45 p-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#FA114F]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>SAFETY GUARDRAILS · 安全护栏</span>
                </div>
                <ul className="list-disc space-y-1 pl-4 text-xs text-neutral-300">
                  {tp.payload.safety_guardrails.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {tp.payload.days.map((d, idx) => (
              <button
                key={d.day_index}
                onClick={() => setSelectedDay(idx)}
                className={`shrink-0 rounded-full px-5 py-2.5 text-xs font-bold transition sm:text-sm ${
                  selectedDay === idx
                    ? 'bg-white text-black'
                    : 'bg-[#1C1C1E] text-neutral-400 hover:text-white'
                }`}
              >
                {d.day_label}
              </button>
            ))}
          </div>

          {tp.payload.days[selectedDay] && (
            <div className="space-y-3">
              {tp.payload.days[selectedDay]!.exercises.map((ex, idx) => (
                <div key={ex.exercise_key} className="apple-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-[#CCFF00] tabular-nums">
                          0{idx + 1}
                        </span>
                        <h3 className="text-lg font-extrabold text-white">{ex.name}</h3>
                        <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                          {ex.target_muscle}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-neutral-400">
                        {ex.sets} 组 × {ex.rep_range} 次 · {ex.target_rpe} · 间歇 {ex.rest_sec}s
                      </div>
                      <div className="mt-1.5 text-xs font-medium text-[#CCFF00]/90">
                        递进：{ex.progression_rule}
                      </div>
                    </div>
                    <VideoDemoBadge demo={ex.video_demo} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ex.cues.map((c, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-black/50 px-3 py-1 text-[11px] text-neutral-300"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  {ex.alternatives && ex.alternatives.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3 text-xs text-neutral-400">
                      <span>安全替代：{ex.alternatives[0]!.name}</span>
                      <VideoDemoBadge demo={ex.alternatives[0]!.video_demo} compact />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'nutrition' && np && activeMacros && (
        <div className="space-y-5">
          <div className="nike-hero p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#CCFF00]">
                  FUELING PROTOCOL · {np.payload.weight_kg} KG
                </div>
                <h2 className="mt-1 text-2xl font-black text-white">{np.title}</h2>
              </div>
              <div className="flex gap-1.5 rounded-full bg-black/50 p-1">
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
                {np.payload.high_carb_refeed_day && (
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

            <div className="mt-5 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div className="rounded-2xl bg-black/50 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  DAILY KCAL
                </div>
                <div className="mt-1 text-3xl font-black text-white">
                  {activeMacros.calories_kcal}
                </div>
              </div>
              <div className="rounded-2xl bg-black/50 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#FF9F0A]">
                  碳水 · {activeMacros.carbs_per_kg} g/kg
                </div>
                <div className="mt-1 text-3xl font-black text-[#FF9F0A]">{activeMacros.carbs_g}g</div>
              </div>
              <div className="rounded-2xl bg-black/50 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#CCFF00]">
                  蛋白 · {activeMacros.protein_per_kg} g/kg
                </div>
                <div className="mt-1 text-3xl font-black text-[#CCFF00]">
                  {activeMacros.protein_g}g
                </div>
              </div>
              <div className="rounded-2xl bg-black/50 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF]">
                  脂肪 · {activeMacros.fat_per_kg} g/kg
                </div>
                <div className="mt-1 text-3xl font-black text-[#00E5FF]">{activeMacros.fat_g}g</div>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div className="bg-[#FF9F0A]" style={{ width: `${carbPct}%` }} />
                <div className="bg-[#CCFF00]" style={{ width: `${protPct}%` }} />
                <div className="bg-[#00E5FF]" style={{ width: `${fatPct}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] font-semibold text-neutral-400 tabular-nums">
                <span>碳水 {carbPct}%</span>
                <span>蛋白 {protPct}%</span>
                <span>脂肪 {fatPct}%</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs text-neutral-200">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3.5 py-1.5">
                <Droplets className="h-3.5 w-3.5 text-[#00E5FF]" />
                饮水 {np.payload.hydration_liters.join('–')}L（{np.payload.hydration_cutoff}）
              </span>
              <span className="rounded-full bg-black/50 px-3.5 py-1.5">
                食盐 {np.payload.daily_salt_g}g/天（练前 {np.payload.preworkout_salt_g}g）
              </span>
              <span className="rounded-full bg-black/50 px-3.5 py-1.5">
                蔬菜 {np.payload.vegetables_g.join('–')}g/天
              </span>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {np.payload.meals.map((m, idx) => (
              <div key={idx} className="apple-card p-5">
                <div className="text-base font-extrabold text-white">{m.meal_name}</div>
                <div className="text-xs text-neutral-400">{m.timing}</div>
                <ul className="mt-3.5 space-y-2 text-xs">
                  {m.items.map((item, i) => (
                    <li key={i} className="rounded-2xl bg-black/45 p-3">
                      <div className="flex justify-between font-bold text-white">
                        <span>{item.food}</span>
                        <span className="tabular-nums text-[#CCFF00]">
                          {item.amount_g} {item.unit}
                        </span>
                      </div>
                      {item.note && <div className="mt-0.5 text-[11px] text-neutral-400">{item.note}</div>}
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
              <div className="mb-3 text-sm font-black uppercase tracking-wider text-white">
                基础补剂清单
              </div>
              <div className="space-y-2.5">
                {np.payload.supplements.map((s, i) => (
                  <div key={i} className="rounded-2xl bg-black/45 p-3.5 text-xs">
                    <div className="flex justify-between font-bold text-[#CCFF00]">
                      <span>{s.name}</span>
                      <span>{s.dosage}</span>
                    </div>
                    <div className="mt-1 text-neutral-200">时机：{s.timing}</div>
                    <div className="mt-0.5 text-neutral-400">{s.note}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="apple-card p-5">
              <div className="mb-3 text-sm font-black uppercase tracking-wider text-white">
                备餐精确换算（生熟米 / 生抽控盐）
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-neutral-400">生抽用量 (ml)</label>
                  <input
                    type="number"
                    value={soyMl}
                    onChange={(e) => setSoyMl(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
                  />
                </div>
                <div>
                  <label className="text-neutral-400">熟米饭重量 (g)</label>
                  <input
                    type="number"
                    value={cookedRiceG}
                    onChange={(e) => setCookedRiceG(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-3.5 text-sm font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
                  />
                </div>
              </div>
              <button
                onClick={handleConvert}
                className="volt-btn mt-3.5 rounded-full px-5 py-2.5 text-xs"
              >
                立即精确换算
              </button>
              {convRes && (
                <div className="mt-3.5 space-y-1.5 rounded-2xl bg-black/50 p-3.5 text-xs text-neutral-300 tabular-nums">
                  {convRes.sodium && (
                    <div>
                      生抽 {soyMl}ml ≈ <strong className="text-white">{convRes.sodium.salt_g}g 食盐</strong>（含钠 {convRes.sodium.sodium_mg}mg）
                    </div>
                  )}
                  {convRes.rice && (
                    <div>
                      熟米饭 {cookedRiceG}g ≈ <strong className="text-white">{convRes.rice.raw_rice_g}g 生米</strong> ≈{' '}
                      <strong className="text-[#FF9F0A]">{convRes.rice.carbs_g}g 碳水</strong>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
