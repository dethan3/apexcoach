import { useEffect, useState } from 'react';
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

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {items.map((item) => (
        <div
          key={item.id}
          className="apple-card pointer-events-auto flex max-w-md items-center gap-2.5 border border-white/15 px-4 py-2.5 text-xs font-bold text-white shadow-2xl"
        >
          {item.tone === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#CCFF00]" />}
          {item.tone === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-[#FA114F]" />}
          {item.tone === 'info' && <Info className="h-4 w-4 shrink-0 text-emerald-400" />}
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  );
}
