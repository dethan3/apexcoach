import { useState } from 'react';
import { ChevronRight, Flame, X } from 'lucide-react';
import { CHALLENGE_DAYS, CHALLENGE_TITLE, challengeDay, type FatLossChallenge } from '../local/fatLossChallenge';

const DISMISSED_KEY = 'apexcoach_fat_loss_banner_hidden';

export function FatLossChallengeBanner({ enrollment, onOpen }: { enrollment: FatLossChallenge | null; onOpen: () => void }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;

  const day = enrollment ? challengeDay(enrollment.startDate) : 0;
  const label = enrollment?.withdrawnOn ? '已退出' : day > CHALLENGE_DAYS ? '已结束' : day > 0 ? `第 ${day} / ${CHALLENGE_DAYS} 天` : '40 天挑战';

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Keep the current banner dismissed when storage is unavailable.
    }
  }

  return (
    <div className="flex w-full items-stretch overflow-hidden rounded-xl border border-accent/20 bg-accent/[0.07]">
      <button type="button" onClick={onOpen}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2.5 text-left transition hover:bg-accent/10 sm:px-3.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-[#CCFF00] text-black">
          <Flame className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-black text-fg sm:text-sm">{CHALLENGE_TITLE}</span>
        <span className="shrink-0 text-[11px] font-semibold text-muted">{label}</span>
        <ChevronRight className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
      </button>
      <button type="button" aria-label="关闭活动横幅" onClick={dismiss}
        className="flex min-w-11 shrink-0 items-center justify-center border-l border-accent/15 text-muted transition hover:bg-accent/10">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
