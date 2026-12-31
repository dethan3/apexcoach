import { ArrowRight, Check, Flame } from 'lucide-react';
import type { WarmupItem } from '@apexcoach/shared';
import { VideoDemoBadge } from '../VideoDemoBadge';

interface Props {
  warmups: WarmupItem[];
  checkedWarmups: Record<number, boolean>;
  onToggleWarmup: (idx: number, checked: boolean) => void;
  onCompleteAllAndStart: () => void;
  onSkipToWorkout: () => void;
}

export function WorkoutWarmupSection({
  warmups,
  checkedWarmups,
  onToggleWarmup,
  onCompleteAllAndStart,
  onSkipToWorkout,
}: Props) {
  if (warmups.length === 0) return null;

  const doneCount = warmups.filter((_, i) => checkedWarmups[i]).length;
  const allDone = doneCount === warmups.length;

  return (
    <div className="w-full min-w-0 shrink-0 snap-center px-0.5">
      <div className="apple-card overflow-hidden p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[20px] font-bold leading-snug tracking-tight text-fg">
              练前热身
            </h3>
            <p className="mt-1 text-[13px] text-muted tabular-nums">
              {allDone
                ? `已完成 ${doneCount}/${warmups.length} 项 · 状态已激活`
                : `激活目标肌群与关节 · ${doneCount}/${warmups.length}`}
            </p>
          </div>
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
              allDone ? 'bg-[#CCFF00] text-black' : 'bg-raised text-accent'
            }`}
            aria-hidden="true"
          >
            {allDone ? <Check className="size-4 stroke-[2.8]" /> : <Flame className="size-4" />}
          </span>
        </div>

        {/* Warmup Checklist */}
        <div className="mt-5 divide-y divide-contrast/[0.06] border-y border-contrast/[0.06]">
          {warmups.map((w, idx) => {
            const checked = Boolean(checkedWarmups[idx]);
            return (
              <div key={idx} className="flex items-center justify-between gap-3 py-3.5 text-[14px]">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggleWarmup(idx, !checked)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left transition active:opacity-75"
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full transition ${
                      checked
                        ? 'bg-[#CCFF00] text-black'
                        : 'bg-raised text-transparent ring-1 ring-inset ring-contrast/15'
                    }`}
                  >
                    <Check className="size-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`font-semibold transition ${
                        checked ? 'text-muted line-through' : 'text-fg'
                      }`}
                    >
                      <span>{w.name}</span>
                      <span className="ml-2 text-[13px] font-medium text-muted no-underline">
                        {w.prescription}
                      </span>
                    </div>
                    {w.purpose && (
                      <div className="mt-0.5 text-[12px] leading-snug text-muted">{w.purpose}</div>
                    )}
                  </div>
                </button>
                <VideoDemoBadge
                  demo={w.video_demo}
                  cardId={w.card_id}
                  exerciseName={w.name}
                  cues={w.purpose ? [w.purpose] : undefined}
                  iconOnly
                />
              </div>
            );
          })}
        </div>

        {/* Primary CTA + Quiet Skip Link */}
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={allDone ? onSkipToWorkout : onCompleteAllAndStart}
            className="volt-btn flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px]"
          >
            <span>{allDone ? '进入第 1 个动作' : '完成热身，开始第 1 动作'}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>

          {!allDone && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onSkipToWorkout}
                className="py-1 text-[13px] font-medium text-muted transition hover:text-fg"
              >
                跳过热身，直接开练
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
