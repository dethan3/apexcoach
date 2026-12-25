import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { WarmupItem } from '@apexcoach/shared';
import { VideoDemoBadge } from '../VideoDemoBadge';

interface Props {
  warmups: WarmupItem[];
  checkedWarmups: Record<number, boolean>;
  onToggleWarmup: (idx: number, checked: boolean) => void;
}

export function WorkoutWarmupSection({ warmups, checkedWarmups, onToggleWarmup }: Props) {
  const doneCount = warmups.filter((_, i) => checkedWarmups[i]).length;
  const [open, setOpen] = useState(doneCount < warmups.length);

  if (warmups.length === 0) return null;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="mb-2 flex w-full items-center justify-between px-1 text-left"
      >
        <span className="text-[13px] font-semibold text-muted">
          练前热身 · {doneCount}/{warmups.length}
        </span>
        <ChevronDown
          className={`size-4 text-faint transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <section className="apple-card divide-y divide-contrast/[0.06] px-4">
          {warmups.map((w, idx) => (
            <label
              key={idx}
              className="flex items-center justify-between gap-3 py-3 text-[14px]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <input
                  type="checkbox"
                  checked={Boolean(checkedWarmups[idx])}
                  onChange={(e) => onToggleWarmup(idx, e.target.checked)}
                  className="size-5 shrink-0 rounded-full accent-[#CCFF00]"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-fg">
                    <span>{w.name}</span>
                    <span className="ml-2 text-[13px] font-medium text-muted">
                      {w.prescription}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted">{w.purpose}</div>
                </div>
              </div>
              <VideoDemoBadge demo={w.video_demo} cardId={w.card_id} compact />
            </label>
          ))}
        </section>
      )}
    </div>
  );
}
