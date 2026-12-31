import { ChevronRight, Footprints, X } from 'lucide-react';
import { CARDIO_ACTIVITIES, type ScheduledCardio } from '../local/fatLossChallenge';

export function ChallengeCardioCard({
  cardio,
  onOpen,
  badgeLabel = '限时活动',
  onDismiss,
}: {
  cardio: ScheduledCardio;
  onOpen: () => void;
  badgeLabel?: string;
  onDismiss?: () => void;
}) {
  const done = cardio.loggedMinutes !== null;
  return (
    <div className="apple-card relative overflow-hidden">
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-3.5 px-4 py-4 text-left transition active:bg-raised sm:px-5"
        >
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
              done ? 'bg-[#30D158]/15 text-success' : 'bg-raised text-accent'
            }`}
          >
            <Footprints className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md bg-raised px-1.5 py-0.5 text-[11px] font-medium text-muted">
                {badgeLabel}
              </span>
            </span>
            <span className="mt-1 block truncate text-[15px] font-semibold text-fg">
              {cardio.afterStrength ? '力量后有氧' : '今日有氧'} · {CARDIO_ACTIVITIES[cardio.activity]}
            </span>
            <span className="mt-0.5 block text-[13px] text-muted tabular-nums">
              目标 {cardio.minutes} 分钟
            </span>
          </span>
          <span
            className={`shrink-0 text-[13px] font-semibold tabular-nums ${
              done ? 'text-success' : 'text-accent'
            }`}
          >
            {done ? `已记 ${cardio.loggedMinutes} 分钟` : '去记录'}
          </span>
          <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
        </button>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="在摘要页隐藏临时活动"
            title="暂时隐藏（可在规划页查看）"
            className="flex w-11 shrink-0 items-center justify-center border-l border-contrast/[0.06] text-faint transition hover:text-muted active:bg-raised"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
