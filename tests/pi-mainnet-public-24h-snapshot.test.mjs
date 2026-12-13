import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../app/api/pi/mainnet-activity/route.ts', import.meta.url), 'utf8');
const migration = readFileSync(
  new URL('../supabase/migrations/20261213020000_pi_mainnet_public_24h_snapshot.sql', import.meta.url),
  'utf8',
);

test('public 24-hour overview is materialized once instead of rescanning the chain for each API request', () => {
  assert.match(migration, /create materialized view public\.pi_chain_public_24h_overview_snapshot/i);
  assert.match(migration, /with data/i);
  assert.match(migration, /where created_at >= now\(\) - interval '24 hours'/i);
  assert.match(migration, /transaction_successful = true/i);
  assert.match(migration, /create unique index[\s\S]*?\(network\)/i);
});

test('concurrent refresh is scheduled every five minutes without blocking overview readers', () => {
  assert.match(migration, /cron\.schedule\([\s\S]*?'pi-mainnet-public-24h-overview-refresh'[\s\S]*?'\*\/5 \* \* \* \*'/i);
  assert.match(migration, /refresh materialized view concurrently public\.pi_chain_public_24h_overview_snapshot/i);
  assert.match(migration, /cron\.unschedule\(existing_job_id\)/i);
});

test('Data API exposes only the bounded aggregate snapshot and invoker-secure wrapper', () => {
  assert.match(migration, /create or replace view public\.pi_chain_public_24h_overview[\s\S]*?with \(security_invoker = true\)/i);
  assert.match(migration, /from public\.pi_chain_public_24h_overview_snapshot/i);
  assert.match(migration, /revoke all on table public\.pi_chain_public_24h_overview_snapshot from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select on table public\.pi_chain_public_24h_overview_snapshot to anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on table public\.pi_chain_public_24h_overview from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select on table public\.pi_chain_public_24h_overview to anon, authenticated, service_role/i);
  assert.match(migration, /notify pgrst, 'reload schema'/i);
});

test('snapshot migration does not mutate any chain or economy ledger', () => {
  assert.doesNotMatch(migration, /^\s*(insert|update|delete|truncate|drop)\s+into?\s+public\.(pi_chain_|pi_economy_|agent_marketplace_)/im);
  assert.doesNotMatch(migration, /pi_chain_sync_state|wallet_sign|send_transaction|pfo_grant/i);
});

test('Mainnet activity API requests and returns the snapshot freshness marker', () => {
  assert.match(route, /snapshot_refreshed_at_utc/);
  assert.match(route, /overview_snapshot_refreshed_at_utc/);
});
