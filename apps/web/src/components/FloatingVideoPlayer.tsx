import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowUpRight,
  GripHorizontal,
  Maximize2,
  PictureInPicture2,
  RectangleHorizontal,
  RectangleVertical,
  X,
} from 'lucide-react';
import type { VideoDemoLink, VideoOrientation } from '@apexcoach/shared';
import {
  getCachedVideoOrientation,
  isBilibiliDemo,
  lookupVideoOrientation,
} from '../local/knowledge';

export interface FloatingVideoPayload {
  demo: VideoDemoLink;
  exerciseName?: string;
  cues?: string[];
}

type PlayerMode = 'modal' | 'pip';

interface PlayerState {
  payload: FloatingVideoPayload | null;
  mode: PlayerMode;
  orientation: VideoOrientation;
  manualOrientation: boolean;
  sessionId: number;
}

let state: PlayerState = {
  payload: null,
  mode: 'modal',
  orientation: 'landscape',
  manualOrientation: false,
  sessionId: 0,
};
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

export function openFloatingVideo(payload: FloatingVideoPayload) {
  const sessionId = state.sessionId + 1;
  const cached = getCachedVideoOrientation(payload.demo);
  state = {
    payload,
    mode: 'modal',
    orientation: cached ?? 'landscape',
    manualOrientation: false,
    sessionId,
  };
  emit();

  if (!cached) {
    void lookupVideoOrientation(payload.demo).then((detected) => {
      if (
        detected &&
        state.sessionId === sessionId &&
        !state.manualOrientation &&
        state.orientation !== detected
      ) {
        state = { ...state, orientation: detected };
        emit();
      }
    });
  }
}

export function closeFloatingVideo() {
  if (!state.payload) return;
  state = { ...state, payload: null, mode: 'modal', manualOrientation: false };
  emit();
}

export function setFloatingVideoMode(mode: PlayerMode) {
  if (!state.payload || state.mode === mode) return;
  state = { ...state, mode };
  emit();
}

export function toggleFloatingVideoOrientation() {
  if (!state.payload) return;
  state = {
    ...state,
    orientation: state.orientation === 'portrait' ? 'landscape' : 'portrait',
    manualOrientation: true,
  };
  emit();
}

function parseTimestampToSeconds(ts?: string): number {
  if (!ts) return 0;
  const parts = ts.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return 0;
}

export function buildBilibiliEmbedUrl(demo: VideoDemoLink): string | null {
  if (!isBilibiliDemo(demo)) return null;
  const match = (demo.url || demo.video_id).match(/BV[0-9A-Za-z]+/);
  if (!match) return null;
  const bvid = match[0];
  const sec = parseTimestampToSeconds(demo.start_ts);
  const params = new URLSearchParams({
    bvid,
    isOutside: 'true',
    as_wide: '1',
    high_quality: '1',
    danmaku: '0',
    autoplay: '0',
  });
  if (sec > 0) params.set('t', String(sec));
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

function getDefaultPipPosition(orientation: VideoOrientation): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 12, y: 72 };
  const isDesktop = window.innerWidth >= 640;
  const pipWidth =
    orientation === 'portrait' ? (isDesktop ? 220 : 176) : isDesktop ? 304 : 236;
  return {
    x: Math.max(10, window.innerWidth - pipWidth - 12),
    y: 72,
  };
}

