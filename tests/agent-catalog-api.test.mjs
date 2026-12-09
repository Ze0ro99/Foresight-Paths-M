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

test('public immutable draft catalogue uses extended Next Data Cache and stale CDN caching during DB pressure', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /export const dynamic\s*=\s*['"]force-dynamic['"]/);
  assert.match(route, /next:\s*\{\s*revalidate:\s*CATALOG_CACHE_SECONDS,\s*tags:\s*\[['"]agent-catalog['"]\]\s*\}/);
  assert.doesNotMatch(route, /cache:\s*['"]no-store['"]/);
  assert.match(route, /Vercel-CDN-Cache-Control/);
  assert.match(route, /stale-while-revalidate=\$\{CATALOG_STALE_SECONDS\}/);
  assert.match(route, /CATALOG_CACHE_SECONDS\s*=\s*600/);
  assert.match(route, /CATALOG_STALE_SECONDS\s*=\s*3600/);
  assert.match(route, /draft content\. Longer shared-cache/);
});

test('catalogue page avoids exact counts and uses the already deployed composite order index', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../supabase/migrations/20261205120000_agent_catalog_hermes_rewards.sql', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /Prefer:\s*['"]count=exact['"]/);
  assert.match(route, /CATALOG_KIND_CAPACITY\s*=\s*10_000/);
  assert.match(route, /CATALOG_TOTAL_CAPACITY\s*=\s*30_000/);
  assert.match(route, /totalKind:\s*total === null \? 'unknown_for_search' : 'seed_capacity'/);
  assert.match(route, /hasMore/);
  assert.match(route, /nextOffset:\s*hasMore \? offset \+ rows\.length : null/);
  assert.match(route, /searchParams\.set\('order', 'catalog_kind\.asc,category\.asc,ordinal\.asc'\)/);
  assert.match(schema, /create index if not exists agent_catalog_kind_category_idx\s+on public\.agent_catalog_templates\(catalog_kind, category, ordinal\)/i);
});

test('catalogue index reuse does not introduce another production migration', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261209193000_agent_catalog_available_draft_order_indexes.sql', import.meta.url), 'utf8').catch(() => '');
  assert.equal(migration, '');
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

test('catalogue has a deterministic browse-only fallback when Supabase is unavailable', async () => {
  const route = await readFile(new URL('../app/api/agent-catalog/route.ts', import.meta.url), 'utf8');
  const page = await readFile(new URL('../components/AgentCatalogPage.tsx', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../supabase/migrations/20261205120000_agent_catalog_hermes_rewards.sql', import.meta.url), 'utf8');
  assert.match(route, /function buildLocalSeedPreview/);
  assert.match(route, /source: 'local_seed_preview'/);
  assert.match(route, /writeAvailable: false/);
  assert.match(route, /id: null/);
  assert.match(route, /UPSTREAM_TIMEOUT_MS = 3500/);
  assert.match(route, /response\.status === 429 \|\| response\.status >= 500/);
  assert.match(route, /catalog_kind: entry\.kind/);
  assert.match(route, /estimated_compute_units: computeUnits/);
  assert.match(schema, /generate_series\(1, 10000\)/);
  assert.match(schema, /10,000 of each kind = 30,000 deterministic draft templates/);
  assert.match(page, /readOnlyPreview/);
  assert.match(page, /item\.id \|\| item\.catalog_key/);
  assert.match(page, /!readOnlyPreview && <div className="grid grid-cols-2 gap-2">/);
  assert.match(page, /!readOnlyPreview && <div className="flex flex-wrap items-center/);
  assert.match(page, /Saving and verified reference export resume when the live catalogue service is available/);
  assert.match(page, /Try again/);
});
