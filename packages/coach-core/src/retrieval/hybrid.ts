import {
  formatCitationTag,
  getDomainSafetyPriority,
  type ChunkRecord,
  type ClaimRecord,
  type ConceptRecord,
  type KnowledgeCardRecord,
  type ResolvedCitation,
  type SourceRecord,
  type VideoRecord,
} from '@apexcoach/shared';
import type { KnowledgeRepository, SearchFilterOptions } from '@apexcoach/db';
import { cosineSimilarity, type EmbeddingProvider } from './embeddings.js';
import { DomainTokenizer } from './tokenizer.js';

export interface HybridSearchOptions extends SearchFilterOptions {
  chunkTopK?: number;
  cardTopK?: number;
  claimTopK?: number;
  useVector?: boolean;
}

export interface RetrievedChunkItem {
  chunk: ChunkRecord;
  score: number;
  signals: {
    ftsRank?: number;
    vectorRank?: number;
    vectorSim?: number;
    authorityWeight: number;
    evidenceTier: number;
  };
  citation: ResolvedCitation;
}

export interface RetrievedCardItem {
  card: KnowledgeCardRecord;
  score: number;
  safetyPriority: number;
  resolvedCitations: ResolvedCitation[];
}

export interface RetrievedClaimItem {
  claim: ClaimRecord;
  score: number;
  safetyPriority: number;
  citation: ResolvedCitation;
}

export interface ClaimConflictGroup {
  concept: string;
  claims: RetrievedClaimItem[];
  hasMultipleSources: boolean;
  hasTemporalEvolution: boolean;
}

export interface HybridSearchResult {
  query: string;
  queryTokens: string[];
  matchedConcepts: ConceptRecord[];
  usedVectorSearch: boolean;
  safetyAlerts: RetrievedCardItem[];
  cards: RetrievedCardItem[];
  claims: RetrievedClaimItem[];
  claimGroups: ClaimConflictGroup[];
  chunks: RetrievedChunkItem[];
}

const RRF_K = 60;

function evidenceTierMultiplier(tier: number): number {
  // 1=guideline/textbook (1.20), 2=clinical/RD (1.12), 3=elite coach (1.0), 4=personal (0.85)
  switch (tier) {
    case 1:
      return 1.2;
    case 2:
      return 1.12;
    case 3:
      return 1.0;
    default:
      return 0.85;
  }
}

function recencyMultiplier(publishDate: string): number {
  if (!publishDate) return 1.0;
  const year = Number(publishDate.slice(0, 4));
  if (year >= 2026) return 1.06;
  if (year === 2025) return 1.0;
  return 0.96;
}

export class HybridRetriever {
  private readonly tokenizer: DomainTokenizer;

  constructor(
    private readonly repo: KnowledgeRepository,
    private readonly embeddingProvider: EmbeddingProvider | null = null,
    tokenizer?: DomainTokenizer,
  ) {
    this.tokenizer = tokenizer ?? new DomainTokenizer(repo.getAllConceptTerms());
  }

