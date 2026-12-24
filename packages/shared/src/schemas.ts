import { z } from 'zod';

/**
 * Core domains defined in taxonomy.yaml, while still allowing future domains
 * added via taxonomy.yaml without requiring DB/schema migrations.
 */
export const CORE_DOMAINS = [
  'rehab',
  'recovery',
  'nutrition',
  'hypertrophy',
  'performance',
] as const;

export type CoreDomain = (typeof CORE_DOMAINS)[number];

/**
 * Safety & arbitration priority (higher number = higher priority).
 * Rehab safety redline > Nutrition/Recovery baseline > Hypertrophy/Performance.
 */
export const DOMAIN_SAFETY_PRIORITY: Record<string, number> = {
  rehab: 100,
  recovery: 85,
  nutrition: 80,
  hypertrophy: 60,
  performance: 55,
};

export function getDomainSafetyPriority(domain: string): number {
  return DOMAIN_SAFETY_PRIORITY[domain] ?? 50;
}

export const CardTypeSchema = z.string().min(1);

export const SourcePathsSchema = z.object({
  manifest: z.string(),
  subtitles_dir: z.string(),
  articles_dir: z.string(),
  chunks: z.string(),
  cards_and_claims: z.string(),
});

export const SourceConfigSchema = z.object({
  source_id: z.string().min(1),
  creator_name: z.string().min(1),
  platform: z.string().min(1),
  profile_url: z.string().optional().default(''),
  language: z.string().optional().default('zh-CN'),
  primary_domains: z.array(z.string()).default([]),
  secondary_domains: z.array(z.string()).optional().default([]),
  evidence_tier: z.number().int().min(1).max(4),
  authority_weight: z.number().positive().default(1.0),
  date_range: z
    .object({
      start: z.string(),
      end: z.string(),
    })
    .optional(),
  item_count: z.number().int().optional(),
  paths: SourcePathsSchema,
});

export type SourceConfig = z.infer<typeof SourceConfigSchema>;

export const SourcesRegistrySchema = z.object({
  version: z.string(),
  sources: z.array(SourceConfigSchema),
});

export type SourcesRegistry = z.infer<typeof SourcesRegistrySchema>;

export const SubdomainSchema = z.object({
  id: z.string(),
  label: z.string(),
});

export const DomainDefinitionSchema = z.object({
  label: z.string(),
  subdomains: z.array(SubdomainSchema).default([]),
});

export const TaxonomyConfigSchema = z.object({
  version: z.string(),
  domains: z.record(z.string(), DomainDefinitionSchema),
  category_mapping: z
    .record(
      z.string(),
      z.object({
        domain: z.string(),
        subdomain: z.string(),
        book: z.string().optional(),
      }),
    )
    .optional()
    .default({}),
});

export type TaxonomyConfig = z.infer<typeof TaxonomyConfigSchema>;

export const ManifestVideoSchema = z.object({
  video_id: z.string().min(1),
  source_id: z.string().min(1),
  creator: z.string().optional(),
  platform: z.string().optional(),
  publish_date: z.string().min(1),
  publish_time: z.string().optional().default(''),
  duration_sec: z.number().optional().default(0),
  duration_str: z.string().optional().default(''),
  title: z.string().min(1),
  url: z.string().optional().default(''),
  domain: z.string().min(1),
  subdomain: z.string().optional().default(''),
  category: z.string().min(1),
  summary: z.string().optional().default(''),
  subtitle_relpath: z.string().min(1),
  article_relpath: z.string().min(1),
});

export type ManifestVideo = z.infer<typeof ManifestVideoSchema>;

export const ChunkInputSchema = z.object({
  chunk_id: z.string().min(1),
  source_id: z.string().min(1),
  video_id: z.string().min(1),
  publish_date: z.string().min(1),
  domain: z.string().min(1),
  category: z.string().min(1),
  section_title: z.string().optional().default(''),
  start_ts: z.string().min(1),
  end_ts: z.string().min(1),
  concepts: z.array(z.string()).default([]),
  text: z.string().min(1),
});

export type ChunkInput = z.infer<typeof ChunkInputSchema>;

export const CitationSchema = z.object({
  video_id: z.string().min(1),
  publish_date: z.string().optional(),
  start_ts: z.string().min(1),
  end_ts: z.string().min(1),
  note: z.string().optional(),
});

export type Citation = z.infer<typeof CitationSchema>;

