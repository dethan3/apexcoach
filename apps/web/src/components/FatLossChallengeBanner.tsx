import { useState } from 'react';
import { ChevronRight, Flame, X } from 'lucide-react';
import { CHALLENGE_DAYS, CHALLENGE_TITLE, challengeDay, type FatLossChallenge } from '../local/fatLossChallenge';

const DISMISSED_KEY = 'apexcoach_fat_loss_banner_hidden';

export function FatLossChallengeBanner({
  enrollment,
  onOpen,
}: {
  enrollment: FatLossChallenge | null;
  onOpen: () => void;
}) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;

  const day = enrollment ? challengeDay(enrollment.startDate) : 0;
  const label = enrollment?.withdrawnOn
    ? '已退出'
    : day > CHALLENGE_DAYS
      ? '已结束'
      : day > 0
        ? `第 ${day}/${CHALLENGE_DAYS} 天`
        : '40 天挑战';

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div className="apple-card flex w-full items-stretch overflow-hidden rounded-[16px]">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 px-3.5 text-left transition active:bg-raised"
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-black">
          <Flame className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-fg">
          {CHALLENGE_TITLE}
        </span>
        <span className="shrink-0 text-xs font-medium text-muted tabular-nums">{label}</span>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="关闭活动横幅"
        onClick={dismiss}
        className="flex min-w-11 shrink-0 items-center justify-center border-l border-contrast/[0.06] text-faint transition hover:text-muted"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