  async search(query: string, options: HybridSearchOptions = {}): Promise<HybridSearchResult> {
    const chunkTopK = options.chunkTopK ?? 8;
    const cardTopK = options.cardTopK ?? 6;
    const claimTopK = options.claimTopK ?? 8;
    const useVector = options.useVector ?? true;

    const queryTokens = this.tokenizer.extractQueryTokens(query);
    const ftsQuery = this.tokenizer.buildFtsMatchQuery(query);
    const sourceMap = this.repo.getSourceMap();

    // 1. Matched canonical concepts
    const matchedConcepts = this.repo.findConceptsByNames(queryTokens);
    const matchedConceptNames = matchedConcepts.map((c) => c.canonical_name);

    // 2. FTS5 search for chunks, cards, claims
    const ftsChunks = ftsQuery
      ? this.repo.searchChunksFts(ftsQuery, { ...options, limit: Math.max(chunkTopK * 3, 24) })
      : [];
    const ftsCards = ftsQuery
      ? this.repo.searchCardsFts(ftsQuery, { ...options, limit: Math.max(cardTopK * 3, 20) })
      : [];
    const ftsClaims = ftsQuery
      ? this.repo.searchClaimsFts(ftsQuery, { ...options, limit: Math.max(claimTopK * 3, 24) })
      : [];

    // 3. Structured concept lookup for cards & claims
    const conceptCards = matchedConceptNames.length
      ? this.repo.findCardsByConcepts(matchedConceptNames, { ...options, limit: cardTopK * 2 })
      : [];
    const conceptClaims = matchedConceptNames.length
      ? this.repo.findClaimsByConcepts(matchedConceptNames, { ...options, limit: claimTopK * 2 })
      : [];

    // 4. Optional semantic vector search over chunks
    let vectorChunks: Array<{ chunk: ChunkRecord; sim: number }> = [];
    let usedVectorSearch = false;
    if (useVector && this.embeddingProvider) {
      const embeddedChunks = this.repo.getAllChunksWithEmbeddings(options);
      if (embeddedChunks.length > 0) {
        const [queryVec] = await this.embeddingProvider.embed([query]);
        if (queryVec) {
          usedVectorSearch = true;
          vectorChunks = embeddedChunks
            .map((chunk) => ({
              chunk,
              sim: chunk.embedding ? cosineSimilarity(queryVec, chunk.embedding) : 0,
            }))
            .filter((x) => x.sim > 0.1)
            .sort((a, b) => b.sim - a.sim)
            .slice(0, Math.max(chunkTopK * 3, 24));
        }
      }
    }

    // 5. RRF Fusion for Chunks
    const chunkScoreMap = new Map<
      string,
      {
        chunk: ChunkRecord;
        rrf: number;
        ftsRank?: number;
        vectorRank?: number;
        vectorSim?: number;
      }
    >();

    ftsChunks.forEach((item, idx) => {
      const rank = idx + 1;
      const existing = chunkScoreMap.get(item.chunk.chunk_id);
      const contrib = 1 / (RRF_K + rank);
      if (existing) {
        existing.rrf += contrib;
        existing.ftsRank = rank;
      } else {
        chunkScoreMap.set(item.chunk.chunk_id, {
          chunk: item.chunk,
          rrf: contrib,
          ftsRank: rank,
        });
      }
    });

    vectorChunks.forEach((item, idx) => {
      const rank = idx + 1;
      const existing = chunkScoreMap.get(item.chunk.chunk_id);
      const contrib = 1.15 / (RRF_K + rank);
      if (existing) {
        existing.rrf += contrib;
        existing.vectorRank = rank;
        existing.vectorSim = item.sim;
      } else {
        chunkScoreMap.set(item.chunk.chunk_id, {
          chunk: item.chunk,
          rrf: contrib,
          vectorRank: rank,
          vectorSim: item.sim,
        });
      }
    });

    // Apply authority, evidence tier & recency weighting to chunks
    const rankedChunksRaw = Array.from(chunkScoreMap.values())
      .map((entry) => {
        const src = sourceMap.get(entry.chunk.source_id);
        const authorityWeight = src?.authority_weight ?? 1.0;
        const evidenceTier = src?.evidence_tier ?? 3;
        const finalScore =
          entry.rrf *
          authorityWeight *
          evidenceTierMultiplier(evidenceTier) *
          recencyMultiplier(entry.chunk.publish_date);
        return {
          ...entry,
          authorityWeight,
          evidenceTier,
          finalScore,
        };
      })
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, chunkTopK);

    // 6. RRF Fusion for Cards (FTS + Concept match)
    const cardScoreMap = new Map<string, { card: KnowledgeCardRecord; rrf: number }>();
    ftsCards.forEach((item, idx) => {
      cardScoreMap.set(item.card.card_id, {
        card: item.card,
        rrf: 1.2 / (RRF_K + idx + 1),
      });
    });
    conceptCards.forEach((card, idx) => {
      const existing = cardScoreMap.get(card.card_id);
      const contrib = 0.85 / (RRF_K + idx + 1);
      if (existing) {
        existing.rrf += contrib;
      } else {
        cardScoreMap.set(card.card_id, { card, rrf: contrib });
      }
    });

