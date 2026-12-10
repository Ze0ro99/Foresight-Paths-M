import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../app/api/pi/mainnet-heartbeat/route.ts', import.meta.url), 'utf8');

test('Pi heartbeat endpoint returns aggregate index fields only', () => {
  assert.match(route, /pi_chain_network_overview\?select=latest_ledger_sequence,latest_ledger_closed_at,indexer_last_synced_at,healthy_resources,total_resources/);
  assert.match(route, /pi_chain_activity_windows\?select=window_key,operation_count,last_activity_at/);
  assert.match(route, /pi_chain_indexer_status\?select=resource,sync_status,last_synced_at/);
  assert.doesNotMatch(route, /pi_chain_recent_activity|source_account|from_account|to_account|transaction_hash/);
});

test('Pi heartbeat endpoint is read-only and uncached', () => {
  assert.match(route, /dynamic = 'force-dynamic'/);
  assert.match(route, /cache: 'no-store'/);
  assert.match(route, /Cache-Control': 'no-store'/);
  assert.doesNotMatch(route, /\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
});
