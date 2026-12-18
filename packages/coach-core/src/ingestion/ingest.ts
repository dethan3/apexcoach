import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import {
  CardInputSchema,
  ChunkInputSchema,
  ClaimInputSchema,
  ConceptsFileSchema,
  ManifestVideoSchema,
  SourcesRegistrySchema,
  TaxonomyConfigSchema,
  type ChunkRecord,
  type ClaimRecord,
  type ConceptRecord,
  type KnowledgeCardRecord,
  type SourceRecord,
  type SourcesRegistry,
  type TaxonomyConfig,
  type VideoRecord,
} from '@apexcoach/shared';
import type { KnowledgeRepository } from '@apexcoach/db';
import { DomainTokenizer } from '../retrieval/tokenizer.js';

export interface IngestOptions {
  knowledgePackDir: string;
  sourceIds?: string[];
  logger?: (msg: string) => void;
}

export interface IngestionReport {
  knowledgePackDir: string;
  ingestedSources: string[];
  counts: {
    sources: number;
    videos: number;
    concepts: number;
    chunks: number;
    cards: number;
    claims: number;
  };
  durationMs: number;
}

function readYamlFile<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return YAML.parse(raw) as T;
}

function readJsonlFile(filePath: string): unknown[] {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf-8');
  const rows: unknown[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    rows.push(JSON.parse(trimmed));
  }
  return rows;
}

function flattenPayloadText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(flattenPayloadText).filter(Boolean).join(' ');
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .map(flattenPayloadText)
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

export function loadSourcesRegistry(knowledgePackDir: string): SourcesRegistry {
  const sourcesPath = path.join(knowledgePackDir, 'config', 'sources.yaml');
  return SourcesRegistrySchema.parse(readYamlFile(sourcesPath));
}

export function loadTaxonomyConfig(knowledgePackDir: string): TaxonomyConfig {
  const taxonomyPath = path.join(knowledgePackDir, 'config', 'taxonomy.yaml');
  return TaxonomyConfigSchema.parse(readYamlFile(taxonomyPath));
}

/**
 * Idempotent, multi-source incremental ingestion from read-only knowledge_pack into KnowledgeRepository.
 */