function clampPipPosition(x: number, y: number, elWidth: number, elHeight: number) {
  const pad = 8;
  const maxX = Math.max(pad, window.innerWidth - elWidth - pad);
  const maxY = Math.max(pad, window.innerHeight - elHeight - pad);
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

export function FloatingVideoPlayer() {
  const { payload, mode, orientation } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pipBoxRef = useRef<HTMLDivElement | null>(null);
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>(() =>
    getDefaultPipPosition('landscape'),
  );
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const demo = payload?.demo;
  const embedUrl = demo ? buildBilibiliEmbedUrl(demo) : null;
  const isOpen = Boolean(payload && demo && embedUrl);
  const isPip = mode === 'pip';
  const isPortrait = orientation === 'portrait';

  // Reset PiP corner neatly whenever a brand-new video opens
  const videoIdentity = demo ? `${demo.url}#${demo.start_ts ?? ''}` : '';
  useEffect(() => {
    if (videoIdentity) setPipPos(getDefaultPipPosition(orientation));
  }, [videoIdentity]);

  // Re-clamp PiP position whenever orientation or viewport changes while in PiP
  useEffect(() => {
    if (!isOpen || !isPip) return;
    const clampCurrent = () => {
      const rect = pipBoxRef.current?.getBoundingClientRect();
      const fallbackW = isPortrait
        ? window.innerWidth >= 640
          ? 220
          : 176
        : window.innerWidth >= 640
          ? 304
          : 236;
      const fallbackH = isPortrait ? 340 : 180;
      setPipPos((prev) =>
        clampPipPosition(prev.x, prev.y, rect?.width ?? fallbackW, rect?.height ?? fallbackH),
      );
    };
    const raf = window.requestAnimationFrame(clampCurrent);
    window.addEventListener('resize', clampCurrent);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', clampCurrent);
    };
  }, [isOpen, isPip, isPortrait]);

  // Promote host to browser Top Layer via Popover API so it renders above native <dialog> BottomSheets
  useLayoutEffect(() => {
    const el = hostRef.current as
      | (HTMLDivElement & {
          showPopover?: () => void;
          hidePopover?: () => void;
        })
      | null;
    if (!el || !isOpen) return;
    try {
      if (typeof el.showPopover === 'function' && !el.matches(':popover-open')) {
        el.showPopover();
      }
    } catch {
      // Fallback to normal fixed z-index positioning when Popover API is unavailable
    }
    return () => {
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        // ignore
      }
    };
  }, [isOpen]);

  // Close modal with Escape key
  useEffect(() => {
    if (!isOpen || isPip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeFloatingVideo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPip]);

  if (!isOpen || !demo || !embedUrl) return null;

  const cues = payload?.cues?.filter(Boolean).slice(0, 3) ?? [];

  function handleDragStart(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isPip || !e.isPrimary || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pipPos.x,
      originY: pipPos.y,
    };
  }

  function handleDragMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const rect = pipBoxRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 220;
    const h = rect?.height ?? 320;
    const next = clampPipPosition(
      d.originX + (e.clientX - d.startX),
      d.originY + (e.clientY - d.startY),
      w,
      h,
    );
    setPipPos(next);
  }

  function handleDragEnd(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  const hostClassName = isPip
    ? `fixed left-0 top-0 z-[70] m-0 overflow-visible border-0 bg-transparent p-0 ${
        isPortrait ? 'w-[176px] sm:w-[220px]' : 'w-[236px] sm:w-[304px]'
      }`
    : 'fixed inset-0 z-[70] m-0 flex h-dvh w-screen max-h-none max-w-none items-center justify-center border-0 bg-scrim p-3 backdrop-blur-md sm:p-6';

  const cardClassName = isPip
    ? 'overflow-hidden rounded-[18px] bg-[#0a0a0c] text-white shadow-2xl ring-1 ring-white/15'
    : `apple-card modal-panel flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-[24px] shadow-2xl ${
        isPortrait ? 'max-w-[396px]' : 'max-w-2xl'
      }`;

  const videoFrameClassName = isPip
    ? isPortrait
      ? 'relative aspect-[9/15] w-full overflow-hidden bg-black'
      : 'relative aspect-video w-full overflow-hidden bg-black'
    : isPortrait
      ? 'relative h-[min(64dvh,600px)] w-full shrink-0 overflow-hidden bg-black'
      : 'relative aspect-video w-full shrink-0 overflow-hidden bg-black';

  return (
    <div
      ref={hostRef}
      popover="manual"
      style={
        isPip
          ? {
              transform: `translate3d(${pipPos.x}px, ${pipPos.y}px, 0)`,
            }
          : undefined
      }
      className={hostClassName}
      onClick={!isPip ? closeFloatingVideo : undefined}
    >
      <div
        ref={pipBoxRef}
        onClick={(e) => e.stopPropagation()}
        className={cardClassName}
      >
        {/* Top Bar: Full header in Modal mode; compact draggable handle in PiP mode */}
        {isPip ? (
          <div
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            className="flex h-9 cursor-grab touch-none select-none items-center justify-between gap-1 bg-[#141416] px-2 text-white active:cursor-grabbing"
          >
            <div className="flex min-w-0 items-center gap-1">
              <GripHorizontal className="size-3.5 shrink-0 text-white/45" aria-hidden="true" />
              <span className="truncate text-[11px] font-semibold text-white/90">
                {payload?.exerciseName || demo.video_title}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={toggleFloatingVideoOrientation}
                aria-label={isPortrait ? '切换为横屏' : '切换为竖屏'}
                title={isPortrait ? '切换横屏' : '切换竖屏'}
                className="flex size-7 items-center justify-center rounded-full text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                {isPortrait ? (
                  <RectangleHorizontal className="size-3.5" aria-hidden="true" />
                ) : (
                  <RectangleVertical className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setFloatingVideoMode('modal')}
                aria-label="放大视频"
                title="放大观看"
                className="flex size-7 items-center justify-center rounded-full text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                <Maximize2 className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={closeFloatingVideo}
                aria-label="关闭小窗"
                className="flex size-7 items-center justify-center rounded-full text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2.5 border-b border-contrast/[0.06] px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <div className="truncate text-[15px] font-bold text-fg">
                {payload?.exerciseName || demo.video_title}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-muted tabular-nums">
                {demo.start_ts && demo.start_ts !== '00:00' ? `定位 ${demo.start_ts} · ` : ''}
                {demo.creator_name}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleFloatingVideoOrientation}
                aria-label={isPortrait ? '切换为横屏比例' : '切换为竖屏比例'}
                title={isPortrait ? '切换为横屏 (16:9)' : '切换为竖屏 (9:16)'}
                className="flex size-8 items-center justify-center rounded-full bg-raised text-subtle transition hover:bg-contrast/15 hover:text-fg active:scale-95"
              >
                {isPortrait ? (
                  <RectangleHorizontal className="size-4" aria-hidden="true" />
                ) : (
                  <RectangleVertical className="size-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setFloatingVideoMode('pip')}
                aria-label="切换为悬浮小窗"
                title="悬浮小窗（边看边练）"
                className="inline-flex h-8 items-center gap-1 rounded-full bg-raised px-2.5 text-[12px] font-semibold text-fg transition hover:bg-contrast/15 active:scale-95"
              >
                <PictureInPicture2 className="size-3.5" aria-hidden="true" />
                <span>小窗</span>
              </button>
              <a
                href={demo.jump_url || demo.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="去 B 站打开"
                title="去 B 站打开"
                className="flex size-8 items-center justify-center rounded-full bg-raised text-secondary transition hover:bg-contrast/15 hover:text-fg"
              >
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={closeFloatingVideo}
                aria-label="关闭播放器"
                className="flex size-8 items-center justify-center rounded-full bg-raised text-subtle transition hover:bg-contrast/15 hover:text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Single Persistent Iframe — Zero reload when toggling Modal <-> PiP or Portrait <-> Landscape */}
        <div className={videoFrameClassName}>
          <iframe
            src={embedUrl}
            title={demo.video_title}
            scrolling="no"
            referrerPolicy="no-referrer"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            className={`absolute inset-0 h-full w-full border-0 ${
              dragging ? 'pointer-events-none' : ''
            }`}
          />
        </div>

        {/* Form Cues Footer (Modal mode only, when cues exist) */}
        {!isPip && cues.length > 0 && (
          <div className="subtle-scroll overflow-y-auto border-t border-contrast/[0.06] px-4 py-3 sm:px-5">
            <div className="text-[11px] font-semibold text-muted">动作要点</div>
            <ul className="mt-1 space-y-1 text-[13px] leading-relaxed text-subtle">
              {cues.map((cue, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="text-accent">·</span>
                  <span>{cue}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
