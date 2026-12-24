import { useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';

interface Props {
  title: string;
  closeLabel?: string;
  closeOnLeft?: boolean;
  onClose: () => void;
  onBack?: () => void;
  tall?: boolean;
  swipeToClose?: boolean;
  desktopCentered?: boolean;
  children: ReactNode;
}

export function BottomSheet({ title, closeLabel = '关闭', closeOnLeft, onClose, onBack, tall, swipeToClose, desktopCentered, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headerButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number; distance: number } | null>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    if (onBack) headerButton.current?.focus({ preventScroll: true });
  }, [title, onBack]);

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (!swipeToClose || !event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const tracking = drag.current;
    if (!tracking || tracking.pointerId !== event.pointerId) return;
    const distance = event.clientY - tracking.y;
    tracking.distance = distance > Math.abs(event.clientX - tracking.x) ? distance : 0;
    dialogRef.current?.style.setProperty('translate', `0 ${tracking.distance}px`);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const tracking = drag.current;
    if (!tracking || tracking.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.type === 'pointerup' && tracking.distance >= 72) {
      onClose();
    } else {
      dialogRef.current?.style.removeProperty('translate');
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-toast-container
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`bottom-sheet fixed inset-x-0 bottom-0 top-auto mx-auto my-0 w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-contrast/10 bg-surface p-0 text-fg ${
        tall ? 'h-[88dvh] max-h-[88dvh]' : 'max-h-[min(88dvh,54rem)]'
      } ${
        desktopCentered ? 'sm:inset-0 sm:m-auto sm:rounded-[28px]' : ''
      }`}
    >
      <header
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        className={`shrink-0 border-b border-contrast/10 px-5 sm:px-6 ${swipeToClose ? 'select-none' : ''}`}
      >
        {swipeToClose && (
          <div aria-hidden="true" className="flex h-6 touch-none items-center justify-center">
            <span className="h-1 w-9 rounded-full bg-contrast/20" />
          </div>
        )}
        <div className={`flex items-center justify-between gap-3 ${swipeToClose ? 'pb-2.5' : 'py-2.5'} ${closeOnLeft || onBack ? 'flex-row-reverse' : ''}`}>
          <h1 id={titleId} className={`text-base font-black ${swipeToClose ? 'flex-1 touch-none self-stretch content-center text-right' : ''}`}>{title}</h1>
          <button
            ref={headerButton}
            type="button"
            aria-label={onBack ? '返回个人中心' : closeLabel}
            onClick={onBack ?? onClose}
            className="flex size-11 items-center justify-center rounded-full bg-contrast/[0.07] text-subtle transition active:scale-95"
          >
            {onBack ? <ChevronLeft className="pointer-events-none size-5" aria-hidden="true" /> : <X className="pointer-events-none size-5" aria-hidden="true" />}
          </button>
        </div>
      </header>
      {children}
    </dialog>
  );
}
