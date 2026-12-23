import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type {
  ChunkRecord,
  Citation,
  ClaimRecord,
  ConceptRecord,
  DailyLogRecord,
  KnowledgeCardRecord,
  SourceRecord,
  UserProfileRecord,
  VideoRecord,
} from '@apexcoach/shared';
import type {
  DatabaseStats,
  KnowledgeRepository,
  ScoredCard,
  ScoredChunk,
  ScoredClaim,
  SearchFilterOptions,
  UserRepository,
} from '../interfaces.js';
import { SQLITE_MIGRATIONS } from './schema.js';
import { SqliteAuthRepository } from './auth-repository.js';
import { SqliteTrainingRepository } from './training-repository.js';

function float32ToBuffer(vec: Float32Array | null): Buffer | null {
  if (!vec) return null;
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

function bufferToFloat32(buf: Buffer | Uint8Array | null | undefined): Float32Array | null {
  if (!buf || buf.byteLength === 0) return null;
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return new Float32Array(copy.buffer);
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class SqliteKnowledgeRepository implements KnowledgeRepository {
  public readonly db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  migrate(): void {
    this.db.exec(SQLITE_MIGRATIONS);
  }

  close(): void {
    this.db.close();
  }

  upsertSource(source: SourceRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO sources (
        source_id, creator_name, platform, profile_url,
        primary_domains_json, evidence_tier, authority_weight, last_ingested_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source_id) DO UPDATE SET
        creator_name = excluded.creator_name,
        platform = excluded.platform,
        profile_url = excluded.profile_url,
        primary_domains_json = excluded.primary_domains_json,
        evidence_tier = excluded.evidence_tier,
        authority_weight = excluded.authority_weight,
        last_ingested_at = excluded.last_ingested_at
    `);
    stmt.run(
      source.source_id,
      source.creator_name,
      source.platform,
      source.profile_url,
      JSON.stringify(source.primary_domains),
      source.evidence_tier,
      source.authority_weight,
      source.last_ingested_at,
    );
  }

  upsertVideos(videos: VideoRecord[]): number {
    const stmt = this.db.prepare(`
      INSERT INTO videos (
        video_id, source_id, publish_date, publish_time, title,
        duration_sec, duration_str, domain, subdomain, category,
        summary, url, subtitle_relpath, article_relpath
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(video_id) DO UPDATE SET
        source_id = excluded.source_id,
        publish_date = excluded.publish_date,
        publish_time = excluded.publish_time,
        title = excluded.title,
        duration_sec = excluded.duration_sec,
        duration_str = excluded.duration_str,
        domain = excluded.domain,
        subdomain = excluded.subdomain,
        category = excluded.category,
        summary = excluded.summary,
        url = excluded.url,
        subtitle_relpath = excluded.subtitle_relpath,
        article_relpath = excluded.article_relpath
    `);

    const tx = this.db.transaction((rows: VideoRecord[]) => {
      for (const v of rows) {
        stmt.run(
          v.video_id,
          v.source_id,
          v.publish_date,
          v.publish_time,
          v.title,
          v.duration_sec,
          v.duration_str,
          v.domain,
          v.subdomain,
          v.category,
          v.summary,
          v.url,
          v.subtitle_relpath,
          v.article_relpath,
        );
      }
      return rows.length;
    });
    return tx(videos);
  }

  upsertConcepts(concepts: ConceptRecord[]): number {
    const stmt = this.db.prepare(`
      INSERT INTO concepts (
        concept_id, canonical_name, domain, concept_type,
        aliases_json, mention_count, video_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(concept_id) DO UPDATE SET
        canonical_name = excluded.canonical_name,
        domain = excluded.domain,
        concept_type = excluded.concept_type,
        aliases_json = excluded.aliases_json,
        mention_count = excluded.mention_count,
        video_count = excluded.video_count
    `);

    const tx = this.db.transaction((rows: ConceptRecord[]) => {
      for (const c of rows) {
        stmt.run(
          c.concept_id,
          c.canonical_name,
          c.domain,
          c.concept_type,
          JSON.stringify(c.aliases),
          c.mention_count,
          c.video_count,
        );
      }
      return rows.length;
    });
    return tx(concepts);
  }

  upsertChunks(
    items: Array<{ record: ChunkRecord; ftsTitle: string; ftsBody: string; ftsConcepts: string }>,
  ): number {
    const upsertMain = this.db.prepare(`
      INSERT INTO chunks (
        chunk_id, source_id, video_id, publish_date, domain,
        category, section_title, start_ts, end_ts, concepts_json, text, embedding
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(chunk_id) DO UPDATE SET
        source_id = excluded.source_id,
        video_id = excluded.video_id,
        publish_date = excluded.publish_date,
        domain = excluded.domain,
        category = excluded.category,
        section_title = excluded.section_title,
        start_ts = excluded.start_ts,
        end_ts = excluded.end_ts,
        concepts_json = excluded.concepts_json,
        text = excluded.text,
        embedding = CASE
          WHEN excluded.embedding IS NOT NULL THEN excluded.embedding
          WHEN chunks.text = excluded.text THEN chunks.embedding
          ELSE NULL
        END
    `);

    const deleteFts = this.db.prepare(`DELETE FROM chunks_fts WHERE chunk_id = ?`);
    const insertFts = this.db.prepare(`
      INSERT INTO chunks_fts (chunk_id, section_title, concepts, text)
      VALUES (?, ?, ?, ?)
    `);

    const tx = this.db.transaction((rows: typeof items) => {
      for (const { record, ftsTitle, ftsBody, ftsConcepts } of rows) {
        upsertMain.run(
          record.chunk_id,
          record.source_id,
          record.video_id,
          record.publish_date,
          record.domain,
          record.category,
          record.section_title,
          record.start_ts,
          record.end_ts,
          JSON.stringify(record.concepts),
          record.text,
          float32ToBuffer(record.embedding),
        );
        deleteFts.run(record.chunk_id);
        insertFts.run(record.chunk_id, ftsTitle, ftsConcepts, ftsBody);
      }
      return rows.length;
    });
    return tx(items);
  }

  upsertCards(
    items: Array<{
      record: KnowledgeCardRecord;
      ftsTitle: string;
      ftsBody: string;
      ftsConcepts: string;
    }>,
  ): number {
    const upsertMain = this.db.prepare(`
      INSERT INTO knowledge_cards (
        card_id, card_type, domain, title, concepts_json,
        payload_json, citations_json, source_ids_json, latest_date, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(card_id) DO UPDATE SET
        card_type = excluded.card_type,
        domain = excluded.domain,
        title = excluded.title,
        concepts_json = excluded.concepts_json,
        payload_json = excluded.payload_json,
        citations_json = excluded.citations_json,
        source_ids_json = excluded.source_ids_json,
        latest_date = excluded.latest_date,
        version = excluded.version
    `);

    const deleteFts = this.db.prepare(`DELETE FROM cards_fts WHERE card_id = ?`);
    const insertFts = this.db.prepare(`
      INSERT INTO cards_fts (card_id, title, concepts, body)
      VALUES (?, ?, ?, ?)
    `);

    const tx = this.db.transaction((rows: typeof items) => {
      for (const { record, ftsTitle, ftsBody, ftsConcepts } of rows) {
        upsertMain.run(
          record.card_id,
          record.card_type,
          record.domain,
          record.title,
          JSON.stringify(record.concepts),
          JSON.stringify(record.payload),
          JSON.stringify(record.citations),
          JSON.stringify(record.source_ids),
          record.latest_date,
          record.version,
        );
        deleteFts.run(record.card_id);
        insertFts.run(record.card_id, ftsTitle, ftsConcepts, ftsBody);
      }
      return rows.length;
    });
    return tx(items);
  }

  upsertClaims(
    items: Array<{
      record: ClaimRecord;
      ftsConcept: string;
      ftsStance: string;
      ftsContext: string;
    }>,
  ): number {
    const upsertMain = this.db.prepare(`
      INSERT INTO claims (
        claim_id, source_id, video_id, publish_date, domain,
        concept, stance, applicable_context, evidence_tier, start_ts, end_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(claim_id) DO UPDATE SET
        source_id = excluded.source_id,
        video_id = excluded.video_id,
        publish_date = excluded.publish_date,
        domain = excluded.domain,
        concept = excluded.concept,
        stance = excluded.stance,
        applicable_context = excluded.applicable_context,
        evidence_tier = excluded.evidence_tier,
        start_ts = excluded.start_ts,
        end_ts = excluded.end_ts
    `);

    const deleteFts = this.db.prepare(`DELETE FROM claims_fts WHERE claim_id = ?`);
    const insertFts = this.db.prepare(`
      INSERT INTO claims_fts (claim_id, concept, stance, applicable_context)
      VALUES (?, ?, ?, ?)
    `);

    const tx = this.db.transaction((rows: typeof items) => {
      for (const { record, ftsConcept, ftsStance, ftsContext } of rows) {
        upsertMain.run(
          record.claim_id,
          record.source_id,
          record.video_id,
          record.publish_date,
          record.domain,
          record.concept,
          record.stance,
          record.applicable_context,
          record.evidence_tier,
          record.start_ts,
          record.end_ts,
        );
        deleteFts.run(record.claim_id);
        insertFts.run(record.claim_id, ftsConcept, ftsStance, ftsContext);
      }
      return rows.length;
    });
    return tx(items);
  }

  getChunksWithoutEmbedding(limit = 500, sourceId?: string): ChunkRecord[] {
    const sql = sourceId
      ? `SELECT * FROM chunks WHERE embedding IS NULL AND source_id = ? LIMIT ?`
      : `SELECT * FROM chunks WHERE embedding IS NULL LIMIT ?`;
    const rows = sourceId
      ? (this.db.prepare(sql).all(sourceId, limit) as Record<string, unknown>[])
      : (this.db.prepare(sql).all(limit) as Record<string, unknown>[]);
    return rows.map((r) => this.mapChunkRow(r));
  }

  updateChunkEmbeddings(items: Array<{ chunk_id: string; embedding: Float32Array }>): number {
    const stmt = this.db.prepare(`UPDATE chunks SET embedding = ? WHERE chunk_id = ?`);
    const tx = this.db.transaction((rows: typeof items) => {
      let updated = 0;
      for (const item of rows) {
        const res = stmt.run(float32ToBuffer(item.embedding), item.chunk_id);
        updated += res.changes;
      }
      return updated;
    });
    return tx(items);
  }

  getAllChunksWithEmbeddings(options?: SearchFilterOptions): ChunkRecord[] {
    const where: string[] = ['embedding IS NOT NULL'];
    const params: unknown[] = [];

    if (options?.domains?.length) {
      where.push(`domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.sourceIds?.length) {
      where.push(`source_id IN (${options.sourceIds.map(() => '?').join(', ')})`);
      params.push(...options.sourceIds);
    }

    const sql = `SELECT * FROM chunks WHERE ${where.join(' AND ')}`;
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapChunkRow(r));
  }

  searchChunksFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredChunk[] {
    if (!ftsMatchQuery.trim()) return [];
    const limit = options?.limit ?? 20;
    const where: string[] = ['chunks_fts MATCH ?'];
    const params: unknown[] = [ftsMatchQuery];

    if (options?.domains?.length) {
      where.push(`c.domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.sourceIds?.length) {
      where.push(`c.source_id IN (${options.sourceIds.map(() => '?').join(', ')})`);
      params.push(...options.sourceIds);
    }

    const sql = `
      SELECT c.*, bm25(chunks_fts, 3.0, 2.5, 1.0) AS rank_score
      FROM chunks_fts
      JOIN chunks c ON c.chunk_id = chunks_fts.chunk_id
      WHERE ${where.join(' AND ')}
      ORDER BY rank_score ASC
      LIMIT ?
    `;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<
      Record<string, unknown> & { rank_score: number }
    >;
    return rows.map((r) => ({
      chunk: this.mapChunkRow(r),
      // BM25 returns negative values (more negative = better match)
      score: Math.abs(Number(r.rank_score) || 0),
    }));
  }

  searchCardsFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredCard[] {
    if (!ftsMatchQuery.trim()) return [];
    const limit = options?.limit ?? 15;
    const where: string[] = ['cards_fts MATCH ?'];
    const params: unknown[] = [ftsMatchQuery];

    if (options?.domains?.length) {
      where.push(`k.domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.cardTypes?.length) {
      where.push(`k.card_type IN (${options.cardTypes.map(() => '?').join(', ')})`);
      params.push(...options.cardTypes);
    }
    if (options?.sourceIds?.length) {
      where.push(
        `EXISTS (SELECT 1 FROM json_each(k.source_ids_json) WHERE value IN (${options.sourceIds.map(() => '?').join(', ')}))`,
      );
      params.push(...options.sourceIds);
    }

    const sql = `
      SELECT k.*, bm25(cards_fts, 4.0, 3.0, 1.0) AS rank_score
      FROM cards_fts
      JOIN knowledge_cards k ON k.card_id = cards_fts.card_id
      WHERE ${where.join(' AND ')}
      ORDER BY rank_score ASC
      LIMIT ?
    `;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<
      Record<string, unknown> & { rank_score: number }
    >;
    return rows.map((r) => ({
      card: this.mapCardRow(r),
      score: Math.abs(Number(r.rank_score) || 0),
    }));
  }

  searchClaimsFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredClaim[] {
    if (!ftsMatchQuery.trim()) return [];
    const limit = options?.limit ?? 15;
    const where: string[] = ['claims_fts MATCH ?'];
    const params: unknown[] = [ftsMatchQuery];

    if (options?.domains?.length) {
      where.push(`cl.domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.sourceIds?.length) {
      where.push(`cl.source_id IN (${options.sourceIds.map(() => '?').join(', ')})`);
      params.push(...options.sourceIds);
    }

    const sql = `
      SELECT cl.*, bm25(claims_fts, 3.0, 2.0, 1.5) AS rank_score
      FROM claims_fts
      JOIN claims cl ON cl.claim_id = claims_fts.claim_id
      WHERE ${where.join(' AND ')}
      ORDER BY rank_score ASC
      LIMIT ?
    `;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as Array<
      Record<string, unknown> & { rank_score: number }
    >;
    return rows.map((r) => ({
      claim: this.mapClaimRow(r),
      score: Math.abs(Number(r.rank_score) || 0),
    }));
  }

  getAllConceptTerms(): string[] {
    const rows = this.db
      .prepare(`SELECT canonical_name, aliases_json FROM concepts ORDER BY mention_count DESC`)
      .all() as Array<{ canonical_name: string; aliases_json: string }>;
    const terms = new Set<string>();
    for (const r of rows) {
      if (r.canonical_name) terms.add(r.canonical_name);
      for (const alias of parseJson<string[]>(r.aliases_json, [])) {
        if (alias) terms.add(alias);
      }
    }
    return Array.from(terms);
  }

  findConceptsByNames(terms: string[]): ConceptRecord[] {
    const clean = Array.from(new Set(terms.map((t) => t.trim()).filter(Boolean)));
    if (clean.length === 0) return [];
    const placeholders = clean.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT * FROM concepts WHERE canonical_name IN (${placeholders}) ORDER BY mention_count DESC`,
      )
      .all(...clean) as Record<string, unknown>[];
    return rows.map((r) => ({
      concept_id: String(r.concept_id),
      canonical_name: String(r.canonical_name),
      domain: String(r.domain),
      concept_type: String(r.concept_type ?? 'term'),
      aliases: parseJson<string[]>(String(r.aliases_json ?? '[]'), []),
      mention_count: Number(r.mention_count ?? 0),
      video_count: Number(r.video_count ?? 0),
    }));
  }

  findCardsByConcepts(concepts: string[], options?: SearchFilterOptions): KnowledgeCardRecord[] {
    const clean = Array.from(new Set(concepts.map((c) => c.trim()).filter(Boolean)));
    if (clean.length === 0) return [];
    const limit = options?.limit ?? 10;

    const likeClauses = clean.map(() => `concepts_json LIKE ?`);
    const where: string[] = [`(${likeClauses.join(' OR ')})`];
    const params: unknown[] = clean.map((c) => `%"${c}"%`);

    if (options?.domains?.length) {
      where.push(`domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.cardTypes?.length) {
      where.push(`card_type IN (${options.cardTypes.map(() => '?').join(', ')})`);
      params.push(...options.cardTypes);
    }

    params.push(limit);
    const sql = `
      SELECT * FROM knowledge_cards
      WHERE ${where.join(' AND ')}
      ORDER BY latest_date DESC
      LIMIT ?
    `;
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapCardRow(r));
  }

  findClaimsByConcepts(concepts: string[], options?: SearchFilterOptions): ClaimRecord[] {
    const clean = Array.from(new Set(concepts.map((c) => c.trim()).filter(Boolean)));
    if (clean.length === 0) return [];
    const limit = options?.limit ?? 15;

    const likeClauses = clean.map(() => `concept LIKE ?`);
    const where: string[] = [`(${likeClauses.join(' OR ')})`];
    const params: unknown[] = clean.map((c) => `%${c}%`);

    if (options?.domains?.length) {
      where.push(`domain IN (${options.domains.map(() => '?').join(', ')})`);
      params.push(...options.domains);
    }
    if (options?.sourceIds?.length) {
      where.push(`source_id IN (${options.sourceIds.map(() => '?').join(', ')})`);
      params.push(...options.sourceIds);
    }

    params.push(limit);
    const sql = `
      SELECT * FROM claims
      WHERE ${where.join(' AND ')}
      ORDER BY evidence_tier ASC, publish_date DESC
      LIMIT ?
    `;
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapClaimRow(r));
  }

  getVideoById(videoId: string): VideoRecord | null {
    const row = this.db.prepare(`SELECT * FROM videos WHERE video_id = ?`).get(videoId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapVideoRow(row) : null;
  }

  getVideosByIds(videoIds: string[]): Map<string, VideoRecord> {
    const unique = Array.from(new Set(videoIds.filter(Boolean)));
    const result = new Map<string, VideoRecord>();
    if (unique.length === 0) return result;
    const placeholders = unique.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT * FROM videos WHERE video_id IN (${placeholders})`)
      .all(...unique) as Record<string, unknown>[];
    for (const r of rows) {
      const video = this.mapVideoRow(r);
      result.set(video.video_id, video);
    }
    return result;
  }

  getSourceMap(): Map<string, SourceRecord> {
    const rows = this.db.prepare(`SELECT * FROM sources`).all() as Record<string, unknown>[];
    const map = new Map<string, SourceRecord>();
    for (const r of rows) {
      const rec: SourceRecord = {
        source_id: String(r.source_id),
        creator_name: String(r.creator_name),
        platform: String(r.platform),
        profile_url: String(r.profile_url ?? ''),
        primary_domains: parseJson<string[]>(String(r.primary_domains_json ?? '[]'), []),
        evidence_tier: Number(r.evidence_tier),
        authority_weight: Number(r.authority_weight ?? 1.0),
        last_ingested_at: r.last_ingested_at ? String(r.last_ingested_at) : null,
      };
      map.set(rec.source_id, rec);
    }
    return map;
  }

  getStats(): DatabaseStats {
    const count = (table: string) =>
      Number((this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number }).cnt);

    const embedded = Number(
      (
        this.db
          .prepare(`SELECT COUNT(*) AS cnt FROM chunks WHERE embedding IS NOT NULL`)
          .get() as { cnt: number }
      ).cnt,
    );

    const domainRows = this.db
      .prepare(`SELECT domain, COUNT(*) AS cnt FROM knowledge_cards GROUP BY domain`)
      .all() as Array<{ domain: string; cnt: number }>;
    const cards_by_domain: Record<string, number> = {};
    for (const r of domainRows) cards_by_domain[r.domain] = Number(r.cnt);

    const typeRows = this.db
      .prepare(`SELECT card_type, COUNT(*) AS cnt FROM knowledge_cards GROUP BY card_type`)
      .all() as Array<{ card_type: string; cnt: number }>;
    const cards_by_type: Record<string, number> = {};
    for (const r of typeRows) cards_by_type[r.card_type] = Number(r.cnt);

    return {
      sources: count('sources'),
      videos: count('videos'),
      concepts: count('concepts'),
      chunks: count('chunks'),
      chunks_with_embedding: embedded,
      cards: count('knowledge_cards'),
      claims: count('claims'),
      cards_by_domain,
      cards_by_type,
    };
  }

  private mapVideoRow(r: Record<string, unknown>): VideoRecord {
    return {
      video_id: String(r.video_id),
      source_id: String(r.source_id),
      publish_date: String(r.publish_date),
      publish_time: String(r.publish_time ?? ''),
      title: String(r.title),
      duration_sec: Number(r.duration_sec ?? 0),
      duration_str: String(r.duration_str ?? ''),
      domain: String(r.domain),
      subdomain: String(r.subdomain ?? ''),
      category: String(r.category),
      summary: String(r.summary ?? ''),
      url: String(r.url ?? ''),
      subtitle_relpath: String(r.subtitle_relpath),
      article_relpath: String(r.article_relpath),
    };
  }

  private mapChunkRow(r: Record<string, unknown>): ChunkRecord {
    return {
      chunk_id: String(r.chunk_id),
      source_id: String(r.source_id),
      video_id: String(r.video_id),
      publish_date: String(r.publish_date),
      domain: String(r.domain),
      category: String(r.category),
      section_title: String(r.section_title ?? ''),
      start_ts: String(r.start_ts),
      end_ts: String(r.end_ts),
      concepts: parseJson<string[]>(String(r.concepts_json ?? '[]'), []),
      text: String(r.text),
      embedding: bufferToFloat32(r.embedding as Buffer | null | undefined),
    };
  }

  private mapCardRow(r: Record<string, unknown>): KnowledgeCardRecord {
    return {
      card_id: String(r.card_id),
      card_type: String(r.card_type),
      domain: String(r.domain),
      title: String(r.title),
      concepts: parseJson<string[]>(String(r.concepts_json ?? '[]'), []),
      payload: parseJson<Record<string, unknown>>(String(r.payload_json ?? '{}'), {}),
      citations: parseJson<Citation[]>(String(r.citations_json ?? '[]'), []),
      source_ids: parseJson<string[]>(String(r.source_ids_json ?? '[]'), []),
      latest_date: String(r.latest_date ?? ''),
      version: Number(r.version ?? 1),
    };
  }

  private mapClaimRow(r: Record<string, unknown>): ClaimRecord {
    return {
      claim_id: String(r.claim_id),
      source_id: String(r.source_id),
      video_id: String(r.video_id),
      publish_date: String(r.publish_date),
      domain: String(r.domain),
      concept: String(r.concept),
      stance: String(r.stance),
      applicable_context: String(r.applicable_context),
      evidence_tier: Number(r.evidence_tier),
      start_ts: String(r.start_ts),
      end_ts: String(r.end_ts),
    };
  }
}

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: Database.Database) {}

  upsertUserProfile(profile: UserProfileRecord): void {
    this.db
      .prepare(`
        INSERT INTO user_profiles (
          user_id, display_name, sex, age, height_cm, weight_kg, body_fat_pct,
          goal, experience_level, equipment_json, injuries_json, preferences_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          display_name = excluded.display_name,
          sex = excluded.sex,
          age = excluded.age,
          height_cm = excluded.height_cm,
          weight_kg = excluded.weight_kg,
          body_fat_pct = excluded.body_fat_pct,
          goal = excluded.goal,
          experience_level = excluded.experience_level,
          equipment_json = excluded.equipment_json,
          injuries_json = excluded.injuries_json,
          preferences_json = excluded.preferences_json,
          updated_at = excluded.updated_at
      `)
      .run(
        profile.user_id,
        profile.display_name,
        profile.sex,
        profile.age,
        profile.height_cm,
        profile.weight_kg,
        profile.body_fat_pct,
        profile.goal,
        profile.experience_level,
        JSON.stringify(profile.equipment),
        JSON.stringify(profile.injuries),
        JSON.stringify(profile.preferences),
        profile.created_at,
        profile.updated_at,
      );
  }

  getUserProfile(userId: string): UserProfileRecord | null {
    const row = this.db.prepare(`SELECT * FROM user_profiles WHERE user_id = ?`).get(userId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapProfileRow(row) : null;
  }

  listUserProfiles(): UserProfileRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM user_profiles ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapProfileRow(r));
  }

  upsertDailyLog(log: DailyLogRecord): void {
    this.db
      .prepare(`
        INSERT INTO daily_logs (
          log_id, user_id, log_date, weight_kg, morning_hr, grip_strength_kg,
          hrv_ms, sleep_hours, sleep_quality, rpe, soreness_notes,
          training_summary, nutrition_summary, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, log_date) DO UPDATE SET
          weight_kg = excluded.weight_kg,
          morning_hr = excluded.morning_hr,
          grip_strength_kg = excluded.grip_strength_kg,
          hrv_ms = excluded.hrv_ms,
          sleep_hours = excluded.sleep_hours,
          sleep_quality = excluded.sleep_quality,
          rpe = excluded.rpe,
          soreness_notes = excluded.soreness_notes,
          training_summary = excluded.training_summary,
          nutrition_summary = excluded.nutrition_summary,
          notes = excluded.notes
      `)
      .run(
        log.log_id,
        log.user_id,
        log.log_date,
        log.weight_kg,
        log.morning_hr,
        log.grip_strength_kg,
        log.hrv_ms,
        log.sleep_hours,
        log.sleep_quality,
        log.rpe,
        log.soreness_notes,
        log.training_summary,
        log.nutrition_summary,
        log.notes,
        log.created_at,
      );
  }

  getRecentDailyLogs(userId: string, days = 10): DailyLogRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM daily_logs WHERE user_id = ? ORDER BY log_date DESC LIMIT ?`)
      .all(userId, days) as Record<string, unknown>[];
    return rows.map((r) => ({
      log_id: String(r.log_id),
      user_id: String(r.user_id),
      log_date: String(r.log_date),
      weight_kg: r.weight_kg != null ? Number(r.weight_kg) : null,
      morning_hr: r.morning_hr != null ? Number(r.morning_hr) : null,
      grip_strength_kg: r.grip_strength_kg != null ? Number(r.grip_strength_kg) : null,
      hrv_ms: r.hrv_ms != null ? Number(r.hrv_ms) : null,
      sleep_hours: r.sleep_hours != null ? Number(r.sleep_hours) : null,
      sleep_quality: r.sleep_quality != null ? Number(r.sleep_quality) : null,
      rpe: r.rpe != null ? Number(r.rpe) : null,
      soreness_notes: String(r.soreness_notes ?? ''),
      training_summary: String(r.training_summary ?? ''),
      nutrition_summary: String(r.nutrition_summary ?? ''),
      notes: String(r.notes ?? ''),
      created_at: String(r.created_at),
    }));
  }

  private mapProfileRow(r: Record<string, unknown>): UserProfileRecord {
    return {
      user_id: String(r.user_id),
      display_name: String(r.display_name),
      sex: r.sex === 'female' ? 'female' : 'male',
      age: r.age != null ? Number(r.age) : null,
      height_cm: r.height_cm != null ? Number(r.height_cm) : null,
      weight_kg: r.weight_kg != null ? Number(r.weight_kg) : null,
      body_fat_pct: r.body_fat_pct != null ? Number(r.body_fat_pct) : null,
      goal: String(r.goal) as UserProfileRecord['goal'],
      experience_level: String(r.experience_level) as UserProfileRecord['experience_level'],
      equipment: parseJson<string[]>(String(r.equipment_json ?? '[]'), []),
      injuries: parseJson<string[]>(String(r.injuries_json ?? '[]'), []),
      preferences: parseJson<Record<string, unknown>>(String(r.preferences_json ?? '{}'), {}),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }
}

export function createSqliteRepositories(dbPath: string): {
  knowledge: SqliteKnowledgeRepository;
  users: SqliteUserRepository;
  training: SqliteTrainingRepository;
  auth: SqliteAuthRepository;
} {
  const knowledge = new SqliteKnowledgeRepository(dbPath);
  knowledge.migrate();
  const users = new SqliteUserRepository(knowledge.db);
  const training = new SqliteTrainingRepository(knowledge.db);
  const auth = new SqliteAuthRepository(knowledge.db);
  return { knowledge, users, training, auth };
}
