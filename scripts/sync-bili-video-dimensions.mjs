#!/usr/bin/env node
/**
 * Fetches real video dimensions (width/height/orientation) from Bilibili's public view API
 * for every BV video referenced by data/training-kb/ and caches them in
 * data/training-kb/config/bili_video_dimensions.json.
 *
 * Incremental by default (skips already cached BVs). Pass --force to refresh all.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const packDir = process.env.APEXCOACH_KB_DIR
  ? path.resolve(process.env.APEXCOACH_KB_DIR)
  : path.join(repoRoot, 'data', 'training-kb');

const force = process.argv.includes('--force');
const dimPath = path.join(packDir, 'config', 'bili_video_dimensions.json');
const biliMapPath = path.join(packDir, 'config', 'bili_video_map.json');
const sourcesRoot = path.join(packDir, 'sources');

function collectBvids() {
  const bvids = new Set(['BV1HCU2zgE6t']);
  const bvRe = /BV[0-9A-Za-z]+/g;

  if (fs.existsSync(biliMapPath)) {
    const map = JSON.parse(fs.readFileSync(biliMapPath, 'utf-8'));
    for (const entry of Object.values(map)) {
      if (entry?.bvid) bvids.add(String(entry.bvid));
      if (entry?.url) {
        for (const m of String(entry.url).match(bvRe) ?? []) bvids.add(m);
      }
    }
  }

  if (fs.existsSync(sourcesRoot)) {
    for (const entry of fs.readdirSync(sourcesRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const manifest = path.join(sourcesRoot, entry.name, 'manifest.jsonl');
      if (!fs.existsSync(manifest)) continue;
      const raw = fs.readFileSync(manifest, 'utf-8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const row = JSON.parse(trimmed);
        for (const field of [row.video_id, row.url]) {
          if (!field) continue;
          for (const m of String(field).match(bvRe) ?? []) bvids.add(m);
        }
      }
    }
  }

  return Array.from(bvids).sort();
}

async function fetchDimension(bvid) {
  const url = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Referer: 'https://www.bilibili.com/',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.code !== 0 || !json.data) {
    throw new Error(`API code=${json.code} msg=${json.message ?? ''}`);
  }
  const dim = json.data.dimension ?? json.data.pages?.[0]?.dimension;
  if (!dim || !dim.width || !dim.height) {
    throw new Error('Missing dimension in response');
  }
  const rotate = Number(dim.rotate ?? 0);
  const width = rotate === 1 ? Number(dim.height) : Number(dim.width);
  const height = rotate === 1 ? Number(dim.width) : Number(dim.height);
  return {
    width,
    height,
    orientation: height > width ? 'portrait' : 'landscape',
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const allBvids = collectBvids();
  const existing = fs.existsSync(dimPath)
    ? JSON.parse(fs.readFileSync(dimPath, 'utf-8'))
    : {};

  const todo = force ? allBvids : allBvids.filter((bv) => !existing[bv]);
  console.log(
    `[sync-bili-video-dimensions] Total BVs: ${allBvids.length}, cached: ${allBvids.length - todo.length}, to fetch: ${todo.length}`,
  );

  let fetched = 0;
  let failed = 0;
  const concurrency = 4;

  for (let i = 0; i < todo.length; i += concurrency) {
    const batch = todo.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (bvid) => {
        try {
          existing[bvid] = await fetchDimension(bvid);
          fetched++;
        } catch (err) {
          failed++;
          console.warn(
            `  [WARN] ${bvid}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }),
    );
    if (i + concurrency < todo.length) await sleep(180);
  }

  const sorted = Object.fromEntries(
    Object.keys(existing)
      .sort()
      .map((k) => [k, existing[k]]),
  );
  fs.mkdirSync(path.dirname(dimPath), { recursive: true });
  fs.writeFileSync(dimPath, JSON.stringify(sorted, null, 2) + '\n', 'utf-8');

  let portrait = 0;
  let landscape = 0;
  for (const val of Object.values(sorted)) {
    if (val.orientation === 'portrait') portrait++;
    else landscape++;
  }
  console.log(
    `[sync-bili-video-dimensions] Done! Fetched=${fetched}, Failed=${failed}. Total cached=${Object.keys(sorted).length} (portrait=${portrait}, landscape=${landscape}).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
