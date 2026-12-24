import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastPayload {
  id: number;
  message: string;
  tone: ToastTone;
}

type Listener = (toast: ToastPayload) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function showToast(message: string, tone: ToastTone = 'info') {
  const payload: ToastPayload = { id: nextId++, message, tone };
  for (const fn of listeners) fn(payload);
}

export function ToastHost() {
  const [items, setItems] = useState<ToastPayload[]>([]);

  useEffect(() => {
    const onToast: Listener = (t) => {
      setItems((prev) => [...prev.slice(-2), t]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, 2800);
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  if (items.length === 0) return null;

  const dialog = document.querySelector('dialog[data-toast-container][open]');
  const notifications = (
    <div
      aria-live="polite"
      className={`pointer-events-none inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 ${
        dialog ? 'absolute bottom-18' : 'fixed bottom-20 md:bottom-6'
      }`}
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="apple-card pointer-events-auto flex max-w-md items-center gap-2.5 border border-contrast/15 px-4 py-2.5 text-xs font-bold text-fg shadow-2xl"
        >
          {item.tone === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />}
          {item.tone === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-danger" />}
          {item.tone === 'info' && <Info className="h-4 w-4 shrink-0 text-success" />}
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  );
  return dialog ? createPortal(notifications, dialog) : notifications;
}
