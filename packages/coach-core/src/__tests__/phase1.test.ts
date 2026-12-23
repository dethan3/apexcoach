import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSqliteRepositories } from '@apexcoach/db';
import { HybridRetriever, ingestKnowledgePack, type EmbeddingProvider } from '../index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_PACK_DIR = path.resolve(__dirname, '../../../../data/knowledge_pack');

describe('Phase 1: Ingestion & Hybrid Retrieval', () => {
  it('ingests knowledge_pack idempotently and preserves embeddings on re-ingest', () => {
    const { knowledge: repo } = createSqliteRepositories(':memory:');
    try {
      const first = ingestKnowledgePack(repo, { knowledgePackDir: KNOWLEDGE_PACK_DIR });
      expect(first.counts.sources).toBe(2);
      expect(first.counts.videos).toBe(127);
      expect(first.counts.chunks).toBe(873);
      expect(first.counts.cards).toBe(232);
      expect(first.counts.claims).toBe(494);
      expect(first.counts.concepts).toBe(2550);

      // Simulate an already-computed embedding on one chunk
      const sampleChunk = repo.getChunksWithoutEmbedding(1)[0]!;
      repo.updateChunkEmbeddings([
        { chunk_id: sampleChunk.chunk_id, embedding: new Float32Array([0.1, 0.2, 0.3, 0.4]) },
      ]);
      expect(repo.getStats().chunks_with_embedding).toBe(1);

      // Re-run ingest: row counts must stay identical AND existing embedding must be preserved
      ingestKnowledgePack(repo, { knowledgePackDir: KNOWLEDGE_PACK_DIR });
      const stats = repo.getStats();
      expect(stats.sources).toBe(2);
      expect(stats.videos).toBe(127);
      expect(stats.chunks).toBe(873);
      expect(stats.cards).toBe(232);
      expect(stats.claims).toBe(494);
      expect(stats.chunks_with_embedding).toBe(1);
    } finally {
      repo.close();
    }
  });

  it('supports hybrid retrieval (FTS5 + entity + mock vector) with valid citations and safety alerts', async () => {
    const { knowledge: repo } = createSqliteRepositories(':memory:');
    try {
      ingestKnowledgePack(repo, { knowledgePackDir: KNOWLEDGE_PACK_DIR });

      // Add a mock embedding for 2 chunks to verify vector fusion path
      const missing = repo.getChunksWithoutEmbedding(2);
      repo.updateChunkEmbeddings(
        missing.map((c) => ({ chunk_id: c.chunk_id, embedding: new Float32Array([1, 0, 0, 0]) })),
      );

      const mockProvider: EmbeddingProvider = {
        name: 'mock',
        model: 'mock-4d',
        async embed(texts: string[]) {
          return texts.map(() => new Float32Array([1, 0, 0, 0]));
        },
      };

      const retriever = new HybridRetriever(repo, mockProvider);
      const res = await retriever.search('卧推肩膀前侧痛肩峰撞击怎么热身改善');

      expect(res.usedVectorSearch).toBe(true);
      expect(res.chunks.length).toBeGreaterThan(0);
      expect(res.cards.length).toBeGreaterThan(0);
      expect(res.safetyAlerts.length).toBeGreaterThan(0);
      expect(res.chunks[0]!.citation.tag).toMatch(/^\[\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}\]$/);

      // Verify newly added Bilibili source is searchable with bilibili.com citation URL
      const biliRes = await retriever.search('泽奇蹲颈前深蹲足弓深蹲模式选择', {
        sourceIds: ['bilibili_tanchengyi'],
      });
      expect(biliRes.cards.length).toBeGreaterThan(0);
      expect(
        biliRes.cards.some((c) => c.card.source_ids.includes('bilibili_tanchengyi')),
      ).toBe(true);
      expect(
        biliRes.chunks.some((c) => c.citation.video_url?.includes('bilibili.com')),
      ).toBe(true);
    } finally {
      repo.close();
    }
  });
});
