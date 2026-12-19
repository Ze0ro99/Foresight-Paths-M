import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('snapshot route is pinned to Mainnet and reads only previously persisted hazard rows', async () => {
  const route = await read('../app/api/global-sense/snapshot/route.ts');
  assert.match(route, /fetchCachedHazards\(/);
  assert.match(route, /getSupabaseServerHeaders\(/);
  assert.match(route, /zbnhrfndkonltgvwsiev\.supabase\.co/);
  assert.match(route, /read_only_persisted_observations/);
  assert.match(route, /SNAPSHOT_MAX_AGE_MS/);
  assert.doesNotMatch(route, /fetchBoundedJson|persistHazards|claim_source_refresh|ingest_hazard_batch|USGS_URL|GDACS_APP_FEED_URL/);
});
