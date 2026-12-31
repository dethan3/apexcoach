import { ArrowRight, Dumbbell, Flame, Footprints, Play, TrendingDown } from 'lucide-react';
import {
  CHALLENGE_DAYS,
  CHALLENGE_ROUNDS,
  CHALLENGE_TITLE,
} from '../../local/fatLossChallenge';
import { openChallengeVideo } from './ChallengeSheets';

const PRINCIPLES = [
  {
    icon: Dumbbell,
    title: '先力量，再有氧',
    desc: '保留你的力量计划，优先保住肌肉与基础代谢',
  },
  {
    icon: Footprints,
    title: '首选爬楼或爬坡走',
    desc: '中低强度易坚持，膝踝友好、高频执行不伤恢复',
  },
  {
    icon: TrendingDown,
    title: '每 10 天阶段复盘',
    desc: '串联晨起体重与有氧完成度，动态检验掉脂节奏',
  },
];

interface Props {
  hasProfile: boolean;
  withdrawnOn?: string | null;
  pastDays: number;
  pastMinutes: number;
  onStart: () => void;
}

export function ChallengePromoPage({
  hasProfile,
  withdrawnOn,
  pastDays,
  pastMinutes,
  onStart,
}: Props) {
  return (
    <>
      <section className="relative isolate -mx-4 -mt-4 overflow-hidden bg-[#0a0b09] px-5 pb-8 pt-24 text-white sm:mx-0 sm:mt-0 sm:rounded-[28px] sm:px-8 sm:pb-10 sm:pt-32">
        <img
          src="/challenge-fat-loss.webp"
          alt=""
          className="absolute inset-0 -z-20 size-full object-cover object-[center_30%] opacity-85"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-t from-[#080908] via-[#080908]/65 to-[#080908]/20"
        />

        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#CCFF00]/15 px-3 py-1 text-[12px] font-semibold text-[#CCFF00] backdrop-blur-sm">
          <Flame className="size-3.5" aria-hidden="true" />
          <span>限时专题 · {CHALLENGE_DAYS} 天冲刺</span>
        </div>

        <h2 className="mt-3 text-[34px] font-bold leading-[1.1] tracking-tight sm:text-[42px]">
          {CHALLENGE_TITLE}
        </h2>
        <p className="mt-2.5 max-w-md text-[14px] leading-relaxed text-white/80">
          沿用谭成义减脂方案，在原有力量计划之上叠加 {CHALLENGE_DAYS} 天规律有氧，保肌稳步刷脂。
        </p>

        <button
          type="button"
          onClick={openChallengeVideo}
          className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-white/12 px-4 text-[13px] font-semibold text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95"
        >
          <Play className="size-3.5 fill-current text-[#CCFF00]" aria-hidden="true" />
          <span>观看谭成义专题原视频</span>
        </button>
      </section>

      <section className="apple-card grid grid-cols-3 divide-x divide-contrast/[0.06] py-5 text-center tabular-nums">
        <div className="px-2">
          <div className="text-[22px] font-bold text-fg">{CHALLENGE_DAYS} 天</div>
          <div className="mt-1 text-[12px] text-muted">{CHALLENGE_ROUNDS} 轮 10 天复盘</div>
        </div>
        <div className="px-2">
          <div className="text-[22px] font-bold text-fg">6 次/周</div>
          <div className="mt-1 text-[12px] text-muted">原方案有氧频次</div>
        </div>
        <div className="px-2">
          <div className="text-[22px] font-bold text-fg">30–40 分</div>
          <div className="mt-1 text-[12px] text-muted">首选爬楼 / 爬坡</div>
        </div>
      </section>

      <div>
        <div className="mb-2.5 px-1 text-[13px] font-medium text-muted">执行方法</div>
        <section className="apple-card divide-y divide-contrast/[0.06] px-5">
          {PRINCIPLES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="flex items-start gap-3.5 py-4">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-fg">{title}</div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{desc}</p>
              </div>
            </div>
          ))}
        </section>
      </div>

      {withdrawnOn && (
        <div className="rounded-2xl bg-surface px-4 py-3 text-[13px] text-muted">
          上次参与至 {withdrawnOn}（累计有氧 {pastDays} 天 · {pastMinutes} 分钟），随时可重新开启。
        </div>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={onStart}
          className="volt-btn flex min-h-13 w-full items-center justify-center gap-2 rounded-full text-[16px]"
        >
          <span>
            {withdrawnOn
              ? `重新开启 ${CHALLENGE_DAYS} 天挑战`
              : !hasProfile
                ? '一键建档并开启挑战'
                : `开启 ${CHALLENGE_DAYS} 天挑战`}
          </span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
