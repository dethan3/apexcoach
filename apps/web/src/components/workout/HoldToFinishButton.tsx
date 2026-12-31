import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Square } from 'lucide-react';
import { showToast } from '../Toast';

interface Props {
  doneSets: number;
  totalSets: number;
  tonnage: number;
  disabled?: boolean;
  holdDurationMs?: number;
  onHoldComplete: () => void;
}

export function HoldToFinishButton({
  doneSets,
  totalSets,
  tonnage,
  disabled = false,
  holdDurationMs = 1200,
  onHoldComplete,
}: Props) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);
  const draggedRef = useRef(false);

  function stopHold() {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pointerIdRef.current = null;
    startPointRef.current = null;
    setHolding(false);
    setProgress(0);
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  function handlePointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (disabled || !e.isPrimary || e.button !== 0) return;
    triggeredRef.current = false;
    draggedRef.current = false;
    pointerIdRef.current = e.pointerId;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    startTimeRef.current = performance.now();
    setHolding(true);
    setProgress(0);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }

    const tick = (now: number) => {
      if (pointerIdRef.current === null) return;
      const ratio = Math.min(1, (now - startTimeRef.current) / holdDurationMs);
      setProgress(ratio);
      if (ratio >= 1) {
        triggeredRef.current = true;
        stopHold();
        try {
          navigator.vibrate?.(35);
        } catch {
          // ignore vibration errors
        }
        onHoldComplete();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (pointerIdRef.current !== e.pointerId || !startPointRef.current) return;
    const dx = Math.abs(e.clientX - startPointRef.current.x);
    const dy = Math.abs(e.clientY - startPointRef.current.y);
    if (dx > 12 || dy > 12) {
      draggedRef.current = true;
      stopHold();
    }
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    if (pointerIdRef.current !== e.pointerId) return;
    const elapsed = performance.now() - startTimeRef.current;
    const wasTriggered = triggeredRef.current;
    const wasDragged = draggedRef.current;
    stopHold();
    if (!wasTriggered && !wasDragged && elapsed < holdDurationMs) {
      showToast('长按 1.2 秒即可提前结束本次训练', 'info');
    }
  }

  function handlePointerCancel(e: ReactPointerEvent<HTMLButtonElement>) {
    if (pointerIdRef.current !== e.pointerId) return;
    stopHold();
  }

  return (
    <div className="pt-2">
      <button
        type="button"
        disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(e) => e.preventDefault()}
        className="relative flex min-h-12 w-full select-none items-center justify-center overflow-hidden rounded-full bg-surface text-[14px] font-semibold text-muted ring-1 ring-inset ring-contrast/[0.08] transition active:scale-[0.99] disabled:opacity-50"
      >
        {/* Smooth horizontal press-and-hold charge bar */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 origin-left bg-danger/20"
          style={{
            transform: `scaleX(${progress})`,
            transition: holding ? 'none' : 'transform 180ms ease-out',
          }}
        />
        <span className="relative z-10 inline-flex items-center gap-2 tabular-nums">
          <Square
            className={`size-3.5 transition ${
              holding ? 'fill-danger text-danger' : 'text-faint'
            }`}
            aria-hidden="true"
          />
          <span className={holding ? 'text-fg' : ''}>
            {holding
              ? '继续按住以提前结束…'
              : `按住提前结束 · 已练 ${doneSets}/${totalSets} 组${tonnage > 0 ? ` · ${tonnage.toLocaleString()} kg` : ''}`}
          </span>
        </span>
      </button>
    </div>
  );
}
