import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  className: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalOverlay({ className, onClose, children }: Props) {
  return createPortal(
    <div
      className={`modal-overlay fixed inset-0 z-50 flex justify-center bg-scrim ${className}`}
      onClick={onClose}
    >
      {children}
    </div>,
    document.body,
  );
}
