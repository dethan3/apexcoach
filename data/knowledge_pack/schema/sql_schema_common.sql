-- Engine-Agnostic SQL Schema (Compatible with SQLite 3 & PostgreSQL 16+ / pgvector)
-- Note: For PostgreSQL, replace BLOB embedding with vector(1024) and TEXT *_json with JSONB.

CREATE TABLE IF NOT EXISTS sources (
    source_id TEXT PRIMARY KEY,
    creator_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    profile_url TEXT,
    primary_domains_json TEXT NOT NULL,
    evidence_tier INTEGER NOT NULL,
    authority_weight REAL NOT NULL DEFAULT 1.0,
    last_ingested_at TEXT
);

CREATE TABLE IF NOT EXISTS videos (
    video_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(source_id),
    publish_date TEXT NOT NULL,
    publish_time TEXT,
    title TEXT NOT NULL,
    duration_sec REAL,
    duration_str TEXT,
    domain TEXT NOT NULL,
    category TEXT NOT NULL,
    summary TEXT,
    url TEXT,
    subtitle_relpath TEXT NOT NULL,
    article_relpath TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS concepts (
    concept_id TEXT PRIMARY KEY,
    canonical_name TEXT NOT NULL,
    domain TEXT NOT NULL,
    concept_type TEXT NOT NULL,
    aliases_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(source_id),
    video_id TEXT NOT NULL REFERENCES videos(video_id),
    publish_date TEXT NOT NULL,
    domain TEXT NOT NULL,
    category TEXT NOT NULL,
    section_title TEXT,
    start_ts TEXT NOT NULL,
    end_ts TEXT NOT NULL,
    concepts_json TEXT NOT NULL,
    text TEXT NOT NULL,
    embedding BLOB
);

CREATE TABLE IF NOT EXISTS knowledge_cards (
    card_id TEXT PRIMARY KEY,
    card_type TEXT NOT NULL,
    domain TEXT NOT NULL,
    title TEXT NOT NULL,
    concepts_json TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    citations_json TEXT NOT NULL,
    source_ids_json TEXT NOT NULL,
    latest_date TEXT,
    version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS claims (
    claim_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(source_id),
    video_id TEXT NOT NULL REFERENCES videos(video_id),
    publish_date TEXT NOT NULL,
    domain TEXT NOT NULL,
    concept TEXT NOT NULL,
    stance TEXT NOT NULL,
    applicable_context TEXT NOT NULL,
    evidence_tier INTEGER NOT NULL,
    start_ts TEXT NOT NULL,
    end_ts TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_videos_source_date ON videos(source_id, publish_date);
CREATE INDEX IF NOT EXISTS idx_chunks_domain_video ON chunks(domain, video_id);
CREATE INDEX IF NOT EXISTS idx_cards_type_domain ON knowledge_cards(card_type, domain);
CREATE INDEX IF NOT EXISTS idx_claims_concept_domain ON claims(concept, domain);
