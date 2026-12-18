import type { KnowledgeRepository, UserRepository } from '../interfaces.js';

/**
 * Placeholder for future PostgreSQL 16+ / pgvector adapter.
 * Implement KnowledgeRepository and UserRepository with `pg` + `pgvector`
 * without changing any caller in packages/coach-core or apps/*.
 */
export function createPostgresRepositories(_connectionString: string): {
  knowledge: KnowledgeRepository;
  users: UserRepository;
} {
  throw new Error(
    'PostgreSQL + pgvector adapter is not yet enabled. Use DB_ENGINE=sqlite for local development.',
  );
}
