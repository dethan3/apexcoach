import { Jieba } from '@node-rs/jieba';
import { dict } from '@node-rs/jieba/dict.js';

const STOPWORDS = new Set([
  '的',
  '了',
  '和',
  '是',
  '在',
  '我',
  '有',
  '就',
  '不',
  '也',
  '都',
  '一个',
  '怎么',
  '如何',
  '什么',
  '为什么',
  '可以',
  '应该',
  '需要',
  '一下',
  '请问',
  '如果',
  '或者',
  '还是',
  '以及',
  '这个',
  '那个',
  '比较',
  '非常',
  '很多',
  '自己',
  '时候',
  '问题',
  '建议',
  '方法',
  'the',
  'a',
  'an',
  'is',
  'are',
  'to',
  'of',
  'and',
  'or',
  'in',
  'for',
  'with',
]);

const CLEAN_TOKEN_REGEX = /[\p{L}\p{N}]+/gu;

export class DomainTokenizer {
  private readonly jieba: Jieba;
  private readonly loadedTerms = new Set<string>();

  constructor(domainTerms: string[] = []) {
    this.jieba = Jieba.withDict(dict);
    if (domainTerms.length > 0) {
      this.addDomainTerms(domainTerms);
    }
  }

  addDomainTerms(terms: string[]): void {
    const lines: string[] = [];
    for (const raw of terms) {
      const term = raw.trim().replace(/\s+/g, '');
      if (!term || term.length < 2 || this.loadedTerms.has(term)) continue;
      lines.push(`${term} 5000 n`);
      this.loadedTerms.add(term);
    }
    if (lines.length > 0) {
      this.jieba.loadDict(Buffer.from(lines.join('\n'), 'utf-8'));
    }
  }

  /**
   * Tokenize text for FTS5 indexing using cutForSearch so both compound domain terms
   * and sub-terms are indexed for high recall.
   */
  tokenizeForIndex(text: string): string {
    if (!text) return '';
    const tokens = this.jieba.cutForSearch(text, true);
    const cleaned: string[] = [];
    for (const raw of tokens) {
      const matches = raw.toLowerCase().match(CLEAN_TOKEN_REGEX);
      if (!matches) continue;
      for (const m of matches) {
        if (m.length >= 1) cleaned.push(m);
      }
    }
    return cleaned.join(' ');
  }

  /**
   * Extract meaningful search tokens from a user query (stopwords removed).
   */
  extractQueryTokens(query: string): string[] {
    if (!query) return [];
    const tokens = this.jieba.cutForSearch(query, true);
    const seen = new Set<string>();
    const result: string[] = [];

    for (const raw of tokens) {
      const matches = raw.toLowerCase().match(CLEAN_TOKEN_REGEX);
      if (!matches) continue;
      for (const m of matches) {
        if (STOPWORDS.has(m)) continue;
        // Skip single latin letters/digits unless meaningful
        if (/^[a-z0-9]$/.test(m)) continue;
        if (!seen.has(m)) {
          seen.add(m);
          result.push(m);
        }
      }
    }
    return result;
  }

  /**
   * Build a safe FTS5 MATCH expression. Uses quoted tokens joined by OR
   * so BM25 naturally ranks documents matching more query terms higher.
   */
  buildFtsMatchQuery(query: string): string {
    const tokens = this.extractQueryTokens(query);
    if (tokens.length === 0) return '';
    return tokens
      .slice(0, 16)
      .map((t) => `"${t.replace(/"/g, '')}"`)
      .join(' OR ');
  }
}
