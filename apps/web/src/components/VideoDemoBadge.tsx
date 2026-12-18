import { ArrowUpRight, Play } from 'lucide-react';
import type { VideoDemoLink } from '@apexcoach/shared';

interface Props {
  demo?: VideoDemoLink | null;
  compact?: boolean;
}

function platformLabel(platform: string): string {
  const p = platform.toLowerCase();
  if (p === 'douyin') return '抖音演示';
  if (p === 'bilibili') return 'B站演示';
  if (p === 'youtube') return 'YouTube';
  return '视频演示';
}

export function VideoDemoBadge({ demo, compact = false }: Props) {
  if (!demo || !demo.url) return null;

  return (
    <a
      href={demo.jump_url || demo.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${demo.video_title} · ${demo.timestamp_hint}`}
      className="group inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#CCFF00] hover:text-black active:scale-95"
    >
      <Play className="h-3 w-3 fill-current" />
      <span className="tabular-nums">
        {platformLabel(demo.platform)} {demo.start_ts}
      </span>
      {!compact && (
        <span className="hidden text-neutral-400 group-hover:text-black/70 lg:inline">
          · {demo.timestamp_hint}
        </span>
      )}
      <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
    </a>
  );
}
