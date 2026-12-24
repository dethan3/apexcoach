import { ChevronRight, Footprints } from 'lucide-react';
import { CARDIO_ACTIVITIES, type ScheduledCardio } from '../local/fatLossChallenge';

export function ChallengeCardioCard({ cardio, onOpen }: { cardio: ScheduledCardio; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="apple-card relative flex w-full items-center gap-2.5 overflow-hidden py-4 pl-8 pr-3 text-left sm:gap-3 sm:pl-10 sm:pr-4">
      <span aria-hidden="true" className="pointer-events-none absolute -left-7 top-3 w-[102px] -rotate-45 bg-[#CCFF00] py-0.5 text-center text-[9px] font-black leading-3 text-black">
        大作战
      </span>
      <span className="hidden size-9 sm:flex shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
        <Footprints className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-black text-fg">{cardio.afterStrength ? '有氧加练' : '今日有氧'} · {CARDIO_ACTIVITIES[cardio.activity]}</span>
        <span className="mt-1 block text-xs text-muted">目标 {cardio.minutes} 分钟{cardio.afterStrength && ' · 力量后做'}</span>
      </span>
      <span className={`text-xs font-bold ${cardio.loggedMinutes === null ? 'text-accent' : 'text-success'}`}>
        {cardio.loggedMinutes === null ? '去记录' : `已记 ${cardio.loggedMinutes} 分钟`}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
    </button>
  );
}
