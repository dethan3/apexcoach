import { useEffect, useState } from 'react';
import { ArrowUpRight, Play } from 'lucide-react';
import type { VideoDemoLink } from '@apexcoach/shared';
import { isBilibiliDemo, lookupCardVideoDemo } from '../local/knowledge';
import { buildBilibiliEmbedUrl, openFloatingVideo } from './FloatingVideoPlayer';

interface Props {
  demo?: VideoDemoLink | null;
  cardId?: string;
  exerciseName?: string;
  cues?: string[];
  compact?: boolean;
  iconOnly?: boolean;
}

export function VideoDemoBadge({
  demo: planDemo,
  cardId,
  exerciseName,
  cues,
  compact = false,
  iconOnly = false,
}: Props) {
  const [lookup, setLookup] = useState<{ cardId: string; demo?: VideoDemoLink }>();

  // Only render real Bilibili BV links (filter out legacy Douyin links from stored plans)
  const validPlanDemo = isBilibiliDemo(planDemo) ? planDemo! : undefined;

  useEffect(() => {
    if (validPlanDemo || !cardId) return;
    let active = true;
    void lookupCardVideoDemo(cardId)
      .then((demo) => {
        if (active) setLookup({ cardId, demo });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cardId, validPlanDemo]);

  const demo = validPlanDemo ?? (lookup?.cardId === cardId ? lookup?.demo : undefined);
  if (!demo || !demo.url || !isBilibiliDemo(demo)) return null;

  const biliEmbedUrl = buildBilibiliEmbedUrl(demo);

  function handleClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (biliEmbedUrl) {
      e.preventDefault();
      openFloatingVideo({ demo: demo!, exerciseName, cues });
    }
  }

  return (
    <a
      href={demo.jump_url || demo.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      aria-label={`观看 ${exerciseName || demo.video_title} 视频示范`}
      title={`${demo.video_title} · ${demo.timestamp_hint}`}
      className={
        iconOnly
          ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-fg transition hover:bg-[#CCFF00] hover:text-black active:scale-90'
          : 'group inline-flex items-center gap-1.5 rounded-full bg-contrast/[0.08] px-3 py-1.5 text-xs font-bold text-fg transition hover:bg-[#CCFF00] hover:text-black active:scale-95'
      }
    >
      <Play className={iconOnly ? 'ml-0.5 size-3.5 fill-current' : 'h-3 w-3 fill-current'} />
      {!iconOnly && (
        <>
          <span className="tabular-nums">B站演示 {demo.start_ts}</span>
          {!compact && (
            <span className="hidden text-muted group-hover:text-black/70 lg:inline">
              · {biliEmbedUrl ? '站内播放' : demo.timestamp_hint}
            </span>
          )}
          <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
        </>
      )}
    </a>
  );
}
