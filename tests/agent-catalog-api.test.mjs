import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('catalogue pagination uses PostgREST limit and offset query parameters', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  assert.match(route, /searchParams\.set\('limit', String\(limit\)\)/);
  assert.match(route, /searchParams\.set\('offset', String\(offset\)\)/);
  assert.doesNotMatch(route, /Range:\s*String\(offset\)/);
  assert.match(route, /offset\s*=\s*Math\.min\(30000/);
});

test('public draft catalogue reads use short Next Data Cache and stale CDN caching', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /export const dynamic\s*=\s*['"]force-dynamic['"]/);
  assert.match(route, /next:\s*\{\s*revalidate:\s*CATALOG_CACHE_SECONDS,\s*tags:\s*\[['"]agent-catalog['"]\]\s*\}/);
  assert.doesNotMatch(route, /cache:\s*['"]no-store['"]/);
  assert.match(route, /Vercel-CDN-Cache-Control/);
  assert.match(route, /stale-while-revalidate=\$\{CATALOG_STALE_SECONDS\}/);
  assert.match(route, /CATALOG_CACHE_SECONDS\s*=\s*60/);
  assert.match(route, /CATALOG_STALE_SECONDS\s*=\s*300/);
});

test('catalogue page does not request exact counts and exposes bounded pagination metadata', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /Prefer:\s*['"]count=exact['"]/);
  assert.match(route, /CATALOG_KIND_CAPACITY\s*=\s*10_000/);
  assert.match(route, /CATALOG_TOTAL_CAPACITY\s*=\s*30_000/);
  assert.match(route, /totalKind:\s*total === null \? 'unknown_for_search' : 'seed_capacity'/);
  assert.match(route, /hasMore/);
  assert.match(route, /nextOffset:\s*hasMore \? offset \+ rows\.length : null/);
});

test('catalog query uses one compact partial index for both kind and all-types ordering', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261209193000_agent_catalog_available_draft_order_indexes.sql', import.meta.url), 'utf8');
  assert.match(migration, /set local lock_timeout = '5s'/i);
  assert.match(migration, /set local statement_timeout = '60s'/i);
  assert.match(migration, /agent_catalog_available_order_idx/);
  assert.match(migration, /\(estimated_compute_units, ordinal\)/);
  assert.match(migration, /include \(catalog_kind\)/i);
  assert.match(migration, /where catalog_status = 'available_draft'/i);
  assert.doesNotMatch(migration, /agent_catalog_available_kind_order_idx/);
});

test('catalog draft imports revalidate template ID, key, kind and draft availability server-side', async () => {
  const edge = await readFile(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');
  assert.match(edge, /const catalogKey = cleanText\(body\.catalogKey, 120\)/);
  assert.match(edge, /const catalogKind = cleanText\(body\.catalogKind, 32\)/);
  assert.match(edge, /from\("agent_catalog_templates"\)/);
  assert.match(edge, /catalog_status !== "available_draft"/);
  assert.match(edge, /catalog_key !== catalogKey \|\| template\.data\.catalog_kind !== catalogKind/);
  assert.match(edge, /install_agent_catalog_template/);
});