export const CardInputSchema = z.object({
  record_kind: z.literal('card').optional(),
  card_id: z.string().min(1),
  card_type: CardTypeSchema,
  source_id: z.string().optional(),
  source_ids: z.array(z.string()).optional(),
  video_id: z.string().optional(),
  publish_date: z.string().optional(),
  latest_date: z.string().optional(),
  domain: z.string().min(1),
  title: z.string().min(1),
  concepts: z.array(z.string()).default([]),
  payload: z.record(z.string(), z.unknown()),
  citations: z.array(CitationSchema).default([]),
  version: z.number().int().positive().optional().default(1),
});

export type CardInput = z.infer<typeof CardInputSchema>;

export const ClaimInputSchema = z.object({
  record_kind: z.literal('claim').optional(),
  claim_id: z.string().min(1),
  source_id: z.string().min(1),
  video_id: z.string().min(1),
  publish_date: z.string().min(1),
  domain: z.string().min(1),
  concept: z.string().min(1),
  stance: z.string().min(1),
  applicable_context: z.string().min(1),
  evidence_tier: z.number().int().min(1).max(4),
  start_ts: z.string().min(1),
  end_ts: z.string().min(1),
});

export type ClaimInput = z.infer<typeof ClaimInputSchema>;

export const ConceptItemSchema = z.object({
  concept_id: z.string().min(1),
  canonical_name: z.string().min(1),
  domain: z.string().min(1),
  concept_type: z.string().optional().default('term'),
  aliases: z.array(z.string()).default([]),
  mention_count: z.number().int().optional().default(0),
  video_count: z.number().int().optional().default(0),
  card_ids: z.array(z.string()).optional().default([]),
});

export type ConceptItem = z.infer<typeof ConceptItemSchema>;

export const ConceptsFileSchema = z.object({
  version: z.string(),
  source_ids: z.array(z.string()).default([]),
  total_concepts: z.number().int().optional(),
  concepts: z.array(ConceptItemSchema),
});

export type ConceptsFile = z.infer<typeof ConceptsFileSchema>;

// ===== Normalized DB Entity Records =====

export interface SourceRecord {
  source_id: string;
  creator_name: string;
  platform: string;
  profile_url: string;
  primary_domains: string[];
  evidence_tier: number;
  authority_weight: number;
  last_ingested_at: string | null;
}

export interface VideoRecord {
  video_id: string;
  source_id: string;
  publish_date: string;
  publish_time: string;
  title: string;
  duration_sec: number;
  duration_str: string;
  domain: string;
  subdomain: string;
  category: string;
  summary: string;
  url: string;
  subtitle_relpath: string;
  article_relpath: string;
}

export interface ConceptRecord {
  concept_id: string;
  canonical_name: string;
  domain: string;
  concept_type: string;
  aliases: string[];
  mention_count: number;
  video_count: number;
}

export interface ChunkRecord {
  chunk_id: string;
  source_id: string;
  video_id: string;
  publish_date: string;
  domain: string;
  category: string;
  section_title: string;
  start_ts: string;
  end_ts: string;
  concepts: string[];
  text: string;
  embedding: Float32Array | null;
}

export interface KnowledgeCardRecord {
  card_id: string;
  card_type: string;
  domain: string;
  title: string;
  concepts: string[];
  payload: Record<string, unknown>;
  citations: Citation[];
  source_ids: string[];
  latest_date: string;
  version: number;
}

export interface ClaimRecord {
  claim_id: string;
  source_id: string;
  video_id: string;
  publish_date: string;
  domain: string;
  concept: string;
  stance: string;
  applicable_context: string;
  evidence_tier: number;
  start_ts: string;
  end_ts: string;
}

// ===== User Profile & 10-Day Check-in Logs =====

export type ProfileSex = 'male' | 'female' | 'private' | 'unspecified';

export interface UserProfileRecord {
  user_id: string;
  display_name: string;
  sex: ProfileSex;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  body_fat_pct: number | null;
  goal: 'fat_loss' | 'bulking' | 'recomp' | 'strength' | 'rehab';
  experience_level: 'beginner' | 'intermediate' | 'advanced';
  equipment: string[];
  injuries: string[];
  preferences: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DailyLogRecord {
  log_id: string;
  user_id: string;
  log_date: string; // YYYY-MM-DD
  weight_kg: number | null;
  morning_hr: number | null;
  grip_strength_kg: number | null;
  hrv_ms: number | null;
  sleep_hours: number | null;
  sleep_quality: number | null; // 1-5
  rpe: number | null; // 1-10
  soreness_notes: string;
  training_summary: string;
  nutrition_summary: string;
  notes: string;
  created_at: string;
}
