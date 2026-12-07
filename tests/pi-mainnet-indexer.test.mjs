import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const load = (path) => readFile(new URL(path, ROOT), 'utf8');

test('Pi Mainnet indexer is fixed to the public Horizon origin and bounded paging', async () => {
  const source = await load('supabase/functions/pi-mainnet-indexer/index.ts');
  assert.match(source, /const HORIZON = "https:\/\/api\.mainnet\.minepi\.com";/);
  assert.match(source, /const LIMIT = 200;/);
  assert.match(source, /const MAX_PAGES_PER_STREAM = 4;/);
  assert.match(source, /paging_token/);
  assert.match(source, /transactions_cursor/);
  assert.match(source, /operations_cursor/);
  assert.match(source, /claim_pi_mainnet_indexer_slot/);
  assert.match(source, /p_min_interval_seconds: 45/);
});

test('indexer stores normalized chain evidence, not raw XDR, signatures, or memo contents', async () => {
  const source = await load('supabase/functions/pi-mainnet-indexer/index.ts');
  assert.match(source, /memo_sha256/);
  assert.match(source, /memo_type/);
  assert.doesNotMatch(source, /memo:\s*row\.memo/);
  assert.doesNotMatch(source, /envelope_xdr/);
  assert.doesNotMatch(source, /result_meta_xdr/);
  assert.doesNotMatch(source, /header_xdr/);
  assert.doesNotMatch(source, /signatures/);
});

test('indexer writes evidence-bound proposals with all chain execution disabled', async () => {
  const source = await load('supabase/functions/pi-mainnet-indexer/index.ts');
  assert.match(source, /Pi Mainnet Transaction & Flow Watcher/);
  assert.match(source, /Pi Merchant Escrow & Delivery Milestone Blueprint/);
  assert.match(source, /status: "review_required"/);
  assert.match(source, /runtime_mode: "draft_only"/);
  assert.match(source, /testnet_enabled: false/);
  assert.match(source, /mainnet_enabled: false/);
  assert.match(source, /executable: false/);
  assert.match(source, /mainnet_rpc_unavailable/);
});

test('database migration enables RLS and restricts index state to service role', async () => {
  const schema = await load('supabase/migrations/20261207220000_pi_mainnet_chain_indexer.sql');
  for (const table of [
    'pi_mainnet_ledgers',
    'pi_mainnet_transactions',
    'pi_mainnet_operations',
    'pi_mainnet_analysis_snapshots',
    'pi_mainnet_proposals',
    'pi_mainnet_sync_state',
  ]) {
    assert.match(schema, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
  }
  assert.match(schema, /revoke all on table public\.pi_mainnet_sync_state from anon, authenticated/i);
  assert.match(schema, /create policy "service role manages Pi Mainnet sync state"/i);
  assert.match(schema, /grant execute on function public\.claim_pi_mainnet_indexer_slot\(integer\) to service_role/i);
});

test('rolling analytics is explicitly a two-hour observed sample', async () => {
  const schema = await load('supabase/migrations/20261207224500_pi_mainnet_two_hour_rolling_analytics.sql');
  assert.match(schema, /interval '2 hours'/i);
  assert.match(schema, /rolling_two_hour_sample/i);
  assert.match(schema, /not a complete historical archive/i);
  assert.match(schema, /observedTransactionCountInIndexedSet2h/);
  assert.match(schema, /sampledNativePiPaymentVolumeInIndexedSet2h/);
});

test('raw chain records and analysis snapshots have bounded scheduled retention', async () => {
  const retention = await load('supabase/migrations/20261207225000_pi_mainnet_chain_retention_job.sql');
  assert.match(retention, /prune-pi-mainnet-chain-index/);
  assert.match(retention, /\*\/5 \* \* \* \*/);
  assert.match(retention, /pi_mainnet_transactions where created_at < now\(\) - interval '2 hours'/i);
  assert.match(retention, /pi_mainnet_operations where created_at < now\(\) - interval '2 hours'/i);
  assert.match(retention, /pi_mainnet_ledgers where closed_at < now\(\) - interval '2 hours'/i);
  assert.match(retention, /pi_mainnet_analysis_snapshots where created_at < now\(\) - interval '7 days'/i);
});

test('Vercel public API uses the publishable key, not the elevated secret', async () => {
  const route = await load('app/api/pi/mainnet-intelligence/route.ts');
  assert.match(route, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(route, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(route, /getSupabaseServerKeyKind/);
  assert.match(route, /publishable_key/);
  assert.match(route, /legacy_anon_jwt/);
  assert.doesNotMatch(route, /SUPABASE_SECRET_KEY/);
  assert.doesNotMatch(route, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('Command Center contains the Pi Mainnet activity panel and its rolling sample labels', async () => {
  const page = await load('app/portals/command-center/page.tsx');
  const panel = await load('components/observatory/PiMainnetActivityPanel.tsx');
  assert.match(page, /<PiMainnetActivityPanel locale=\{locale\} \/>/);
  assert.match(page, /PiMainnetActivityPanel/);
  assert.match(panel, /InIndexedSet2h/);
  assert.match(panel, /rolling two-hour sample/i);
  assert.match(panel, /لا تكشف وحدها هوية صاحب الحساب/);
});

test('Supabase function configuration declares the indexer auth contract', async () => {
  const config = await load('supabase/config.toml');
  assert.match(config, /\[functions\.pi-mainnet-indexer\]/);
  assert.match(config, /\[functions\.pi-mainnet-indexer\]\s*verify_jwt = false/);
});
