import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Observatory Broadcast migration authorizes only private authenticated Pi subscribers', async () => {
  const sql = await read('../supabase/migrations/20261219150000_observatory_private_broadcast.sql');
  assert.match(sql, /private\.community_is_pi_identity\(\)/);
  assert.match(sql, /on realtime\.messages for select to authenticated/i);
  assert.match(sql, /extension = 'broadcast'/i);
  assert.match(sql, /\(select realtime\.topic\(\)\) = 'observatory:aggregate:mainnet'/i);
  assert.match(sql, /'observatory:aggregate:mainnet',[\s\S]*?true\s*\)/i);
  assert.doesNotMatch(sql, /on realtime\.messages for insert/i);
  assert.doesNotMatch(sql, /alter publication|add table .*supabase_realtime/i);
});

test('only the three approved observatory sources publish statement-level aggregate events', async () => {
  const sql = await read('../supabase/migrations/20261219150000_observatory_private_broadcast.sql');
  for (const table of ['news_items', 'hazard_events', 'pi_chain_operations']) {
    assert.match(sql, new RegExp('after insert on public\\.' + table + ' referencing new table as new_rows', 'i'));
    assert.match(sql, new RegExp('after update on public\\.' + table + ' referencing new table as new_rows', 'i'));
  }
  assert.match(sql, /for each statement execute function/i);
  assert.match(sql, /changed_count/);
  assert.match(sql, /source_timestamp/);
  assert.match(sql, /txid_current\(\)::text/);
  assert.doesNotMatch(sql, /owner_pi_uid|from_account|to_account|source_account|wallet_address|payment_intent|subscription_entitlement|receipt/i);
});

test('Realtime consumers retain polling fallback and the stream is disabled unless explicitly opted in', async () => {
  const [client, globalPage, piPage, neural] = await Promise.all([
    read('../lib/observatory/realtime-subscription.ts'),
    read('../components/ResearchWorkspace.tsx'),
    read('../app/portals/pi-mainnet-observatory/page.tsx'),
    read('../components/observatory/Neural4DEngine.tsx'),
  ]);
  assert.match(client, /NEXT_PUBLIC_OBSERVATORY_REALTIME_ENABLED === 'true'/);
  assert.match(client, /config: \{ private: true \}/);
  assert.match(client, /scheduleReconnect/);
  assert.match(client, /visibilitychange/);
  assert.match(client, /realtime\.setAuth\(\)/);
  assert.match(client, /275_000/);
  assert.match(globalPage, /GLOBAL_SENSE_POLL_INTERVAL_MS/);
  assert.match(piPage, /setInterval\(\(\) => \{ void refresh\(\); \}, 300_000\)/);
  assert.match(neural, /setInterval\(\(\) => void refreshPiHeartbeat\(\), 300_000\)/);\n  assert.match(neural, /setInterval\(\(\) => void refreshHermesStatus\(\), 300_000\)/);
});

test('Global Sense Broadcast refresh reads only the persisted hazard snapshot and never re-runs source ingestion', async () => {
  const [snapshotRoute, workspace] = await Promise.all([
    read('../app/api/global-sense/snapshot/route.ts'),
    read('../components/ResearchWorkspace.tsx'),
  ]);
  assert.match(snapshotRoute, /fetchCachedHazards\(/);
  assert.match(snapshotRoute, /getSupabaseServerHeaders\(/);
  assert.match(snapshotRoute, /zbnhrfndkonltgvwsiev\.supabase\.co/);
  assert.match(snapshotRoute, /read_only_persisted_observations/);
  assert.doesNotMatch(snapshotRoute, /fetchBoundedJson|persistHazards|claim_source_refresh|ingest_hazard_batch|USGS_URL|GDACS_APP_FEED_URL/);
  const broadcastStart = workspace.indexOf('const unsubscribe = subscribeToObservatoryRealtime');
  const broadcastEnd = workspace.indexOf('  }, [refreshCachedHazards]);', broadcastStart);
  assert.ok(broadcastStart >= 0 && broadcastEnd > broadcastStart);
  const broadcastEffect = workspace.slice(broadcastStart, broadcastEnd);
  assert.match(broadcastEffect, /event\.dataset !== 'hazards'/);
  assert.match(broadcastEffect, /refreshCachedHazards\(\)/);
  assert.doesNotMatch(broadcastEffect, /handleSenseNow\(\)/);
  assert.match(workspace, /GLOBAL_SENSE_POLL_INTERVAL_MS/);
});
