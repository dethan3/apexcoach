import {
  buildVideoDemoLink,
  type KnowledgeCardRecord,
  type VideoDemoLink,
  type VideoOrientation,
} from '@apexcoach/shared';

export interface StaticVideoMeta {
  video_id: string;
  source_id: string;
  creator_name: string;
  platform: string;
  title: string;
  url: string;
  publish_date: string;
  duration_str: string;
  orientation?: VideoOrientation;
}

export interface StaticClaimRecord {
  claim_id: string;
  source_id: string;
  video_id: string;
  publish_date: string;
  start_ts: string;
  end_ts: string;
  domain: string;
  concept: string;
  stance: string;
  applicable_context: string;
  confidence: number;
}

export interface StaticKnowledgeBundle {
  stats: {
    sources: number;
    videos: number;
    cards: number;
    claims: number;
    books: number;
  };
  videos: Record<string, StaticVideoMeta>;
  video_orientations?: Record<string, VideoOrientation>;
  cards: KnowledgeCardRecord[];
  claims: StaticClaimRecord[];
}

export interface BookListItem {
  id: string;
  title: string;
  file: string;
  size_kb: number;
}

interface IndexedCard {
  card: KnowledgeCardRecord;
  titleLower: string;
  conceptsLower: string;
  payloadLower: string;
}

interface IndexedClaim {
  claim: StaticClaimRecord;
  conceptLower: string;
  stanceLower: string;
  ctxLower: string;
}

interface KnowledgeSearchIndex {
  bundle: StaticKnowledgeBundle;
  cards: IndexedCard[];
  claims: IndexedClaim[];
}

let bundlePromise: Promise<StaticKnowledgeBundle> | null = null;
let loadedBundle: StaticKnowledgeBundle | null = null;
let searchIndexCache: KnowledgeSearchIndex | null = null;
let booksIndexPromise: Promise<BookListItem[]> | null = null;
const bookContentCache = new Map<string, string>();

export async function loadKnowledgeBundle(): Promise<StaticKnowledgeBundle> {
  if (!bundlePromise) {
    bundlePromise = fetch('/knowledge-index.json')
      .then(async (res) => {
        if (!res.ok) throw new Error('无法加载本地知识包');
        const bundle = (await res.json()) as StaticKnowledgeBundle;
        loadedBundle = bundle;
        return bundle;
      })
      .catch((error: unknown) => {
        bundlePromise = null;
        loadedBundle = null;
        searchIndexCache = null;
        throw error;
      });
  }
  return bundlePromise;
}

function extractBvid(demo?: { video_id?: string; url?: string } | null): string | null {
  if (!demo) return null;
  const match = `${demo.url ?? ''} ${demo.video_id ?? ''}`.match(/BV[0-9A-Za-z]+/);
  return match ? match[0] : null;
}

export function getCachedVideoOrientation(
  demo?: { video_id?: string; url?: string; orientation?: VideoOrientation } | null,
): VideoOrientation | undefined {
  if (!demo) return undefined;
  if (demo.orientation === 'portrait' || demo.orientation === 'landscape') {
    return demo.orientation;
  }
  if (!loadedBundle) return undefined;
  const bvid = extractBvid(demo);
  if (bvid && loadedBundle.video_orientations?.[bvid]) {
    return loadedBundle.video_orientations[bvid];
  }
  return undefined;
}

export async function lookupVideoOrientation(
  demo?: { video_id?: string; url?: string; orientation?: VideoOrientation } | null,
): Promise<VideoOrientation | undefined> {
  const cached = getCachedVideoOrientation(demo);
  if (cached) return cached;
  if (!demo) return undefined;
  const bvid = extractBvid(demo);
  if (!bvid) return undefined;
  try {
    const bundle = await loadKnowledgeBundle();
    return bundle.video_orientations?.[bvid];
  } catch {
    return undefined;
  }
}

