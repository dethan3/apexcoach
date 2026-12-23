import {
  ArrowRight,
  ArrowLeftRight,
  BookOpen,
  Check,
  MessageSquareText,
  Play,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { ActivityRings } from '../components/ActivityRings';

interface Props {
  stats?: {
    cards: number;
    videos: number;
    concepts: number;
  } | null;
  onLogin: () => void;
  onRegister: () => void;
  onExploreWiki: () => void;
}

const STEPS = [
  {
    num: '01',
    title: '1 分钟私教初评',
    desc: '结合你的目标、每周可练天数、现有器械与关节旧伤，拒绝千人一面模板。',
  },
  {
    num: '02',
    title: '横滑跟练与随时平替',
    desc: '单手左右滑动切动作，器械排队或家里没有时一键切换同部位平替与 B站示范。',
  },
  {
    num: '03',
    title: '看见真实力量增长',
    desc: '自动追踪 1RM 估算与体重趋势，周期性微调容量，告别盲练与平台期。',
  },
];

export function LandingView({ stats, onLogin, onRegister, onExploreWiki }: Props) {
  return (
    <div className="space-y-12 pb-10">
      {/* Hero: Editorial Left/Center Copy + Athletic Showcase Card */}
      <section className="grid items-center gap-8 pt-2 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-6 text-center lg:col-span-5 lg:text-left">
          <h1 className="text-4xl font-black leading-[1.08] tracking-tight text-white sm:text-5xl">
            真正懂你的
            <br />
            <span className="text-[#CCFF00]">智能健身私教</span>
          </h1>

          <p className="mx-auto max-w-md text-sm leading-relaxed text-neutral-400 sm:text-base lg:mx-0">
            量身定制课表、精准三餐配比、动作视频对照与力量趋势追踪，让每一次训练都安全、可控、看得见进步。
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 lg:justify-start">
            <button
              onClick={onRegister}
              className="volt-btn inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-black transition active:scale-95"
            >
              <span>开始 1 分钟初评</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={onExploreWiki}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/10"
            >
              <BookOpen className="h-4 w-4" />
              <span>浏览百科</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-6 pt-2 text-xs text-neutral-400 tabular-nums lg:justify-start">
            <div>
              <span className="text-lg font-black text-white">{stats?.cards ?? 232}</span>{' '}
              动作与康复卡
            </div>
            <div>
              <span className="text-lg font-black text-white">{stats?.videos ?? 127}</span>{' '}
              期视频示范
            </div>
            <div>
              <span className="text-lg font-black text-white">8</span> 本专题手册
            </div>
          </div>
        </div>

        {/* Right Athletic Showcase Stage Card */}
        <div className="lg:col-span-7">
          <div className="nike-hero relative overflow-hidden p-6 shadow-2xl sm:p-8">
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#CCFF00]/12 blur-3xl" />

            {/* Top Row: Session Rhythm */}
            <div className="relative flex items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>状态良好 · 恢复度 92%</span>
                </div>
                <div className="mt-1.5 text-lg font-black tracking-tight text-white sm:text-xl">
                  上肢推拉 · 45 分钟高效课
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-bold text-neutral-300">
                居家 / 健身房均可
              </span>
            </div>

            {/* Center Visual Focal Point: Big Rings + Bold Telemetry */}
            <div className="relative mt-6 flex flex-col items-center gap-6 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-5 sm:flex-row sm:justify-between sm:p-6">
              <div className="flex items-center gap-5">
                <ActivityRings workoutPct={78} nutritionPct={88} readinessPct={92} size={108} />
                <div className="space-y-2.5 tabular-nums">
                  <div>
                    <div className="text-[11px] font-medium text-neutral-400">今日有效容量</div>
                    <div className="text-2xl font-black text-white sm:text-3xl">
                      3,840 <span className="text-xs font-semibold text-neutral-400">kg</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-neutral-400">完成 </span>
                      <span className="font-extrabold text-[#CCFF00]">12/15 组</span>
                    </div>
                    <div>
                      <span className="text-neutral-400">热量 </span>
                      <span className="font-extrabold text-white">2,180 kcal</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Minimal Upward Strength Trend Sparkline */}
              <div className="flex w-full items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 sm:w-44 sm:flex-col sm:items-start sm:gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-neutral-400">4 周力量趋势</div>
                  <div className="text-base font-black text-[#CCFF00] tabular-nums">+8.5% 1RM</div>
                </div>
                <svg viewBox="0 0 120 36" className="h-9 w-24 sm:w-full" fill="none">
                  <path
                    d="M4 30 C 26 28, 36 22, 54 20 C 74 17, 92 12, 116 5"
                    stroke="#CCFF00"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle cx="116" cy="5" r="3.5" fill="#CCFF00" />
                </svg>
              </div>
            </div>

            {/* Bottom Row: Clean Coach Highlights */}
            <div className="relative mt-4 grid gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <div>
                  <div className="text-xs font-extrabold text-white">上斜哑铃卧推</div>
                  <div className="mt-0.5 text-[11px] text-neutral-400">3 组 × 12 次 · 护肩轨迹</div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#CCFF00] px-2.5 py-1 text-[11px] font-black text-black">
                  <Play className="h-2.5 w-2.5 fill-current" />
                  <span>04:12</span>
                </span>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <div>
                  <div className="text-xs font-extrabold text-white">练中随时换平替</div>
                  <div className="mt-0.5 text-[11px] text-neutral-400">器械排队或换居家一键切换</div>
                </div>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[#CCFF00]">
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Flow */}
      <section className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s) => (
          <div key={s.num} className="apple-card p-5">
            <div className="text-xs font-black tracking-widest text-[#CCFF00] tabular-nums">
              {s.num}
            </div>
            <h3 className="mt-2 text-base font-extrabold text-white">{s.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">{s.desc}</p>
          </div>
        ))}
      </section>

      {/* Bento Capabilities Grid */}
      <section className="grid gap-4 md:grid-cols-12">
        {/* Equipment & Swap Card */}
        <div className="apple-card flex flex-col justify-between p-6 md:col-span-7">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#CCFF00]">
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>器械自适应与一键平替</span>
            </div>
            <h3 className="mt-2 text-xl font-black tracking-tight text-white">
              不去健身房，或器械排长队，一样完整练完
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              排课时严格过滤你没有的器械；训练中遇到器械被占，点一下即可切换同肌群平替动作并同步示范视频。
            </p>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-white/10 px-3 py-1.5 text-neutral-400 line-through">
              高位下拉（无龙门架）
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#CCFF00]" />
            <span className="rounded-full border border-[#CCFF00]/30 bg-[#CCFF00]/10 px-3 py-1.5 font-bold text-[#CCFF00]">
              弹力带沉肩下拉 / 单臂哑铃划船
            </span>
          </div>
        </div>

        {/* Nutrition Card */}
        <div className="apple-card flex flex-col justify-between p-6 md:col-span-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF9F0A]">
              <Utensils className="h-3.5 w-3.5" />
              <span>确定性三餐与控盐</span>
            </div>
            <h3 className="mt-2 text-xl font-black tracking-tight text-white">
              精确到克，照着吃就行
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              区分训练日、休息日与高碳日，内置生熟米与生抽控盐换算。
            </p>
          </div>
          <div className="mt-5 space-y-2">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="bg-[#FF9F0A]" style={{ width: '48%' }} />
              <div className="bg-[#CCFF00]" style={{ width: '30%' }} />
              <div className="bg-emerald-400" style={{ width: '22%' }} />
            </div>
            <div className="flex justify-between text-[11px] font-semibold text-neutral-400 tabular-nums">
              <span>碳水 200g</span>
              <span>蛋白 128g</span>
              <span>脂肪 68g</span>
            </div>
          </div>
        </div>

        {/* Injury Guardrail Card */}
        <div className="apple-card flex flex-col justify-between p-6 md:col-span-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FA114F]">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>康复优先与痛感排障</span>
            </div>
            <h3 className="mt-2 text-xl font-black tracking-tight text-white">
              练得久，比一时大重量更重要
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              肩、腰、膝不适自动开启针对性热身与退阶方案，练中遇痛感秒级排查代偿原因。
            </p>
          </div>
          <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs text-neutral-300">
            卧推肩前侧紧 → 俯卧胸抵 T/W 激活 + 冈上肌外展
          </div>
        </div>

        {/* Knowledge & Video Traceability Card */}
        <div className="apple-card flex flex-col justify-between p-6 md:col-span-7">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <MessageSquareText className="h-3.5 w-3.5" />
              <span>多学科知识库与视频溯源</span>
            </div>
            <h3 className="mt-2 text-xl font-black tracking-tight text-white">
              每条动作与饮食建议，都有据可查
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              内置 232 张动作与诊断卡片、8 本专题手册与 B站秒级空降示范，告别营销号互相矛盾的碎片建议。
            </p>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs">
            <span className="text-neutral-300">支持动作检索、痛感纠偏与专题手册精读</span>
            <button
              onClick={onExploreWiki}
              className="shrink-0 font-bold text-[#CCFF00] hover:underline"
            >
              查阅百科与手册 →
            </button>
          </div>
        </div>
      </section>

      {/* Clean Final CTA */}
      <section className="apple-card flex flex-col items-center justify-between gap-4 p-7 text-center sm:flex-row sm:text-left">
        <div>
          <h2 className="text-xl font-black tracking-tight text-white">
            准备好开始你的第一周计划了吗？
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            完成 1 分钟评估，生成适合你器械与节奏的专属训练和饮食方案。
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            onClick={onRegister}
            className="volt-btn rounded-full px-6 py-3 text-xs font-black"
          >
            免费开始
          </button>
          <button
            onClick={onLogin}
            className="rounded-full border border-white/15 px-5 py-3 text-xs font-bold text-white transition hover:bg-white/10"
          >
            已有账号登录
          </button>
        </div>
      </section>
    </div>
  );
}
