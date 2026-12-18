/**
 * Standard video timestamp citation formatter: [YYYY-MM-DD MM:SS]
 */
export function formatCitationTag(publishDate: string, startTs: string): string {
  const cleanDate = publishDate.trim().slice(0, 10);
  const cleanTs = startTs.trim();
  return `[${cleanDate} ${cleanTs}]`;
}

export interface ResolvedCitation {
  tag: string;
  video_id: string;
  source_id?: string;
  creator_name?: string;
  video_title?: string;
  video_url?: string;
  publish_date: string;
  start_ts: string;
  end_ts: string;
  note?: string;
}

export const CITATION_TAG_REGEX = /\[(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2}(?::\d{2})?)\]/g;

export function extractCitationTags(text: string): string[] {
  const matches = text.match(CITATION_TAG_REGEX);
  return matches ? Array.from(new Set(matches)) : [];
}
