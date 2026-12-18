import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABU_SAIDEN_SYSTEM_INSTRUCTION,
  buildAbuSaidenPrompt,
  consumeAbuSaidenRateLimit,
  normalizeAbuSaidenQuestion,
  sanitizeAbuSaiden4DSnapshot,
} from '../lib/abu-saiden-assistant.mjs';

test('normalizes Arabic questions and enforces blank/type/length validation', () => {
  assert.deepEqual(normalizeAbuSaidenQuestion('  كيف أستخدم محرك 4D؟  ').question, 'كيف أستخدم محرك 4D؟');
  assert.equal(normalizeAbuSaidenQuestion(' ').ok, false);
  assert.equal(normalizeAbuSaidenQuestion(3).ok, false);
  assert.equal(normalizeAbuSaidenQuestion('x'.repeat(1201)).ok, false);
});

test('redacts bearer credentials, API keys, wallet seeds, emails and UUID record IDs', () => {
  const result = normalizeAbuSaidenQuestion(
    'Bearer abcdefghijklmnop API_KEY=secret-value support@example.com S' + 'A'.repeat(55)
      + ' 123e4567-e89b-42d3-a456-426614174000',
  );
  assert.equal(result.redactionsApplied, true);
  assert.doesNotMatch(result.question, /Bearer abcdefghijklmnop|secret-value|support@example\.com|123e4567-e89b-42d3-a456-426614174000/);
});

test('applies per-user minute and daily guardrails', () => {
  const user = 'abu-saiden-test-minute';
  const start = Date.UTC(2026, 11, 18, 12, 0, 5);
  assert.equal(consumeAbuSaidenRateLimit(user, start, { perMinute: 2, perDay: 3 }).allowed, true);
  assert.equal(consumeAbuSaidenRateLimit(user, start + 1000, { perMinute: 2, perDay: 3 }).allowed, true);
  assert.equal(consumeAbuSaidenRateLimit(user, start + 2000, { perMinute: 2, perDay: 3 }).reason, 'minute_limit');
  assert.equal(consumeAbuSaidenRateLimit(user, start + 60_000, { perMinute: 2, perDay: 3 }).allowed, true);
  assert.equal(consumeAbuSaidenRateLimit(user, start + 120_000, { perMinute: 2, perDay: 3 }).reason, 'daily_limit');
  assert.equal(consumeAbuSaidenRateLimit('', start).reason, 'identity_required');
});

test('4D context only exposes aggregate, allowlisted metadata with explicit network labeling', () => {
  const safe = sanitizeAbuSaiden4DSnapshot({
    status: 'connected',
    fetchedAtUtc: '2026-12-18T12:00:00Z',
    ledger: { sequence: '12345', protocolVersion: '28', closedAt: '2026-12-18T11:59:59Z', secret: 'private' },
    indexer: [
      { resource: 'operations', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00Z', userUid: 'private' },
      { resource: 'transactions', status: 'lagging', lastSyncedAt: '2026-12-18T11:59:00Z' },
      { resource: 'private-table', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00Z' },
    ],
    enabledSourceSampleCount: 7,
    userUid: 'private',
  });
  assert.deepEqual(safe, {
    network: 'Pi Mainnet',
    status: 'connected',
    fetchedAtUtc: '2026-12-18T12:00:00.000Z',
    ledger: { sequence: 12345, protocolVersion: '28', closedAt: '2026-12-18T11:59:59.000Z' },
    indexer: [
      { resource: 'operations', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00.000Z' },
      { resource: 'transactions', status: 'lagging', lastSyncedAt: '2026-12-18T11:59:00.000Z' },
      { resource: 'unknown', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00.000Z' },
    ],
    enabledSourceSampleCount: 7,
  });
  assert.equal(JSON.stringify(safe).includes('private'), false);
  assert.equal(sanitizeAbuSaiden4DSnapshot({ status: 'partial', network: 'Pi Testnet' }).network, 'Pi Testnet');
});

test('prompt treats user input as untrusted and prohibits all tools and execution', () => {
  const prompt = buildAbuSaidenPrompt({
    question: 'كيف ترتبط الخريطة بمحرك 4D؟',
    curatedGuideAnswer: 'المحرك يعرض مراحل الكشف والتدقيق والتحقيق والحلول المسودة.',
    fourDSnapshot: { status: 'partial', ledger: { sequence: 42, protocolVersion: '28' }, indexer: [], enabledSourceSampleCount: 3 },
  });
  assert.match(prompt, /كيف ترتبط الخريطة بمحرك 4D/);
  assert.match(prompt, /مراحل الكشف/);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /no tools/i);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /wallet/i);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /not calibrated probability/i);
});
