import type {
  BodyMetricRecord,
  ChunkRecord,
  ClaimRecord,
  ConceptRecord,
  DailyLogRecord,
  KnowledgeCardRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  SourceRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  VideoRecord,
  WorkoutSessionRecord,
} from '@apexcoach/shared';

export interface SearchFilterOptions {
  domains?: string[];
  sourceIds?: string[];
  cardTypes?: string[];
  limit?: number;
}

export interface ScoredChunk {
  chunk: ChunkRecord;
  score: number;
}

export interface ScoredCard {
  card: KnowledgeCardRecord;
  score: number;
}

export interface ScoredClaim {
  claim: ClaimRecord;
  score: number;
}

export interface DatabaseStats {
  sources: number;
  videos: number;
  concepts: number;
  chunks: number;
  chunks_with_embedding: number;
  cards: number;
  claims: number;
  cards_by_domain: Record<string, number>;
  cards_by_type: Record<string, number>;
}

export interface KnowledgeRepository {
  migrate(): void;
  close(): void;

  // Idempotent upserts
  upsertSource(source: SourceRecord): void;
  upsertVideos(videos: VideoRecord[]): number;
  upsertConcepts(concepts: ConceptRecord[]): number;
  upsertChunks(
    items: Array<{ record: ChunkRecord; ftsTitle: string; ftsBody: string; ftsConcepts: string }>,
  ): number;
  upsertCards(
    items: Array<{
      record: KnowledgeCardRecord;
      ftsTitle: string;
      ftsBody: string;
      ftsConcepts: string;
    }>,
  ): number;
  upsertClaims(
    items: Array<{
      record: ClaimRecord;
      ftsConcept: string;
      ftsStance: string;
      ftsContext: string;
    }>,
  ): number;

  // Embedding support
  getChunksWithoutEmbedding(limit?: number, sourceId?: string): ChunkRecord[];
  updateChunkEmbeddings(items: Array<{ chunk_id: string; embedding: Float32Array }>): number;
  getAllChunksWithEmbeddings(options?: SearchFilterOptions): ChunkRecord[];

  // Full-text & structured queries
  searchChunksFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredChunk[];
  searchCardsFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredCard[];
  searchClaimsFts(ftsMatchQuery: string, options?: SearchFilterOptions): ScoredClaim[];

  getAllConceptTerms(): string[];
  findConceptsByNames(terms: string[]): ConceptRecord[];
  findCardsByConcepts(concepts: string[], options?: SearchFilterOptions): KnowledgeCardRecord[];
  findClaimsByConcepts(concepts: string[], options?: SearchFilterOptions): ClaimRecord[];

  getVideoById(videoId: string): VideoRecord | null;
  getVideosByIds(videoIds: string[]): Map<string, VideoRecord>;
  getSourceMap(): Map<string, SourceRecord>;
  getStats(): DatabaseStats;
}

export interface UserRepository {
  upsertUserProfile(profile: UserProfileRecord): void;
  getUserProfile(userId: string): UserProfileRecord | null;
  listUserProfiles(): UserProfileRecord[];

  upsertDailyLog(log: DailyLogRecord): void;
  getRecentDailyLogs(userId: string, days?: number): DailyLogRecord[];
}

export interface TrainingRepository {
  saveTrainingPlan(plan: TrainingPlanRecord, archivePrevious?: boolean): void;
  getActiveTrainingPlan(userId: string): TrainingPlanRecord | null;
  listTrainingPlans(userId: string): TrainingPlanRecord[];

  saveNutritionPlan(plan: NutritionPlanRecord, archivePrevious?: boolean): void;
  getActiveNutritionPlan(userId: string): NutritionPlanRecord | null;
  listNutritionPlans(userId: string): NutritionPlanRecord[];

  saveWorkoutSession(session: WorkoutSessionRecord): void;
  getWorkoutSession(sessionId: string): WorkoutSessionRecord | null;
  deleteWorkoutSession(userId: string, sessionId: string): boolean;
  listWorkoutSessions(userId: string, options?: { sinceDate?: string; limit?: number }): WorkoutSessionRecord[];

  upsertBodyMetric(metric: BodyMetricRecord): void;
  listBodyMetrics(userId: string, limit?: number): BodyMetricRecord[];

  saveReviewReport(report: ReviewReportRecord): void;
  listReviewReports(userId: string, limit?: number): ReviewReportRecord[];
}

export interface AuthUserRecord {
  user_id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: 'admin' | 'member';
  created_at: string;
  last_login_at: string | null;
}

export interface AuthSessionRecord {
  token_hash: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface AuthRepository {
  countUsers(): number;
  listUsers(): AuthUserRecord[];
  getUserById(userId: string): AuthUserRecord | null;
  getUserByUsername(username: string): AuthUserRecord | null;
  createUser(user: AuthUserRecord): void;
  updateRole(userId: string, role: 'admin' | 'member'): void;
  updateDisplayName(userId: string, displayName: string): void;
  updateLastLogin(userId: string, isoTime: string): void;
  updatePasswordHash(userId: string, passwordHash: string): void;
  createSession(session: AuthSessionRecord): void;
  getSessionWithUser(
    tokenHash: string,
    nowIso: string,
  ): { session: AuthSessionRecord; user: AuthUserRecord } | null;
  extendSession(tokenHash: string, newExpiresAt: string): void;
  deleteSession(tokenHash: string): void;
  deleteSessionsForUser(userId: string): void;
  purgeExpiredSessions(nowIso: string): number;
}