export function ingestKnowledgePack(
  repo: KnowledgeRepository,
  options: IngestOptions,
): IngestionReport {
  const startedAt = Date.now();
  const log = options.logger ?? (() => {});
  const packDir = path.resolve(options.knowledgePackDir);

  repo.migrate();

  const registry = loadSourcesRegistry(packDir);
  const taxonomy = loadTaxonomyConfig(packDir);
  log(
    `Loaded config: ${registry.sources.length} source(s), ${Object.keys(taxonomy.domains).length} domain(s).`,
  );

  // 1. Load canonical/concepts.json first so tokenizer can register all domain terms
  const conceptsPath = path.join(packDir, 'canonical', 'concepts.json');
  let conceptRecords: ConceptRecord[] = [];
  if (fs.existsSync(conceptsPath)) {
    const parsedConcepts = ConceptsFileSchema.parse(
      JSON.parse(fs.readFileSync(conceptsPath, 'utf-8')),
    );
    conceptRecords = parsedConcepts.concepts.map((c) => ({
      concept_id: c.concept_id,
      canonical_name: c.canonical_name,
      domain: c.domain,
      concept_type: c.concept_type ?? 'term',
      aliases: c.aliases ?? [],
      mention_count: c.mention_count ?? 0,
      video_count: c.video_count ?? 0,
    }));
    repo.upsertConcepts(conceptRecords);
    log(`Upserted ${conceptRecords.length} canonical concepts.`);
  }

  const domainTerms = new Set<string>();
  for (const c of conceptRecords) {
    domainTerms.add(c.canonical_name);
    for (const alias of c.aliases) domainTerms.add(alias);
  }
  const tokenizer = new DomainTokenizer(Array.from(domainTerms));

  // Filter target sources if requested
  const targetSources = options.sourceIds?.length
    ? registry.sources.filter((s) => options.sourceIds!.includes(s.source_id))
    : registry.sources;

  let totalVideos = 0;
  let totalChunks = 0;
  let totalClaims = 0;
  const mergedCardsMap = new Map<string, KnowledgeCardRecord>();
  const nowIso = new Date().toISOString();

  // 2. Ingest each source incrementally
  for (const src of targetSources) {
    const sourceRecord: SourceRecord = {
      source_id: src.source_id,
      creator_name: src.creator_name,
      platform: src.platform,
      profile_url: src.profile_url ?? '',
      primary_domains: src.primary_domains,
      evidence_tier: src.evidence_tier,
      authority_weight: src.authority_weight,
      last_ingested_at: nowIso,
    };
    repo.upsertSource(sourceRecord);

    // 2a. Videos (manifest.jsonl)
    const manifestPath = path.join(packDir, src.paths.manifest);
    const rawVideos = readJsonlFile(manifestPath);
    const videos: VideoRecord[] = rawVideos.map((row) => {
      const parsed = ManifestVideoSchema.parse(row);
      return {
        video_id: parsed.video_id,
        source_id: parsed.source_id,
        publish_date: parsed.publish_date,
        publish_time: parsed.publish_time ?? '',
        title: parsed.title,
        duration_sec: parsed.duration_sec ?? 0,
        duration_str: parsed.duration_str ?? '',
        domain: parsed.domain,
        subdomain: parsed.subdomain ?? '',
        category: parsed.category,
        summary: parsed.summary ?? '',
        url: parsed.url ?? '',
        subtitle_relpath: parsed.subtitle_relpath,
        article_relpath: parsed.article_relpath,
      };
    });
    totalVideos += repo.upsertVideos(videos);

    // 2b. Chunks (03_chunks.jsonl)
    const chunksPath = path.join(packDir, src.paths.chunks);
    const rawChunks = readJsonlFile(chunksPath);
    const chunkItems = rawChunks.map((row) => {
      const parsed = ChunkInputSchema.parse(row);
      const record: ChunkRecord = {
        chunk_id: parsed.chunk_id,
        source_id: parsed.source_id,
        video_id: parsed.video_id,
        publish_date: parsed.publish_date,
        domain: parsed.domain,
        category: parsed.category,
        section_title: parsed.section_title ?? '',
        start_ts: parsed.start_ts,
        end_ts: parsed.end_ts,
        concepts: parsed.concepts,
        text: parsed.text,
        embedding: null,
      };
      return {
        record,
        ftsTitle: tokenizer.tokenizeForIndex(record.section_title),
        ftsConcepts: tokenizer.tokenizeForIndex(record.concepts.join(' ')),
        ftsBody: tokenizer.tokenizeForIndex(record.text),
      };
    });
    totalChunks += repo.upsertChunks(chunkItems);

    // 2c. Cards & Claims (04_cards_and_claims.jsonl)
    const cardsClaimsPath = path.join(packDir, src.paths.cards_and_claims);
    const rawCardsClaims = readJsonlFile(cardsClaimsPath);
    const claimItems: Array<{
      record: ClaimRecord;
      ftsConcept: string;
      ftsStance: string;
      ftsContext: string;
    }> = [];

    for (const row of rawCardsClaims) {
      const obj = row as Record<string, unknown>;
      if (obj.record_kind === 'claim') {
        const parsed = ClaimInputSchema.parse(obj);
        const record: ClaimRecord = {
          claim_id: parsed.claim_id,
          source_id: parsed.source_id,
          video_id: parsed.video_id,
          publish_date: parsed.publish_date,
          domain: parsed.domain,
          concept: parsed.concept,
          stance: parsed.stance,
          applicable_context: parsed.applicable_context,
          evidence_tier: parsed.evidence_tier,
          start_ts: parsed.start_ts,
          end_ts: parsed.end_ts,
        };
        claimItems.push({
          record,
          ftsConcept: tokenizer.tokenizeForIndex(record.concept),
          ftsStance: tokenizer.tokenizeForIndex(record.stance),
          ftsContext: tokenizer.tokenizeForIndex(record.applicable_context),
        });
      } else if (obj.record_kind === 'card') {
        const parsed = CardInputSchema.parse(obj);
        const cardRecord: KnowledgeCardRecord = {
          card_id: parsed.card_id,
          card_type: parsed.card_type,
          domain: parsed.domain,
          title: parsed.title,
          concepts: parsed.concepts,
          payload: parsed.payload,
          citations: parsed.citations,
          source_ids: parsed.source_ids ?? (parsed.source_id ? [parsed.source_id] : [src.source_id]),
          latest_date: parsed.latest_date ?? parsed.publish_date ?? '',
          version: parsed.version ?? 1,
        };
        mergedCardsMap.set(cardRecord.card_id, cardRecord);
      }
    }

    totalClaims += repo.upsertClaims(claimItems);
    log(
      `Source [${src.source_id}]: ${videos.length} videos, ${chunkItems.length} chunks, ${claimItems.length} claims.`,
    );
  }

  // 3. Overlay canonical/entities/*.jsonl (authoritative merged cards across sources)
  const entitiesDir = path.join(packDir, 'canonical', 'entities');
  if (fs.existsSync(entitiesDir)) {
    const entityFiles = fs
      .readdirSync(entitiesDir)
      .filter((f) => f.endsWith('.jsonl'))
      .sort();
    for (const file of entityFiles) {
      const rows = readJsonlFile(path.join(entitiesDir, file));
      for (const row of rows) {
        const parsed = CardInputSchema.parse(row);
        const sourceIds =
          parsed.source_ids ?? (parsed.source_id ? [parsed.source_id] : []);
        // If filtering by sourceIds, only include canonical cards belonging to those sources
        if (
          options.sourceIds?.length &&
          sourceIds.length > 0 &&
          !sourceIds.some((id) => options.sourceIds!.includes(id))
        ) {
          continue;
        }
        const cardRecord: KnowledgeCardRecord = {
          card_id: parsed.card_id,
          card_type: parsed.card_type,
          domain: parsed.domain,
          title: parsed.title,
          concepts: parsed.concepts,
          payload: parsed.payload,
          citations: parsed.citations,
          source_ids: sourceIds,
          latest_date: parsed.latest_date ?? parsed.publish_date ?? '',
          version: parsed.version ?? 1,
        };
        mergedCardsMap.set(cardRecord.card_id, cardRecord);
      }
    }
  }

  const cardItems = Array.from(mergedCardsMap.values()).map((record) => ({
    record,
    ftsTitle: tokenizer.tokenizeForIndex(record.title),
    ftsConcepts: tokenizer.tokenizeForIndex(record.concepts.join(' ')),
    ftsBody: tokenizer.tokenizeForIndex(flattenPayloadText(record.payload)),
  }));
  const totalCards = repo.upsertCards(cardItems);
  log(`Upserted ${totalCards} knowledge cards (canonical + source merged).`);

  return {
    knowledgePackDir: packDir,
    ingestedSources: targetSources.map((s) => s.source_id),
    counts: {
      sources: targetSources.length,
      videos: totalVideos,
      concepts: conceptRecords.length,
      chunks: totalChunks,
      cards: totalCards,
      claims: totalClaims,
    },
    durationMs: Date.now() - startedAt,
  };
}
