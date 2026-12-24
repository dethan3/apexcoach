import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Timer } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

const PRESETS = [30, 60, 90, 120, 180];
const MIN_SECONDS = 15;
const MAX_SECONDS = 600;

export function parseRestPreset(raw: string | null): number | null {
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ? seconds : null;
}

export function WorkoutRestSettings({ preset, onSave, onClose }: {
  preset: number | null;
  onSave: (preset: number | null) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<number | 'plan' | 'custom'>(
    preset === null ? 'plan' : PRESETS.includes(preset) ? preset : 'custom',
  );
  const [custom, setCustom] = useState(preset?.toString() ?? '');
  const seconds = choice === 'custom' ? parseRestPreset(custom) : choice === 'plan' ? null : choice;
  const options = [
    { key: 'plan' as const, label: '按课表' },
    ...PRESETS.map((value) => ({ key: value, label: `${value} 秒` })),
    { key: 'custom' as const, label: '自定义' },
  ];

  return (
    <BottomSheet title="组间休息" onClose={onClose} desktopCentered>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (choice !== 'custom' || seconds !== null) onSave(seconds);
      }} className="safe-pb min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4">
        <p className="text-sm text-muted">从下一组开始使用。按课表时，每个动作采用自己的建议时长。</p>
        <div role="group" aria-label="休息时长" className="grid grid-cols-3 gap-2">
          {options.map(({ key, label }) => (
            <button key={key} type="button" aria-pressed={choice === key} onClick={() => setChoice(key)}
              className={`min-h-11 rounded-xl px-2 text-sm font-bold ${choice === key ? 'volt-btn' : 'bg-raised text-fg'}`}>
              {label}
            </button>
          ))}
        </div>
        {choice === 'custom' && (
          <label className="block text-sm font-bold text-fg">
            秒数
            <input type="number" inputMode="numeric" step={1} min={MIN_SECONDS} max={MAX_SECONDS}
              required value={custom} onChange={(event) => setCustom(event.target.value)}
              placeholder={`${MIN_SECONDS}–${MAX_SECONDS} 秒`}
              className="mt-1.5 h-12 w-full rounded-xl border border-contrast/15 bg-raised px-3 text-base text-fg" />
          </label>
        )}
        <button type="submit" disabled={choice === 'custom' && seconds === null} className="volt-btn mb-2 min-h-12 w-full rounded-full text-sm font-bold disabled:opacity-45">
          保存
        </button>
      </form>
    </BottomSheet>
  );
}

export function WorkoutRestDock({ seconds, total, onAdjust, onSkip }: {
  seconds: number;
  total: number;
  onAdjust: (seconds: number) => void;
  onSkip: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [installed] = useState(() =>
    window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
      || ('standalone' in navigator && navigator.standalone === true),
  );
  const controlsId = useId();
  const timerId = useId();
  const progress = Math.min(100, (seconds / Math.max(1, total)) * 100);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return createPortal(
    <aside
      aria-label="组间休息倒计时"
      data-installed={installed}
      className="workout-rest-island pointer-events-none fixed inset-x-0 z-40 flex flex-col items-center gap-2"
      onKeyDown={(event) => { if (event.key === 'Escape') setExpanded(false); }}
    >
      <div className="workout-rest-status-fill" aria-hidden="true" />
      <button
        type="button"
        aria-label={expanded ? '收起休息计时操作' : '展开休息计时操作'}
        aria-expanded={expanded}
        aria-controls={controlsId}
        aria-describedby={timerId}
        onClick={() => setExpanded((open) => !open)}
        className="workout-rest-toggle pointer-events-auto relative inline-flex min-h-11 items-center gap-2.5 overflow-hidden rounded-full bg-black px-4 text-white shadow-lg ring-1 ring-white/15"
      >
        <Timer className="size-4 text-[#CCFF00]" aria-hidden="true" />
        <span id={timerId} role="timer" className="min-w-[3ch] text-center text-lg font-black leading-none tabular-nums">{time}</span>
        <ChevronDown className={`size-4 text-white/70 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
        <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 bg-white/15">
          <span className="block h-full bg-[#CCFF00] motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${progress}%` }} />
        </span>
      </button>
      <div
        id={controlsId}
        hidden={!expanded}
        className="workout-rest-actions pointer-events-auto items-center justify-center gap-1.5 rounded-2xl bg-black p-1.5 text-xs font-bold text-white shadow-xl ring-1 ring-white/15"
      >
        <button type="button" aria-label="减少 15 秒" onClick={() => onAdjust(-15)} className="min-h-11 min-w-11 rounded-full bg-white/15 px-3">
          −15 秒
        </button>
        <button type="button" aria-label="增加 30 秒" onClick={() => onAdjust(30)} className="min-h-11 min-w-11 rounded-full bg-white/15 px-3">
          +30 秒
        </button>
        <button type="button" onClick={onSkip} className="min-h-11 rounded-full bg-[#CCFF00] px-3 text-black">
          跳过休息
        </button>
      </div>
    </aside>,
    document.body,
  );
}
