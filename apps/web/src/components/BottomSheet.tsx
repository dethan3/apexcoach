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

export function BottomSheet({
  title,
  closeLabel = '关闭',
  closeOnLeft,
  onClose,
  onBack,
  tall,
  swipeToClose,
  desktopCentered,
  children,
}: Props) {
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
    if (
      !swipeToClose ||
      !event.isPrimary ||
      event.button !== 0 ||
      (event.target as HTMLElement).closest('button')
    ) {
      return;
    }
    const dialog = dialogRef.current;
    if (dialog) dialog.style.transition = 'none';
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const tracking = drag.current;
    if (!tracking || tracking.pointerId !== event.pointerId) return;
    const distance = event.clientY - tracking.y;
    tracking.distance = distance > Math.abs(event.clientX - tracking.x) ? Math.max(0, distance) : 0;
    dialogRef.current?.style.setProperty('translate', `0 ${tracking.distance}px`);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const tracking = drag.current;
    if (!tracking || tracking.pointerId !== event.pointerId) return;
    drag.current = null;
    const dialog = dialogRef.current;
    if (event.type === 'pointerup' && tracking.distance >= 72) {
      onClose();
      return;
    }
    if (dialog) {
      dialog.style.transition = 'translate 240ms cubic-bezier(0.22, 1, 0.36, 1)';
      dialog.style.setProperty('translate', '0 0px');
      window.setTimeout(() => {
        dialog.style.removeProperty('transition');
        dialog.style.removeProperty('translate');
      }, 250);
    }
  }

  const buttonOnLeft = Boolean(onBack || closeOnLeft);
  const actionButton = (
    <button
      ref={headerButton}
      type="button"
      aria-label={onBack ? '返回' : closeLabel}
      onClick={onBack ?? onClose}
      className="flex size-9 items-center justify-center rounded-full bg-raised text-subtle transition active:scale-90 hover:text-fg"
    >
      {onBack ? (
        <ChevronLeft className="pointer-events-none size-5" aria-hidden="true" />
      ) : (
        <X className="pointer-events-none size-4" aria-hidden="true" />
      )}
    </button>
  );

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
      className={`bottom-sheet fixed inset-x-0 bottom-0 top-auto mx-auto my-0 w-full max-w-xl flex-col overflow-hidden rounded-t-[24px] border border-contrast/[0.08] bg-surface p-0 text-fg ${
        tall ? 'h-[88dvh] max-h-[88dvh]' : 'max-h-[min(88dvh,54rem)]'
      } ${desktopCentered ? 'sm:inset-0 sm:m-auto sm:rounded-[24px]' : ''}`}
    >
      <header
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        className={`shrink-0 border-b border-contrast/[0.06] px-4 sm:px-5 ${
          swipeToClose ? 'select-none' : ''
        }`}
      >
        {swipeToClose && (
          <div aria-hidden="true" className="flex h-5 touch-none items-center justify-center pt-1">
            <span className="h-1 w-9 rounded-full bg-contrast/20" />
          </div>
        )}
        <div
          className={`grid grid-cols-[40px_1fr_40px] items-center gap-2 ${
            swipeToClose ? 'pb-3 pt-1' : 'py-3'
          }`}
        >
          <div className="flex justify-start">{buttonOnLeft ? actionButton : null}</div>
          <h1
            id={titleId}
            className="truncate text-center text-[16px] font-bold tracking-tight text-fg touch-none"
          >
            {title}
          </h1>
          <div className="flex justify-end">{!buttonOnLeft ? actionButton : null}</div>
        </div>
      </header>
      {children}
    </dialog>
  );
}
