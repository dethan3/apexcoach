import { ChevronRight, Flame, X } from 'lucide-react';
import {
  CHALLENGE_DAYS,
  CHALLENGE_TITLE,
  challengeDay,
  type FatLossChallenge,
} from '../local/fatLossChallenge';

export function FatLossChallengeBanner({
  enrollment,
  onOpen,
  onDismiss,
}: {
  enrollment: FatLossChallenge | null;
  onOpen: () => void;
  onDismiss?: () => void;
}) {
  const day = enrollment ? challengeDay(enrollment.startDate) : 0;
  const label = enrollment?.withdrawnOn
    ? '已退出'
    : day > CHALLENGE_DAYS
      ? '已结束'
      : day > 0
        ? `第 ${day}/${CHALLENGE_DAYS} 天`
        : `${CHALLENGE_DAYS} 天限时`;

  return (
    <div className="apple-card flex w-full items-stretch overflow-hidden">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-13 min-w-0 flex-1 items-center gap-2.5 px-4 text-left transition active:bg-raised"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
          <Flame className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-fg">
          {CHALLENGE_TITLE}
        </span>
        <span className="shrink-0 rounded-md bg-raised px-1.5 py-0.5 text-[11px] font-medium text-muted tabular-nums">
          {label}
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </button>
      {onDismiss && (
        <button
          type="button"
          aria-label="在摘要页隐藏活动入口"
          title="暂时隐藏（可在规划页查看）"
          onClick={onDismiss}
          className="flex w-11 shrink-0 items-center justify-center border-l border-contrast/[0.06] text-faint transition hover:text-muted active:bg-raised"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
