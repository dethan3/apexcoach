/**
 * SQLite 3 schema strictly aligned with data/knowledge_pack/schema/sql_schema_common.sql,
 * plus FTS5 full-text virtual tables and user profile / 10-day check-in tables.
 */
export const SQLITE_MIGRATIONS = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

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
    subdomain TEXT NOT NULL DEFAULT '',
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
    concept_type TEXT NOT NULL DEFAULT 'term',
    aliases_json TEXT NOT NULL,
    mention_count INTEGER NOT NULL DEFAULT 0,
    video_count INTEGER NOT NULL DEFAULT 0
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
CREATE INDEX IF NOT EXISTS idx_concepts_canonical ON concepts(canonical_name);

-- FTS5 Virtual Tables (pre-tokenized Chinese + English tokens separated by spaces)
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    chunk_id UNINDEXED,
    section_title,
    concepts,
    text,
    tokenize = 'unicode61'
);

CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(
    card_id UNINDEXED,
    title,
    concepts,
    body,
    tokenize = 'unicode61'
);

CREATE VIRTUAL TABLE IF NOT EXISTS claims_fts USING fts5(
    claim_id UNINDEXED,
    concept,
    stance,
    applicable_context,
    tokenize = 'unicode61'
);

-- User Profile & 10-Day Check-In Tables (for Phase 2/3)
CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    sex TEXT NOT NULL CHECK(sex IN ('male', 'female')),
    age INTEGER,
    height_cm REAL,
    weight_kg REAL,
    body_fat_pct REAL,
    goal TEXT NOT NULL,
    experience_level TEXT NOT NULL,
    equipment_json TEXT NOT NULL DEFAULT '[]',
    injuries_json TEXT NOT NULL DEFAULT '[]',
    preferences_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_logs (
    log_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    weight_kg REAL,
    morning_hr INTEGER,
    grip_strength_kg REAL,
    hrv_ms REAL,
    sleep_hours REAL,
    sleep_quality INTEGER,
    rpe REAL,
    soreness_notes TEXT NOT NULL DEFAULT '',
    training_summary TEXT NOT NULL DEFAULT '',
    nutrition_summary TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(user_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_logs(user_id, log_date DESC);

-- Structured Training & Nutrition Plans
CREATE TABLE IF NOT EXISTS training_plans (
    plan_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
    goal TEXT NOT NULL,
    split_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nutrition_plans (
    plan_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
    goal TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Workout Execution & Set-Level Logging
CREATE TABLE IF NOT EXISTS workout_sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    plan_id TEXT REFERENCES training_plans(plan_id) ON DELETE SET NULL,
    day_index INTEGER,
    day_label TEXT NOT NULL,
    session_date TEXT NOT NULL,
    duration_min INTEGER,
    overall_rpe REAL,
    total_tonnage_kg REAL NOT NULL DEFAULT 0,
    pain_reported INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_sets (
    set_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES workout_sessions(session_id) ON DELETE CASCADE,
    exercise_key TEXT NOT NULL,
    exercise_name TEXT NOT NULL,
    set_number INTEGER NOT NULL,
    weight_kg REAL NOT NULL,
    reps INTEGER NOT NULL,
    rpe REAL,
    is_warmup INTEGER NOT NULL DEFAULT 0,
    pain_flag INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT ''
);

-- Body Circumferences & Measurements
CREATE TABLE IF NOT EXISTS body_metrics (
    metric_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    measured_date TEXT NOT NULL,
    weight_kg REAL,
    body_fat_pct REAL,
    waist_cm REAL,
    chest_cm REAL,
    arm_cm REAL,
    thigh_cm REAL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(user_id, measured_date)
);

-- 10-Day & 4-Week Progress Verification Reports
CREATE TABLE IF NOT EXISTS review_reports (
    report_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
    period_type TEXT NOT NULL CHECK(period_type IN ('10_day', '4_week')),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_training_plans_user_status ON training_plans(user_id, status);
CREATE INDEX IF NOT EXISTS idx_nutrition_plans_user_status ON nutrition_plans(user_id, status);
CREATE INDEX IF NOT EXISTS idx_workout_sessions_user_date ON workout_sessions(user_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_workout_sets_session ON workout_sets(session_id, exercise_key);
CREATE INDEX IF NOT EXISTS idx_body_metrics_user_date ON body_metrics(user_id, measured_date DESC);
CREATE INDEX IF NOT EXISTS idx_review_reports_user_date ON review_reports(user_id, created_at DESC);

-- Auth Accounts & Sessions (Multi-user isolation for friends/family)
CREATE TABLE IF NOT EXISTS auth_users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
    created_at TEXT NOT NULL,
    last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES auth_users(user_id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);
`;