async function loadSearchIndex(): Promise<KnowledgeSearchIndex> {
  const bundle = await loadKnowledgeBundle();
  if (searchIndexCache && searchIndexCache.bundle === bundle) {
    return searchIndexCache;
  }
  searchIndexCache = {
    bundle,
    cards: bundle.cards.map((card) => ({
      card,
      titleLower: card.title.toLowerCase(),
      conceptsLower: card.concepts.join(' ').toLowerCase(),
      payloadLower: JSON.stringify(card.payload ?? {}).toLowerCase(),
    })),
    claims: bundle.claims.map((claim) => ({
      claim,
      conceptLower: claim.concept.toLowerCase(),
      stanceLower: claim.stance.toLowerCase(),
      ctxLower: claim.applicable_context.toLowerCase(),
    })),
  };
  return searchIndexCache;
}

export async function listStaticBooks(): Promise<BookListItem[]> {
  if (!booksIndexPromise) {
    booksIndexPromise = fetch('/books/index.json')
      .then(async (res) => {
        if (!res.ok) throw new Error('无法加载专题手册目录');
        const data = (await res.json()) as { books: BookListItem[] };
        return data.books ?? [];
      })
      .catch((error: unknown) => {
        booksIndexPromise = null;
        throw error;
      });
  }
  return booksIndexPromise;
}

export async function getStaticBook(
  bookId: string,
): Promise<{ id: string; title: string; content: string }> {
  const books = await listStaticBooks();
  const found = books.find((b) => b.id === bookId);
  if (!found) throw new Error('未找到该专题手册');
  let content = bookContentCache.get(bookId);
  if (content == null) {
    const res = await fetch(found.file);
    if (!res.ok) throw new Error('加载手册内容失败');
    content = await res.text();
    bookContentCache.set(bookId, content);
  }
  return { id: found.id, title: found.title, content };
}

export function isBilibiliDemo(demo?: { platform?: string; url?: string } | null): boolean {
  if (!demo || !demo.url) return false;
  return (
    (demo.platform ?? '').toLowerCase() === 'bilibili' ||
    demo.url.toLowerCase().includes('bilibili.com')
  );
}

export function resolveCardVideoDemo(
  bundle: StaticKnowledgeBundle,
  card?: KnowledgeCardRecord | null,
): VideoDemoLink | undefined {
  if (!card || !Array.isArray(card.citations) || card.citations.length === 0) return undefined;
  for (const cit of card.citations) {
    const v = bundle.videos[String(cit.video_id)];
    if (!v || !v.url || !isBilibiliDemo(v)) continue;
    return buildVideoDemoLink({
      video_id: v.video_id,
      video_title: v.title,
      platform: 'bilibili',
      creator_name: v.creator_name,
      url: v.url,
      publish_date: v.publish_date || '',
      start_ts: cit.start_ts || '00:00',
      end_ts: cit.end_ts || cit.start_ts || '00:00',
      orientation: v.orientation ?? bundle.video_orientations?.[v.video_id],
    });
  }
  return undefined;
}

export async function lookupCardVideoDemo(cardId: string): Promise<VideoDemoLink | undefined> {
  const bundle = await loadKnowledgeBundle();
  return resolveCardVideoDemo(bundle, bundle.cards.find((card) => card.card_id === cardId));
}

