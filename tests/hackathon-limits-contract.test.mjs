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
  // News polling pauses hidden/offline via the shared poller (phase28b).
  assert.match(read('components/LiveNewsPanel.tsx'), /useVisibilityPolling\(refresh, 120000\)/);
});

test('free tier: local gate is recorded only after the claim RPC answers', () => {
  // A failed claim RPC must not block retries for the whole gate window:
  // the in-memory timestamp is set after the RPC response, never before it.
  const globalSense = read('app/api/global-sense/route.ts');
  const claimAt = globalSense.indexOf("rpc/claim_source_refresh");
  const gateSetAt = globalSense.indexOf('lastPersistAttemptAt.set(sourceKey, now);');
  assert.ok(claimAt > 0 && gateSetAt > claimAt, 'global-sense records the gate after the claim RPC');
  assert.match(globalSense, /if \(!claim\.ok\) return 'unavailable';\n    \/\/ RPC answered/);
  const kev = read('app/api/cyber/kev/route.ts');
  const kevClaimAt = kev.indexOf("rpc/claim_source_refresh");
  const kevGateSetAt = kev.indexOf('lastRefreshAttemptAt = now;');
  assert.ok(kevClaimAt > 0 && kevGateSetAt > kevClaimAt, 'kev records the gate after the claim RPC');
  assert.match(kev, /if \(!claimResponse\.ok\) throw new Error\('CISA_REFRESH_GUARD_' \+ claimResponse\.status\);\n  lastRefreshAttemptAt = now;/);
  // Honest boundary: the memory gate is per-instance, not distributed.
  assert.match(globalSense, /NOT a distributed lock/);
  assert.match(kev, /NOT a distributed lock/);
});

test('free tier: claim_source_refresh is a single atomic conditional update', () => {
  // Cross-instance safety rests on this SQL shape: one UPDATE whose WHERE
  // re-checks last_checked_at under the row lock, so concurrent claimants
  // serialize and exactly one returns true. No read-then-write window.
  const migration = read('supabase/migrations/202612010002_mainnet_source_refresh_rpcs.sql');
  const claimFn = migration.slice(
    migration.indexOf('create or replace function public.claim_source_refresh'),
    migration.indexOf('create or replace function public.ingest_news_batch'),
  );
  assert.match(claimFn, /update public\.source_registry\s+set last_checked_at = now\(\), updated_at = now\(\)\s+where source_key = p_source_key and enabled = true\s+and \(last_checked_at is null or last_checked_at < now\(\) - make_interval/);
  assert.match(claimFn, /returning true into v_claimed;/);
  assert.doesNotMatch(claimFn, /select[\s\S]*from public\.source_registry/i);
});

test('mcp: platform IP headers only, short public-data cache', () => {
  const mcp = read('app/api/mcp/route.ts');
  assert.match(mcp, /cf-connecting-ip/);
  assert.doesNotMatch(mcp, /x-forwarded-for/);
  assert.match(mcp, /publicDatasetCache/);
});