    const rankedCardsRaw = Array.from(cardScoreMap.values())
      .map((entry) => {
        const safetyPriority = getDomainSafetyPriority(entry.card.domain);
        const finalScore = entry.rrf * recencyMultiplier(entry.card.latest_date);
        return {
          card: entry.card,
          score: finalScore,
          safetyPriority,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, cardTopK);

    // 7. RRF Fusion for Claims (FTS + Concept match)
    const claimScoreMap = new Map<string, { claim: ClaimRecord; rrf: number }>();
    ftsClaims.forEach((item, idx) => {
      claimScoreMap.set(item.claim.claim_id, {
        claim: item.claim,
        rrf: 1.1 / (RRF_K + idx + 1),
      });
    });
    conceptClaims.forEach((claim, idx) => {
      const existing = claimScoreMap.get(claim.claim_id);
      const contrib = 0.9 / (RRF_K + idx + 1);
      if (existing) {
        existing.rrf += contrib;
      } else {
        claimScoreMap.set(claim.claim_id, { claim, rrf: contrib });
      }
    });

    const rankedClaimsRaw = Array.from(claimScoreMap.values())
      .map((entry) => {
        const src = sourceMap.get(entry.claim.source_id);
        const authorityWeight = src?.authority_weight ?? 1.0;
        const safetyPriority = getDomainSafetyPriority(entry.claim.domain);
        const finalScore =
          entry.rrf *
          authorityWeight *
          evidenceTierMultiplier(entry.claim.evidence_tier) *
          recencyMultiplier(entry.claim.publish_date);
        return {
          claim: entry.claim,
          score: finalScore,
          safetyPriority,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, claimTopK);

    // 8. Batch-resolve Video metadata for all citations
    const allVideoIds: string[] = [];
    for (const c of rankedChunksRaw) allVideoIds.push(c.chunk.video_id);
    for (const cl of rankedClaimsRaw) allVideoIds.push(cl.claim.video_id);
    for (const card of rankedCardsRaw) {
      for (const cit of card.card.citations) allVideoIds.push(cit.video_id);
    }
    const videoMap = this.repo.getVideosByIds(allVideoIds);

    const resolveCit = (
      videoId: string,
      publishDate: string | undefined,
      startTs: string,
      endTs: string,
      note?: string,
    ): ResolvedCitation => {
      const video: VideoRecord | undefined = videoMap.get(videoId);
      const src: SourceRecord | undefined = video ? sourceMap.get(video.source_id) : undefined;
      const date = publishDate || video?.publish_date || '0000-00-00';
      return {
        tag: formatCitationTag(date, startTs),
        video_id: videoId,
        source_id: video?.source_id,
        creator_name: src?.creator_name,
        video_title: video?.title,
        video_url: video?.url,
        publish_date: date,
        start_ts: startTs,
        end_ts: endTs,
        note,
      };
    };

    const chunks: RetrievedChunkItem[] = rankedChunksRaw.map((item) => ({
      chunk: item.chunk,
      score: item.finalScore,
      signals: {
        ftsRank: item.ftsRank,
        vectorRank: item.vectorRank,
        vectorSim: item.vectorSim,
        authorityWeight: item.authorityWeight,
        evidenceTier: item.evidenceTier,
      },
      citation: resolveCit(
        item.chunk.video_id,
        item.chunk.publish_date,
        item.chunk.start_ts,
        item.chunk.end_ts,
        item.chunk.section_title,
      ),
    }));

    const cards: RetrievedCardItem[] = rankedCardsRaw.map((item) => ({
      card: item.card,
      score: item.score,
      safetyPriority: item.safetyPriority,
      resolvedCitations: item.card.citations.map((cit) =>
        resolveCit(cit.video_id, cit.publish_date, cit.start_ts, cit.end_ts, cit.note),
      ),
    }));

    const claims: RetrievedClaimItem[] = rankedClaimsRaw.map((item) => ({
      claim: item.claim,
      score: item.score,
      safetyPriority: item.safetyPriority,
      citation: resolveCit(
        item.claim.video_id,
        item.claim.publish_date,
        item.claim.start_ts,
        item.claim.end_ts,
      ),
    }));

    // 9. Safety priority & conflict arbitration grouping
    const safetyAlerts = cards
      .filter((c) => c.card.domain === 'rehab' || c.card.card_type === 'diagnosis')
      .sort((a, b) => b.safetyPriority - a.safetyPriority || b.score - a.score);

    const groupMap = new Map<string, RetrievedClaimItem[]>();
    for (const item of claims) {
      const key = item.claim.concept;
      const list = groupMap.get(key) ?? [];
      list.push(item);
      groupMap.set(key, list);
    }

    const claimGroups: ClaimConflictGroup[] = Array.from(groupMap.entries()).map(
      ([concept, groupClaims]) => {
        // Sort within group: higher safetyPriority -> lower evidence_tier -> newer publish_date
        const sorted = [...groupClaims].sort((a, b) => {
          if (b.safetyPriority !== a.safetyPriority) return b.safetyPriority - a.safetyPriority;
          if (a.claim.evidence_tier !== b.claim.evidence_tier) {
            return a.claim.evidence_tier - b.claim.evidence_tier;
          }
          return b.claim.publish_date.localeCompare(a.claim.publish_date);
        });
        const uniqueSources = new Set(sorted.map((x) => x.claim.source_id));
        const uniqueYears = new Set(sorted.map((x) => x.claim.publish_date.slice(0, 4)));
        return {
          concept,
          claims: sorted,
          hasMultipleSources: uniqueSources.size > 1,
          hasTemporalEvolution: uniqueYears.size > 1,
        };
      },
    );

    return {
      query,
      queryTokens,
      matchedConcepts,
      usedVectorSearch,
      safetyAlerts,
      cards,
      claims,
      claimGroups,
      chunks,
    };
  }
}
