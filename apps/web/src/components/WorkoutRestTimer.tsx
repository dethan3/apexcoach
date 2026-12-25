import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Minus, Plus, SkipForward } from 'lucide-react';
import {
  parseRestPreset,
  REST_MAX_SECONDS,
  REST_MIN_SECONDS,
  REST_PRESETS,
} from '../hooks/useRestTimer';
import { BottomSheet } from './BottomSheet';

export { parseRestPreset };

export function RestProgressRing({
  progress,
  urgent,
  size = 22,
}: {
  progress: number;
  urgent: boolean;
  size?: number;
}) {
  const stroke = 2.6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.18}
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={urgent ? '#FF9F0A' : '#CCFF00'}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="motion-safe:transition-[stroke-dashoffset,stroke] motion-safe:duration-300"
      />
    </svg>
  );
}

/**
 * Detects an iOS Dynamic Island device running as an installed standalone PWA
 * (safe-area-inset-top >= 54px, vs 47px on notched iPhones and 20px on classic iPhones).
 */
function detectDynamicIslandPwa(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const isStandalone =
    window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
    ('standalone' in navigator && (navigator as Navigator & { standalone?: boolean }).standalone === true);
  if (!isStandalone) return false;
  const isIos = /iPhone/i.test(navigator.userAgent);
  if (!isIos) return false;

  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;';
  document.body.appendChild(probe);
  const topInset = probe.getBoundingClientRect().height;
  probe.remove();
  return topInset >= 54;
}

