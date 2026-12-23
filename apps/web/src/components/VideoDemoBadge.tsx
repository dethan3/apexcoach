import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Play, X } from 'lucide-react';
import type { VideoDemoLink } from '@apexcoach/shared';

interface Props {
  demo?: VideoDemoLink | null;
  compact?: boolean;
}

function platformLabel(platform: string, url?: string): string {
  if (url && url.toLowerCase().includes('bilibili.com')) return 'B站演示';
  const p = platform.toLowerCase();
  if (p === 'douyin') return '抖音演示';
  if (p === 'bilibili') return 'B站演示';
  if (p === 'youtube') return 'YouTube';
  return '视频演示';
}

function parseTimestampToSeconds(ts?: string): number {
  if (!ts) return 0;
  const parts = ts.trim().split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return 0;
}

function buildBilibiliEmbedUrl(demo: VideoDemoLink): string | null {
  const isBili =
    demo.platform.toLowerCase() === 'bilibili' || demo.url.toLowerCase().includes('bilibili.com');
  if (!isBili) return null;
  const match = (demo.url || demo.video_id).match(/BV[0-9A-Za-z]+/);
  if (!match) return null;
  const bvid = match[0];
  const sec = parseTimestampToSeconds(demo.start_ts);
  const params = new URLSearchParams({
    bvid,
    high_quality: '1',
    danmaku: '0',
    autoplay: '0',
  });
  if (sec > 0) params.set('t', String(sec));
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

export function VideoDemoBadge({ demo, compact = false }: Props) {
  const [playerOpen, setPlayerOpen] = useState(false);

  if (!demo || !demo.url) return null;

  const biliEmbedUrl = buildBilibiliEmbedUrl(demo);

  function handleClick(e: React.MouseEvent<HTMLAnchorElement>) {
    // On desktop (>= 768px), open Bilibili videos in an inline modal player
    if (biliEmbedUrl && typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      e.preventDefault();
      setPlayerOpen(true);
    }
  }

  return (
    <>
      <a
        href={demo.jump_url || demo.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        title={`${demo.video_title} · ${demo.timestamp_hint}`}
        className="group inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#CCFF00] hover:text-black active:scale-95"
      >
        <Play className="h-3 w-3 fill-current" />
        <span className="tabular-nums">
          {platformLabel(demo.platform, demo.url)} {demo.start_ts}
        </span>
        {!compact && (
          <span className="hidden text-neutral-400 group-hover:text-black/70 lg:inline">
            · {biliEmbedUrl ? '站内播放' : demo.timestamp_hint}
          </span>
        )}
        <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
      </a>

      {playerOpen &&
        biliEmbedUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md"
            onClick={() => setPlayerOpen(false)}
          >
            <div
              className="apple-card w-full max-w-3xl overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{demo.video_title}</div>
                  <div className="mt-0.5 text-[11px] text-neutral-400 tabular-nums">
                    已定位至 {demo.start_ts} · {demo.creator_name}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={demo.jump_url || demo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-neutral-200 transition hover:bg-white/15 hover:text-white"
                  >
                    <span>去 B站打开</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setPlayerOpen(false)}
                    aria-label="关闭播放器"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-neutral-300 transition hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="relative aspect-video w-full bg-black">
                <iframe
                  src={biliEmbedUrl}
                  title={demo.video_title}
                  className="h-full w-full border-0"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
