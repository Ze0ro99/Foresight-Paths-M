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