function tokenizeQuery(q: string): string[] {
  const cleaned = q
    .toLowerCase()
    .replace(/[，。！？、：；（）()【】\[\]\/\\\-_,.!?]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (const tok of rawTokens) {
    out.add(tok);
    // Also add 2-char CJK bigrams for Chinese fuzzy matching
    if (/[\u4e00-\u9fa5]/.test(tok) && tok.length > 2) {
      for (let i = 0; i < tok.length - 1; i++) {
        out.add(tok.slice(i, i + 2));
      }
    }
  }
  return Array.from(out);
}

export async function searchStaticKnowledge(
  query: string,
  options?: {
    domain?: string;
    cardTypes?: string[];
    sourceIds?: string[];
    cardTopK?: number;
    claimTopK?: number;
  },
) {
  const { bundle, cards, claims } = await loadSearchIndex();
  const tokens = tokenizeQuery(query);
  const fullQueryLower = query.trim().toLowerCase();

  const cardScores: Array<{ card: KnowledgeCardRecord; score: number }> = [];
  for (const { card, titleLower, conceptsLower, payloadLower } of cards) {
    if (options?.domain && card.domain !== options.domain) continue;
    if (options?.cardTypes && options.cardTypes.length > 0 && !options.cardTypes.includes(card.card_type)) {
      continue;
    }
    if (
      options?.sourceIds &&
      options.sourceIds.length > 0 &&
      !card.source_ids?.some((sid) => options.sourceIds!.includes(sid))
    ) {
      continue;
    }

    let score = 0;
    if (fullQueryLower && titleLower.includes(fullQueryLower)) score += 14;
    if (fullQueryLower && conceptsLower.includes(fullQueryLower)) score += 10;

    for (const tok of tokens) {
      const weight = tok.length >= 3 ? 3.5 : 1.5;
      if (titleLower.includes(tok)) score += 4 * weight;
      if (conceptsLower.includes(tok)) score += 3 * weight;
      if (payloadLower.includes(tok)) score += 1 * weight;
    }

    if (score > 0 || tokens.length === 0) {
      cardScores.push({ card, score });
    }
  }

  cardScores.sort((a, b) => b.score - a.score);
  const topCards = cardScores.slice(0, options?.cardTopK ?? 10).map((item) => ({
    card: item.card,
    score: Math.round(item.score * 10) / 10,
    video_demo: resolveCardVideoDemo(bundle, item.card),
  }));

  const claimScores: Array<{ claim: StaticClaimRecord; score: number }> = [];
  for (const { claim, conceptLower, stanceLower, ctxLower } of claims) {
    if (options?.domain && claim.domain !== options.domain) continue;
    let score = 0;
    if (fullQueryLower && conceptLower.includes(fullQueryLower)) score += 10;
    for (const tok of tokens) {
      const weight = tok.length >= 3 ? 3 : 1.2;
      if (conceptLower.includes(tok)) score += 3.5 * weight;
      if (stanceLower.includes(tok)) score += 2 * weight;
      if (ctxLower.includes(tok)) score += 1 * weight;
    }
    if (score > 0 || tokens.length === 0) {
      claimScores.push({ claim, score });
    }
  }

  claimScores.sort((a, b) => b.score - a.score);
  const topClaims = claimScores.slice(0, options?.claimTopK ?? 8).map((item) => ({
    claim: item.claim,
    score: Math.round(item.score * 10) / 10,
    citation: {
      tag: `[${item.claim.publish_date} ${item.claim.start_ts}]`,
      video_id: item.claim.video_id,
    },
  }));

  return { cards: topCards, claims: topClaims };
}

export async function troubleshootStaticExercise(exerciseName: string, symptom: string) {
  const [diagRes, altRes] = await Promise.all([
    searchStaticKnowledge(`${exerciseName} ${symptom} 痛 代偿 诊断 改善`, {
      cardTypes: ['diagnosis'],
      cardTopK: 3,
      claimTopK: 0,
    }),
    searchStaticKnowledge(`${exerciseName} 替代 退阶 保护关节`, {
      cardTypes: ['exercise'],
      cardTopK: 3,
      claimTopK: 0,
    }),
  ]);

  return {
    diagnoses: diagRes.cards.map((c) => ({
      card_id: c.card.card_id,
      title: c.card.title,
      domain: c.card.domain,
      summary: String(
        c.card.payload.symptom ||
          c.card.payload.root_cause ||
          c.card.payload.solution ||
          JSON.stringify(c.card.payload).slice(0, 160),
      ),
      video_demo: c.video_demo,
    })),
    alternatives: altRes.cards.map((c) => {
      const cuesRaw = c.card.payload.cues ?? c.card.payload.execution_cues ?? c.card.payload.key_cues;
      const cues = Array.isArray(cuesRaw)
        ? cuesRaw.map(String).slice(0, 4)
        : typeof cuesRaw === 'string'
          ? [cuesRaw]
          : [];
      return {
        card_id: c.card.card_id,
        title: c.card.title,
        cues,
        video_demo: c.video_demo,
      };
    }),
  };
}
