import type { KnowledgeRepository } from '@apexcoach/db';

export interface EmbeddingProvider {
  readonly name: string;
  readonly model: string;
  embed(texts: string[]): Promise<Float32Array[]>;
}

export interface OpenAIEmbeddingConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  dimensions?: number;
}

export class OpenAICompatibleEmbeddingProvider implements EmbeddingProvider {
  public readonly name = 'openai-compatible';
  public readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly dimensions?: number;

  constructor(config: OpenAIEmbeddingConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.dimensions = config.dimensions;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const body: Record<string, unknown> = {
      model: this.model,
      input: texts,
    };
    if (this.dimensions && this.dimensions > 0) {
      body.dimensions = this.dimensions;
    }

    const res = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Embedding API error (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
    };
    const sorted = [...json.data].sort((a, b) => a.index - b.index);
    return sorted.map((item) => new Float32Array(item.embedding));
  }
}

export function createEmbeddingProviderFromEnv(
  env: Record<string, string | undefined> = process.env,
): EmbeddingProvider | null {
  const providerType = (env.EMBEDDING_PROVIDER ?? 'openai-compatible').trim().toLowerCase();
  if (providerType === 'none' || providerType === 'disabled') {
    return null;
  }

  const apiKey = (env.EMBEDDING_API_KEY || env.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }

  const baseUrl = (
    env.EMBEDDING_BASE_URL ||
    env.OPENAI_BASE_URL ||
    'https://api.openai.com/v1'
  ).trim();
  const model = (env.EMBEDDING_MODEL || 'text-embedding-3-small').trim();
  const dimsRaw = env.EMBEDDING_DIMENSIONS ? Number(env.EMBEDDING_DIMENSIONS) : undefined;
  const dimensions = dimsRaw && Number.isFinite(dimsRaw) && dimsRaw > 0 ? dimsRaw : undefined;

  return new OpenAICompatibleEmbeddingProvider({
    baseUrl,
    apiKey,
    model,
    dimensions,
  });
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface BuildEmbeddingsOptions {
  batchSize?: number;
  maxChunks?: number;
  sourceId?: string;
  logger?: (msg: string) => void;
}

export async function buildMissingChunkEmbeddings(
  repo: KnowledgeRepository,
  provider: EmbeddingProvider,
  options: BuildEmbeddingsOptions = {},
): Promise<{ embedded: number; skipped: number }> {
  const batchSize = options.batchSize ?? 32;
  const maxChunks = options.maxChunks ?? 10000;
  const log = options.logger ?? (() => {});

  const missing = repo.getChunksWithoutEmbedding(maxChunks, options.sourceId);
  if (missing.length === 0) {
    log('All chunks already have embeddings.');
    return { embedded: 0, skipped: 0 };
  }

  let embedded = 0;
  for (let i = 0; i < missing.length; i += batchSize) {
    const batch = missing.slice(i, i + batchSize);
    const inputs = batch.map((c) => {
      const conceptLine = c.concepts.length ? `关键词：${c.concepts.join('、')}\n` : '';
      const titleLine = c.section_title ? `章节：${c.section_title}\n` : '';
      return `${titleLine}${conceptLine}${c.text}`;
    });

    const vectors = await provider.embed(inputs);
    const updates = batch.map((chunk, idx) => ({
      chunk_id: chunk.chunk_id,
      embedding: vectors[idx]!,
    }));
    embedded += repo.updateChunkEmbeddings(updates);
    log(`Embedded ${embedded}/${missing.length} chunks...`);
  }

  return { embedded, skipped: 0 };
}