export function WorkoutRestSettings({
  preset,
  onSave,
  onClose,
}: {
  preset: number | null;
  onSave: (preset: number | null) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<number | 'plan' | 'custom'>(
    preset === null
      ? 'plan'
      : (REST_PRESETS as readonly number[]).includes(preset)
        ? preset
        : 'custom',
  );
  const [custom, setCustom] = useState(preset?.toString() ?? '');
  const seconds = choice === 'custom' ? parseRestPreset(custom) : choice === 'plan' ? null : choice;
  const options = [
    { key: 'plan' as const, label: '按计划' },
    ...REST_PRESETS.map((value) => ({ key: value, label: `${value} 秒` })),
    { key: 'custom' as const, label: '自定义' },
  ];

  return (
    <BottomSheet title="组间休息" onClose={onClose} desktopCentered>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (choice !== 'custom' || seconds !== null) onSave(seconds);
        }}
        className="safe-pb min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4"
      >
        <p className="text-sm text-muted">
          从下一组开始使用。按计划时，每个动作采用自己的建议时长。
        </p>
        <div role="group" aria-label="休息时长" className="grid grid-cols-3 gap-2">
          {options.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={choice === key}
              onClick={() => setChoice(key)}
              className={`min-h-11 rounded-xl px-2 text-sm font-bold ${
                choice === key ? 'volt-btn' : 'bg-raised text-fg'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {choice === 'custom' && (
          <label className="block text-sm font-bold text-fg">
            秒数
            <input
              type="number"
              inputMode="numeric"
              step={1}
              min={REST_MIN_SECONDS}
              max={REST_MAX_SECONDS}
              required
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder={`${REST_MIN_SECONDS}–${REST_MAX_SECONDS} 秒`}
              className="mt-1.5 h-12 w-full rounded-xl border border-contrast/15 bg-raised px-3 text-base text-fg"
            />
          </label>
        )}
        <button
          type="submit"
          disabled={choice === 'custom' && seconds === null}
          className="volt-btn mb-2 min-h-12 w-full rounded-full text-sm font-bold disabled:opacity-45"
        >
          保存
        </button>
      </form>
    </BottomSheet>
  );
}

/**
 * Top Floating Morphing Dynamic Island shown ONLY when the user leaves the Training tab
 * while a rest countdown is active.
 * - On Dynamic Island iPhones (standalone PWA, safe-area-inset-top >= 54px): wraps left/right
 *   around the hardware camera cutout (`top: 11px`, `height: 37px`, ring on left, timer on right).
 * - On all other devices: floats cleanly below `env(safe-area-inset-top)`.
 * - Uses fixed smooth radius (22px -> 26px) without backdrop-filter for 60/120fps morphing.
 */
export function WorkoutRestDock({
  seconds,
  total,
  contextLabel,
  onAdjust,
  onSkip,
  onReturnToWorkout,
}: {
  seconds: number;
  total: number;
  contextLabel?: string;
  onAdjust: (seconds: number) => void;
  onSkip: () => void;
  onReturnToWorkout?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [dynamicIslandPwa] = useState(() => detectDynamicIslandPwa());
  const shellRef = useRef<HTMLDivElement | null>(null);
  const controlsId = useId();
  const timerId = useId();

  const ratio = Math.min(1, Math.max(0, seconds / Math.max(1, total)));
  const urgent = seconds > 0 && seconds <= 5;
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const wrapCamera = dynamicIslandPwa && !expanded;

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (event: PointerEvent) => {
      if (shellRef.current && !shellRef.current.contains(event.target as Node)) {
        setExpanded(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  return createPortal(
    <aside
      aria-label="组间休息倒计时"
      data-island-wrap={dynamicIslandPwa}
      className="rest-island-container pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
    >
      <div
        ref={shellRef}
        data-expanded={expanded}
        data-urgent={urgent}
        data-island-wrap={wrapCamera}
        className="rest-island-shell pointer-events-auto relative overflow-hidden text-white"
      >
        {wrapCamera ? (
          /* iPhone Dynamic Island hardware camera-wrap compact state */
          <button
            type="button"
            aria-label="展开休息计时操作"
            aria-expanded={false}
            aria-controls={controlsId}
            aria-describedby={timerId}
            onClick={() => setExpanded(true)}
            className="flex h-[37px] w-full items-center justify-between px-3 text-left"
          >
            <RestProgressRing progress={ratio} urgent={urgent} size={20} />
            <span className="w-[126px] shrink-0" aria-hidden="true" />
            <span
              id={timerId}
              role="timer"
              className={`min-w-[3.2ch] text-right text-[14px] font-bold leading-none tabular-nums ${
                urgent ? 'text-[#FF9F0A]' : 'text-[#CCFF00]'
              }`}
            >
              {time}
            </span>
          </button>
        ) : (
          /* Standard compact pill or expanded island header */
          <button
            type="button"
            aria-label={expanded ? '收起休息计时操作' : '展开休息计时操作'}
            aria-expanded={expanded}
            aria-controls={controlsId}
            aria-describedby={timerId}
            onClick={() => setExpanded((open) => !open)}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <RestProgressRing progress={ratio} urgent={urgent} size={expanded ? 26 : 22} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-semibold tracking-tight text-white/75">
                    {urgent ? '准备下一组' : '组间休息'}
                  </span>
                  {expanded && contextLabel && (
                    <span className="truncate text-[11px] text-white/45">· {contextLabel}</span>
                  )}
                </div>
                {expanded && (
                  <div className="mt-0.5 text-[10px] text-white/40 tabular-nums">
                    共 {total} 秒
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span
                id={timerId}
                role="timer"
                className={`font-bold leading-none tabular-nums tracking-tight ${
                  expanded ? 'text-[22px]' : 'text-[17px]'
                } ${urgent ? 'text-[#FF9F0A]' : 'text-white'}`}
              >
                {time}
              </span>
              <ChevronDown
                className={`size-4 text-white/55 transition-transform duration-250 ${
                  expanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </div>
          </button>
        )}

        {/* Smooth GPU-friendly expanded body */}
        <div
          id={controlsId}
          aria-hidden={!expanded}
          className="rest-island-body"
          data-expanded={expanded}
        >
          <div className="overflow-hidden">
            <div className="px-3.5 pb-3.5 pt-1">
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className={`h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-300 ${
                    urgent ? 'bg-[#FF9F0A]' : 'bg-[#CCFF00]'
                  }`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] font-semibold">
                <button
                  type="button"
                  tabIndex={expanded ? 0 : -1}
                  aria-label="减少 15 秒"
                  onClick={() => onAdjust(-15)}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full bg-white/12 px-3 text-white transition active:scale-95"
                >
                  <Minus className="size-3.5" aria-hidden="true" />
                  <span>15 秒</span>
                </button>
                <button
                  type="button"
                  tabIndex={expanded ? 0 : -1}
                  aria-label="增加 30 秒"
                  onClick={() => onAdjust(30)}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full bg-white/12 px-3 text-white transition active:scale-95"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>30 秒</span>
                </button>
                <button
                  type="button"
                  tabIndex={expanded ? 0 : -1}
                  onClick={onSkip}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full bg-[#CCFF00] px-3 font-bold text-black transition active:scale-95"
                >
                  <SkipForward className="size-3.5" aria-hidden="true" />
                  <span>跳过</span>
                </button>
              </div>

              {onReturnToWorkout && (
                <button
                  type="button"
                  tabIndex={expanded ? 0 : -1}
                  onClick={() => {
                    setExpanded(false);
                    onReturnToWorkout();
                  }}
                  className="mt-2.5 flex min-h-9 w-full items-center justify-center gap-1 rounded-full bg-white/8 text-[12px] font-semibold text-white/80 transition hover:bg-white/14 hover:text-white"
                >
                  <span>回到训练</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>,
    document.body,
  );
}
