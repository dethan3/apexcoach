#!/usr/bin/env node
/**
 * Syncs data/training-kb/ (or APEXCOACH_KB_DIR) into static browser-ready assets:
 * - apps/web/public/knowledge-index.json (videos, cards, claims, stats)
 * - apps/web/public/books/*.md + apps/web/public/books/index.json (handbooks)
 *
 * Safe for asynchronous KB updates:
 * - Auto-discovers all subdirectories under sources/
 * - Cleans stale .md files removed/renamed in canonical/books/
 * - Preserves existing static assets if data/training-kb/ is absent
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const packDir = process.env.APEXCOACH_KB_DIR
  ? path.resolve(process.env.APEXCOACH_KB_DIR)
  : path.join(repoRoot, 'data', 'training-kb');
const kbRepoUrl = process.env.APEXCOACH_KB_REPO?.trim() || 'https://github.com/dethan3/training-kb.git';
const outPublic = path.join(repoRoot, 'apps', 'web', 'public');
const outBooksDir = path.join(outPublic, 'books');
const outIndexPath = path.join(outPublic, 'knowledge-index.json');

const KNOWN_CREATORS = {
  douyin_tanchengyi: '谭成义',
  bilibili_tanchengyi: '谭成义',
};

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

const sourcesRoot = path.join(packDir, 'sources');
const canonicalRoot = path.join(packDir, 'canonical');
let kbAvailable = fs.existsSync(sourcesRoot) || fs.existsSync(canonicalRoot);

// On fresh CI clones (e.g. Cloudflare Pages/Workers), auto-clone training-kb if missing
if (!kbAvailable && !process.env.APEXCOACH_KB_DIR && kbRepoUrl) {
  try {
    console.log(`[export-static-knowledge] KB missing locally, shallow-cloning ${kbRepoUrl} ...`);
    fs.mkdirSync(path.dirname(packDir), { recursive: true });
    execFileSync('git', ['clone', '--depth', '1', kbRepoUrl, packDir], { stdio: 'inherit' });
    kbAvailable = fs.existsSync(sourcesRoot) || fs.existsSync(canonicalRoot);
  } catch (err) {
    console.warn(
      `[export-static-knowledge] Auto-clone failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

if (!kbAvailable) {
  if (fs.existsSync(outIndexPath)) {
    console.warn(
      `[export-static-knowledge] KB directory not found at "${packDir}". Keeping existing static knowledge assets in apps/web/public/.`,
    );
    process.exit(0);
  }
  console.warn(
    `[export-static-knowledge] WARNING: KB directory not found at "${packDir}" and no existing knowledge-index.json was found. Writing empty placeholder. Clone training-kb into data/training-kb (or set APEXCOACH_KB_DIR) and run "pnpm kb:sync".`,
  );
  fs.mkdirSync(outBooksDir, { recursive: true });
  fs.writeFileSync(path.join(outBooksDir, 'index.json'), JSON.stringify({ books: [] }, null, 2), 'utf-8');
  fs.writeFileSync(
    outIndexPath,
    JSON.stringify({
      stats: { sources: 0, videos: 0, cards: 0, claims: 0, books: 0 },
      videos: {},
      cards: [],
      claims: [],
    }),
    'utf-8',
  );
  process.exit(0);
}

// Auto-discover all source directories under sources/
const sources = fs.existsSync(sourcesRoot)
  ? fs
      .readdirSync(sourcesRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => ({
        id: entry.name,
        dir: path.join(sourcesRoot, entry.name),
        creator: KNOWN_CREATORS[entry.name] || entry.name,
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  : [];

// Load optional Douyin -> Bilibili exact BV video mapping (same video, exact timestamps)
const biliMapPath = path.join(packDir, 'config', 'bili_video_map.json');
const biliVideoMap = fs.existsSync(biliMapPath)
  ? JSON.parse(fs.readFileSync(biliMapPath, 'utf-8'))
  : {};

// Load optional Bilibili BV -> real dimension/orientation cache (portrait vs landscape)
const biliDimPath = path.join(packDir, 'config', 'bili_video_dimensions.json');
const biliVideoDims = fs.existsSync(biliDimPath)
  ? JSON.parse(fs.readFileSync(biliDimPath, 'utf-8'))
  : {};

const videoOrientations = {};
for (const [bvid, dim] of Object.entries(biliVideoDims)) {
  if (dim && (dim.orientation === 'portrait' || dim.orientation === 'landscape')) {
    videoOrientations[bvid] = dim.orientation;
  }
}

function lookupOrientation(videoId, url) {
  const match = `${videoId || ''} ${url || ''}`.match(/BV[0-9A-Za-z]+/);
  return match ? videoOrientations[match[0]] : undefined;
}

const videos = {};
const cardsMap = new Map();
const claimsMap = new Map();

for (const src of sources) {
  const manifestRows = readJsonl(path.join(src.dir, 'manifest.jsonl'));
  for (const v of manifestRows) {
    if (!v.video_id) continue;
    const rawId = String(v.video_id);
    const mapped = biliVideoMap[rawId];
    if (mapped && mapped.bvid && mapped.url) {
      const orientation = lookupOrientation(mapped.bvid, mapped.url);
      videos[rawId] = {
        video_id: mapped.bvid,
        source_id: 'bilibili_tanchengyi',
        creator_name: v.creator || src.creator,
        platform: 'bilibili',
        title: mapped.title || v.title || '',
        url: mapped.url,
        publish_date: mapped.publish_date || v.publish_date || '',
        duration_str: mapped.duration_str || v.duration_str || '',
        ...(orientation ? { orientation } : {}),
      };
    } else {
      const orientation = lookupOrientation(rawId, v.url);
      videos[rawId] = {
        video_id: rawId,
        source_id: v.source_id || src.id,
        creator_name: v.creator || src.creator,
        platform: v.platform || (String(v.url || '').includes('bilibili.com') ? 'bilibili' : 'douyin'),
        title: v.title || '',
        url: v.url || '',
        publish_date: v.publish_date || '',
        duration_str: v.duration_str || '',
        ...(orientation ? { orientation } : {}),
      };
    }
  }

  const ccRows = readJsonl(path.join(src.dir, '04_cards_and_claims.jsonl'));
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
const entitiesDir = path.join(canonicalRoot, 'entities');
if (fs.existsSync(entitiesDir)) {
  for (const fname of fs.readdirSync(entitiesDir).filter((f) => f.endsWith('.jsonl')).sort()) {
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

// Sync handbooks to apps/web/public/books/ and clean removed/renamed files
fs.mkdirSync(outBooksDir, { recursive: true });
const booksSrcDir = path.join(canonicalRoot, 'books');
const booksList = [];
const currentBookFiles = new Set();

if (fs.existsSync(booksSrcDir)) {
  const files = fs.readdirSync(booksSrcDir).filter((f) => f.endsWith('.md')).sort();
  for (const f of files) {
    currentBookFiles.add(f);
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

for (const existing of fs.readdirSync(outBooksDir)) {
  if (existing.endsWith('.md') && !currentBookFiles.has(existing)) {
    fs.rmSync(path.join(outBooksDir, existing));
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
  video_orientations: videoOrientations,
  cards,
  claims,
};

fs.writeFileSync(outIndexPath, JSON.stringify(bundle), 'utf-8');
const sizeKb = Math.round(fs.statSync(outIndexPath).size / 1024);
console.log(
  `[export-static-knowledge] Synced ${bundle.stats.sources} sources, ${bundle.stats.videos} videos, ${bundle.stats.cards} cards, ${bundle.stats.claims} claims (${sizeKb} KB) + ${booksList.length} books.`,
);
