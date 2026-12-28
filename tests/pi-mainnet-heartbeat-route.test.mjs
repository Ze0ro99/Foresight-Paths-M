import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { derivePiLedgerPulse, normalizePiMainnetHeartbeat } from '../lib/obsidian/pi-mainnet-heartbeat.mjs';

const route = readFileSync(new URL('../app/api/pi/mainnet-heartbeat/route.ts', import.meta.url), 'utf8');

test('Pi 4D heartbeat reads only the latest public Mainnet Horizon ledger directly', () => {
  assert.match(route, /https:\/\/api\.mainnet\.minepi\.com\/ledgers\?order=desc&limit=1/);
  assert.match(route, /payload\._embedded\.records/);
  assert.match(route, /sourceMode: 'direct-horizon'/);
  assert.match(route, /latest_ledger_sequence: ledger\.sequence/);
  assert.match(route, /protocol_version: ledger\.protocolVersion/);
  assert.doesNotMatch(route, /NEXT_PUBLIC_SUPABASE|SUPABASE_|pi_chain_ledgers|pi_chain_indexer_status|service_role/);
  assert.doesNotMatch(route, /pi_chain_network_overview|pi_chain_activity_windows|pi_chain_recent_activity|pi_chain_operations|transaction_hash|from_account|to_account/);
});

test('Pi Mainnet Horizon heartbeat is read-only, narrowly cached and time-bounded', () => {
  assert.match(route, /dynamic = 'force-dynamic'/);
  assert.match(route, /next: \{ revalidate: CDN_CACHE_SECONDS \}/);
  assert.match(route, /Cache-Control/);
  assert.match(route, /s-maxage=/);
  assert.match(route, /AbortSignal\.timeout\(HORIZON_TIMEOUT_MS\)/);
  assert.match(route, /limit=1/);
  assert.doesNotMatch(route, /\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
});

test('direct Horizon samples are live without requiring local indexer rows', () => {
  const sampledAt = '2026-12-28T19:00:00.000Z';
  const heartbeat = normalizePiMainnetHeartbeat({
    status: 'connected',
    network: 'Pi Mainnet',
    source: 'Pi Mainnet Horizon direct read-only ledger',
    sourceMode: 'direct-horizon',
    data: {
      overview: [{
        latest_ledger_sequence: 30_000_000,
        latest_ledger_closed_at: '2026-12-28T18:59:55.000Z',
        protocol_version: 28,
      }],
      windows: [],
      indexer: [],
    },
    fetchedAtUtc: sampledAt,
  }, Date.parse(sampledAt));

  assert.equal(heartbeat.status, 'live');
  assert.equal(heartbeat.sourceMode, 'direct-horizon');
  assert.equal(heartbeat.ledgerSequence, 30_000_000);
  assert.equal(heartbeat.indexerSyncedAt, null);
  assert.equal(heartbeat.sourceSampledAtUtc, sampledAt);
});

test('direct Horizon samples produce a measured ledger interval from bounded fresh samples', () => {
  const make = (sequence, sampledAt, closedAt) => normalizePiMainnetHeartbeat({
    status: 'connected',
    sourceMode: 'direct-horizon',
    data: {
      overview: [{
        latest_ledger_sequence: sequence,
        latest_ledger_closed_at: closedAt,
        protocol_version: 28,
      }],
      windows: [],
      indexer: [],
    },
    fetchedAtUtc: sampledAt,
  }, Date.parse(sampledAt));

  const first = make(30_000_000, '2026-12-28T19:00:00.000Z', '2026-12-28T18:59:55.000Z');
  const second = make(30_000_018, '2026-12-28T19:01:30.000Z', '2026-12-28T19:01:25.000Z');
  const pulse = derivePiLedgerPulse(first, second);
  assert.ok(pulse);
  assert.equal(pulse.ledgerIntervalMs, 5000);
  assert.equal(pulse.pulseMode, 'pi-mainnet-measured');
});
