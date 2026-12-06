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

test('catalog draft imports revalidate template ID, key, kind and draft availability server-side', async () => {
  const edge = await readFile(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');
  assert.match(edge, /const catalogKey = cleanText\(body\.catalogKey, 120\)/);
  assert.match(edge, /const catalogKind = cleanText\(body\.catalogKind, 32\)/);
  assert.match(edge, /from\("agent_catalog_templates"\)/);
  assert.match(edge, /catalog_status !== "available_draft"/);
  assert.match(edge, /catalog_key !== catalogKey \|\| template\.data\.catalog_kind !== catalogKind/);
  assert.match(edge, /install_agent_catalog_template/);
});
