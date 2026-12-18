import { useEffect, useState } from 'react';
import { Flame, HeartHandshake, Save, Sparkles, TrendingUp, Zap } from 'lucide-react';
import { api } from '../api';

interface Props {
  userId: string;
  onProfileReady: () => void;
}

const GOAL_CARDS = [
  { id: 'fat_loss' as const, label: '生活化减脂', desc: '保肌掉脂 + 10天高碳日', icon: Flame },
  { id: 'bulking' as const, label: '控脂增肌', desc: '小盈余稳步长肉不爆脂', icon: TrendingUp },
  { id: 'recomp' as const, label: '增肌减脂', desc: '新手/体脂适中同步改善', icon: Zap },
  { id: 'rehab' as const, label: '康复恢复', desc: '伤痛改善优先、安全渐进', icon: HeartHandshake },
];

const EQUIPMENT_PRESETS = ['健身房杠铃器械', '龙门架绳索', '可调哑铃', '弹力带', '居家徒手'];
const INJURY_PRESETS = [
  '卧推肩前侧痛/弹响',
  '推肩肩关节不适',
  '深蹲足背屈受限',
  '硬拉/深蹲下背腰酸',
  '手腕支撑不适',
];

export function ProfileView({ userId, onProfileReady }: Props) {
  const [displayName, setDisplayName] = useState('Evan');
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [age, setAge] = useState('28');
  const [heightCm, setHeightCm] = useState('178');
  const [weightKg, setWeightKg] = useState('78');
  const [bodyFatPct, setBodyFatPct] = useState('18');
  const [goal, setGoal] = useState<'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab'>('fat_loss');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [equipment, setEquipment] = useState<string[]>(['健身房杠铃器械', '龙门架绳索']);
  const [injuries, setInjuries] = useState<string[]>([]);
  const [weeklyHours, setWeeklyHours] = useState('5');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.listProfiles().then((res) => {
      const found = res.profiles.find((p) => p.user_id === userId) ?? res.profiles[0];
      if (!found) return;
      setDisplayName(found.display_name);
      setSex(found.sex);
      if (found.age != null) setAge(String(found.age));
      if (found.height_cm != null) setHeightCm(String(found.height_cm));
      if (found.weight_kg != null) setWeightKg(String(found.weight_kg));
      if (found.body_fat_pct != null) setBodyFatPct(String(found.body_fat_pct));
      setGoal(found.goal);
      setLevel(found.experience_level);
      setEquipment(found.equipment);
      setInjuries(found.injuries);
    });
  }, [userId]);

  function toggleItem(list: string[], item: string, setter: (v: string[]) => void) {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  async function handleSaveAndGenerate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await api.saveProfile({
        user_id: userId,
        display_name: displayName.trim() || '学员',
        sex,
        age: age ? Number(age) : null,
        height_cm: heightCm ? Number(heightCm) : null,
        weight_kg: weightKg ? Number(weightKg) : null,
        body_fat_pct: bodyFatPct ? Number(bodyFatPct) : null,
        goal,
        experience_level: level,
        equipment,
        injuries,
      });
      await api.generatePlans(userId, {
        weekly_training_hours: Number(weeklyHours) || 5,
      });
      setMsg('档案已保存，并已生成新版训练课表（含安全护栏与视频演示）与确定性饮食方案！');
      onProfileReady();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSaveAndGenerate} className="apple-card mx-auto max-w-3xl space-y-6 p-6 sm:p-8">
      <div className="border-b border-white/[0.08] pb-5">
        <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#CCFF00]">
          ATHLETE PROFILE
        </div>
        <h2 className="mt-1 text-2xl font-black tracking-tight text-white">私教初评与学员档案</h2>
        <p className="mt-1 text-xs text-neutral-400">
          周期分化、伤病防伤护栏与确定性营养公式均以本档案为唯一基准
        </p>
      </div>

      <div>
        <div className="mb-2.5 text-[11px] font-black uppercase tracking-widest text-neutral-400">
          CORE GOAL · 训练目标
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {GOAL_CARDS.map((gc) => {
            const Icon = gc.icon;
            const active = goal === gc.id;
            return (
              <button
                type="button"
                key={gc.id}
                onClick={() => setGoal(gc.id)}
                className={`rounded-2xl p-3.5 text-left transition active:scale-95 ${
                  active
                    ? 'bg-[#CCFF00] text-black'
                    : 'bg-black/50 text-neutral-400 hover:bg-white/10'
                }`}
              >
                <Icon className={`mb-2 h-4 w-4 ${active ? 'text-black' : 'text-neutral-500'}`} />
                <div className={`text-xs font-extrabold ${active ? 'text-black' : 'text-white'}`}>
                  {gc.label}
                </div>
                <div className={`mt-0.5 text-[11px] ${active ? 'text-black/70' : 'text-neutral-500'}`}>
                  {gc.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="text-xs font-semibold text-neutral-400">称呼</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-semibold text-white outline-none focus:ring-2 focus:ring-[#CCFF00]"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-neutral-400">性别</label>
          <select
            value={sex}
            onChange={(e) => setSex(e.target.value as 'male' | 'female')}
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-semibold text-white outline-none focus:ring-2 focus:ring-[#CCFF00]"
          >
            <option value="male">男</option>
            <option value="female">女</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-neutral-400">当前体重 (kg)</label>
          <input
            type="number"
            step="0.1"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            required
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-neutral-400">身高 (cm)</label>
          <input
            type="number"
            value={heightCm}
            onChange={(e) => setHeightCm(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-neutral-400">训练水平</label>
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as typeof level)}
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-semibold text-white outline-none focus:ring-2 focus:ring-[#CCFF00]"
          >
            <option value="beginner">新手（0–6个月）</option>
            <option value="intermediate">进阶（半年–2年）</option>
            <option value="advanced">中高阶（2年以上）</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-neutral-400">每周训练时长 (小时)</label>
          <input
            type="number"
            step="0.5"
            value={weeklyHours}
            onChange={(e) => setWeeklyHours(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-bold text-white tabular-nums outline-none focus:ring-2 focus:ring-[#CCFF00]"
          />
        </div>
      </div>

      <div>
        <div className="mb-2.5 text-[11px] font-black uppercase tracking-widest text-neutral-400">
          EQUIPMENT · 可用器械
        </div>
        <div className="flex flex-wrap gap-2">
          {EQUIPMENT_PRESETS.map((item) => (
            <button
              type="button"
              key={item}
              onClick={() => toggleItem(equipment, item, setEquipment)}
              className={`rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 ${
                equipment.includes(item)
                  ? 'bg-white text-black'
                  : 'bg-black/50 text-neutral-400 hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2.5 text-[11px] font-black uppercase tracking-widest text-[#FA114F]">
          INJURY GUARDRAILS · 安全红线与伤病史
        </div>
        <div className="flex flex-wrap gap-2">
          {INJURY_PRESETS.map((item) => (
            <button
              type="button"
              key={item}
              onClick={() => toggleItem(injuries, item, setInjuries)}
              className={`rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 ${
                injuries.includes(item)
                  ? 'bg-[#FA114F] text-white'
                  : 'bg-black/50 text-neutral-400 hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="rounded-2xl bg-[#CCFF00]/15 p-3.5 text-xs font-bold text-[#CCFF00]">
          {msg}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="volt-btn flex w-full items-center justify-center gap-2 rounded-full py-4 text-sm shadow-2xl shadow-[#CCFF00]/20 transition active:scale-[0.98] disabled:opacity-50"
      >
        {saving ? <Sparkles className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        <span>{saving ? '正在保存并生成规划...' : '保存档案并一键生成训练 + 饮食规划'}</span>
      </button>
    </form>
  );
}
