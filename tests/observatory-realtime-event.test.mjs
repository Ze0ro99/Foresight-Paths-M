import test from 'node:test';
import assert from 'node:assert/strict';
import { createObservatoryEventGate, validateObservatoryBroadcastEvent } from '../lib/observatory/realtime-event.mjs';

const now = Date.parse('2026-12-19T12:00:00.000Z');
function event(overrides = {}) {
  return {
    schema_version: 1,
    event_id: 'b1111111-1111-4111-8111-111111111111',
    source_id: 'mainnet:news_items',
    event_type: 'observatory.dataset.changed',
    observed_at: new Date(now - 1000).toISOString(),
    source_timestamp: new Date(now - 5000).toISOString(),
    ingested_at: new Date(now - 900).toISOString(),
    sequence: '41',
    payload: { dataset: 'news', changed_count: 4 },
    ...overrides,
  };
}

test('accepts the sanitized news dataset envelope and normalizes it', () => {
  const result = validateObservatoryBroadcastEvent(event(), { now });
  assert.equal(result?.dataset, 'news');
  assert.equal(result?.changedCount, 4);
  assert.equal(result?.sourceId, 'mainnet:news_items');
  assert.equal(result?.sequence, '41');
});

test('accepts the ledger-sequence field only for the indexed public Pi chain dataset', () => {
  const result = validateObservatoryBroadcastEvent(event({
    event_id: 'b2222222-2222-4222-8222-222222222222',
    source_id: 'mainnet:pi_chain_operations',
    payload: { dataset: 'pi-chain-operations', changed_count: 9, max_ledger_sequence: '987654' },
  }), { now });
  assert.equal(result?.maxLedgerSequence, '987654');
  assert.equal(validateObservatoryBroadcastEvent(event({ payload: { dataset: 'news', changed_count: 1, amount: '1.5' } }), { now }), null);
});

test('rejects unsupported sources, user/payment fields and oversized envelopes', () => {
  assert.equal(validateObservatoryBroadcastEvent(event({ source_id: 'mainnet:user_wallets' }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ payload: { dataset: 'news', changed_count: 1, owner_pi_uid: 'pi-user' } }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ payload: { dataset: 'news', changed_count: 1, receipt: 'private' } }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ padding: 'x'.repeat(5000) }), { now }), null);
});

test('rejects stale, future, malformed and non-monotonic events', () => {
  assert.equal(validateObservatoryBroadcastEvent(event({ observed_at: new Date(now - 200_000).toISOString() }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ observed_at: new Date(now + 60_000).toISOString() }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ sequence: 'not-a-sequence' }), { now }), null);
  assert.equal(validateObservatoryBroadcastEvent(event({ ingested_at: new Date(now - 10_000).toISOString() }), { now }), null);
});

test('deduplicates event ids and rejects older events per source', () => {
  const gate = createObservatoryEventGate({ maxAgeMs: 300_000 });
  const first = event();
  assert.equal(gate.accept(first, now)?.sequence, '41');
  assert.equal(gate.accept(first, now), null);
  const older = event({ event_id: 'b3333333-3333-4333-8333-333333333333', sequence: '40' });
  assert.equal(gate.accept(older, now), null);
  const newer = event({ event_id: 'b4444444-4444-4444-8444-444444444444', sequence: '42' });
  assert.equal(gate.accept(newer, now)?.sequence, '42');
});
