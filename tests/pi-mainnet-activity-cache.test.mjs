import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../app/api/pi/mainnet-activity/route.ts', import.meta.url), 'utf8');

test('public Mainnet observatory reads use a short shared Next.js data-cache TTL', () => {
  assert.match(route, /next:\s*\{\s*revalidate:\s*PI_MAINNET_DATA_CACHE_TTL_SECONDS/);
  assert.match(route, /Vercel-CDN-Cache-Control/);
  assert.doesNotMatch(route, /export const dynamic = 'force-dynamic'/);
  assert.doesNotMatch(route, /export const revalidate = 0/);
  assert.match(route, /Cache-Control': sharedCacheControl/);
  assert.doesNotMatch(route, /cache:\s*'no-store'/);
});

test('observatory response discloses source freshness separately from response time', () => {
  assert.match(route, /buildPiMainnetDataFreshness\(data\.indexer \?\? \[\]\)/);
  assert.match(route, /dataFreshness,/);
  assert.match(route, /fetchedAtUtc: new Date\(\)\.toISOString\(\)/);
});

test('missing Supabase public configuration remains non-cacheable', () => {
  assert.match(route, /status: 'unconfigured'[\s\S]*?Cache-Control': 'no-store'/);
});

test('observatory fetch fan-out remains bounded to the explicit table allowlist', () => {
  assert.match(route, /const results = await Promise\.allSettled\(names\.map/);
  for (const name of ['overview', 'windows', 'recent', 'flow', 'proposals', 'indexer']) {
    assert.match(route, new RegExp('\\b' + name + ':'));
  }
});
