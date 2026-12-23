#!/usr/bin/env node
/**
 * Exports data/knowledge_pack/ into static browser-ready assets:
 * - apps/web/public/knowledge-index.json (videos, 232 cards, 494 claims, stats)
 * - apps/web/public/books/*.md + apps/web/public/books/index.json (8 handbooks)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const packDir = path.join(repoRoot, 'data', 'knowledge_pack');
const outPublic = path.join(repoRoot, 'apps', 'web', 'public');
const outBooksDir = path.join(outPublic, 'books');

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf-8');
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    rows.push(JSON.parse(trimmed));
  }
  return rows;
}

const sources = [
  { id: 'douyin_tanchengyi', dir: 'sources/douyin_tanchengyi', creator: '谭成义' },
  { id: 'bilibili_tanchengyi', dir: 'sources/bilibili_tanchengyi', creator: '谭成义' },
];

const videos = {};
const cardsMap = new Map();
const claimsMap = new Map();

for (const src of sources) {
  const manifestRows = readJsonl(path.join(packDir, src.dir, 'manifest.jsonl'));
  for (const v of manifestRows) {
    if (!v.video_id) continue;
    videos[String(v.video_id)] = {
      video_id: String(v.video_id),
      source_id: v.source_id || src.id,
      creator_name: v.creator || src.creator,
      platform: v.platform || (String(v.url || '').includes('bilibili.com') ? 'bilibili' : 'douyin'),
      title: v.title || '',
      url: v.url || '',
      publish_date: v.publish_date || '',
      duration_str: v.duration_str || '',
    };
  }

  const ccRows = readJsonl(path.join(packDir, src.dir, '04_cards_and_claims.jsonl'));
  for (const row of ccRows) {
    if (row.record_kind === 'card' && row.card_id) {
      cardsMap.set(row.card_id, {
        card_id: row.card_id,
        card_type: row.card_type || 'concept',
        domain: row.domain || 'hypertrophy',
        title: row.title || '',
        concepts: Array.isArray(row.concepts) ? row.concepts : [],
        payload: row.payload || {},
        citations: Array.isArray(row.citations) ? row.citations : [],
        source_ids: Array.isArray(row.source_ids) ? row.source_ids : [row.source_id || src.id],
      });
    } else if (row.record_kind === 'claim' && row.claim_id) {
      claimsMap.set(row.claim_id, {
        claim_id: row.claim_id,
        source_id: row.source_id || src.id,
        video_id: String(row.video_id || ''),
        publish_date: row.publish_date || '',
        start_ts: row.start_ts || '00:00',
        end_ts: row.end_ts || '00:00',
        domain: row.domain || 'hypertrophy',
        concept: row.concept || '',
        stance: row.stance || '',
        applicable_context: row.applicable_context || '',
        confidence: typeof row.confidence === 'number' ? row.confidence : 0.9,
      });
    }
  }
}

// Overlay canonical/entities/*.jsonl (authoritative merged cards)
const entitiesDir = path.join(packDir, 'canonical', 'entities');
if (fs.existsSync(entitiesDir)) {
  for (const fname of fs.readdirSync(entitiesDir).filter((f) => f.endsWith('.jsonl'))) {
    const rows = readJsonl(path.join(entitiesDir, fname));
    for (const row of rows) {
      if (!row.card_id) continue;
      cardsMap.set(row.card_id, {
        card_id: row.card_id,
        card_type: row.card_type || 'concept',
        domain: row.domain || 'hypertrophy',
        title: row.title || '',
        concepts: Array.isArray(row.concepts) ? row.concepts : [],
        payload: row.payload || {},
        citations: Array.isArray(row.citations) ? row.citations : [],
        source_ids: Array.isArray(row.source_ids)
          ? row.source_ids
          : [row.source_id || 'douyin_tanchengyi'],
      });
    }
  }
}

const cards = Array.from(cardsMap.values());
const claims = Array.from(claimsMap.values());

// Copy 8 handbooks to apps/web/public/books/
fs.mkdirSync(outBooksDir, { recursive: true });
const booksSrcDir = path.join(packDir, 'canonical', 'books');
const booksList = [];
if (fs.existsSync(booksSrcDir)) {
  const files = fs.readdirSync(booksSrcDir).filter((f) => f.endsWith('.md')).sort();
  for (const f of files) {
    const srcPath = path.join(booksSrcDir, f);
    const stat = fs.statSync(srcPath);
    const id = f.replace(/\.md$/, '');
    fs.copyFileSync(srcPath, path.join(outBooksDir, f));
    booksList.push({
      id,
      title: id.replace(/^\d+_/, ''),
      file: `/books/${encodeURIComponent(f)}`,
      size_kb: Math.round((stat.size / 1024) * 10) / 10,
    });
  }
}

fs.writeFileSync(
  path.join(outBooksDir, 'index.json'),
  JSON.stringify({ books: booksList }, null, 2),
  'utf-8',
);

const bundle = {
  stats: {
    sources: sources.length,
    videos: Object.keys(videos).length,
    cards: cards.length,
    claims: claims.length,
    books: booksList.length,
  },
  videos,
  cards,
  claims,
};

const outIndexPath = path.join(outPublic, 'knowledge-index.json');
fs.writeFileSync(outIndexPath, JSON.stringify(bundle), 'utf-8');
const sizeKb = Math.round(fs.statSync(outIndexPath).size / 1024);
console.log(
  `[export-static-knowledge] Exported ${bundle.stats.videos} videos, ${bundle.stats.cards} cards, ${bundle.stats.claims} claims (${sizeKb} KB) + ${booksList.length} books.`,
);
