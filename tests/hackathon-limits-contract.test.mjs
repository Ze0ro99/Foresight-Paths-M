import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('free tier: public GETs gate Supabase writes and cache public data', () => {
  const globalSense = read('app/api/global-sense/route.ts');
  assert.match(globalSense, /PERSIST_GATE_MS/);
  assert.match(globalSense, /p_min_interval_seconds: 900/);
  assert.match(read('app/api/cyber/kev/route.ts'), /lastRefreshAttemptAt/);
  assert.match(read('app/api/global-sense/snapshot/route.ts'), /s-maxage=60/);
  assert.match(read('components/LiveNewsPanel.tsx'), /if \(!document\.hidden\) void refresh\(\)/);
});

test('mcp: platform IP headers only, short public-data cache', () => {
  const mcp = read('app/api/mcp/route.ts');
  assert.match(mcp, /cf-connecting-ip/);
  assert.doesNotMatch(mcp, /x-forwarded-for/);
  assert.match(mcp, /publicDatasetCache/);
});

