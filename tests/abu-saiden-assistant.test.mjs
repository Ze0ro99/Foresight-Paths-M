import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABU_SAIDEN_SYSTEM_INSTRUCTION,
  buildAbuSaidenPrompt,
  buildAbuSaidenLocal4DSnapshotAnswer,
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

test('4D snapshot preserves only bounded allowlisted aggregate metadata', () => {
  const safe = sanitizeAbuSaiden4DSnapshot({
    schema: 'untrusted-schema',
    status: 'connected',
    network: 'Pi Mainnet',
    fetchedAtUtc: '2026-12-18T12:00:00Z',
    ledger: {
      sequence: '12345',
      protocolVersion: '28',
      closedAt: '2026-12-18T11:59:59Z',
      successfulTransactions: '420',
      failedTransactions: 2,
      secret: 'private',
    },
    indexer: [
      { resource: 'operations', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00Z', lastRecordCount: '120', initialWindowSeeded: true, userUid: 'private' },
      { resource: 'transactions', status: 'lagging', lastSyncedAt: '2026-12-18T11:59:00Z', lastRecordCount: 'invalid', initialWindowSeeded: false },
      { resource: 'private-table', status: 'healthy', lastSyncedAt: '2026-12-18T12:00:00Z' },
    ],
    enabledSourceSampleCount: 7,
    userUid: 'private',
  });
  assert.deepEqual(safe, {
    schema: 'foresight.neural4d.snapshot.v1',
    network: 'Pi Mainnet',
    status: 'connected',
    fetchedAtUtc: '2026-12-18T12:00:00.000Z',
    ledger: {
      sequence: 12345,
      protocolVersion: '28',
      closedAt: '2026-12-18T11:59:59.000Z',
      successfulTransactions: 420,
      failedTransactions: 2,
    },
    indexer: [
      {
        resource: 'operations',
        status: 'healthy',
        lastSyncedAt: '2026-12-18T12:00:00.000Z',
        lastRecordCount: 120,
        initialWindowSeeded: true,
      },
      {
        resource: 'transactions',
        status: 'lagging',
        lastSyncedAt: '2026-12-18T11:59:00.000Z',
        lastRecordCount: null,
        initialWindowSeeded: false,
      },
      {
        resource: 'unknown',
        status: 'healthy',
        lastSyncedAt: '2026-12-18T12:00:00.000Z',
        lastRecordCount: null,
        initialWindowSeeded: null,
      },
    ],
    enabledSourceSampleCount: 7,
  });
  assert.equal(JSON.stringify(safe).includes('private'), false);
  assert.equal(sanitizeAbuSaiden4DSnapshot({ status: 'partial', network: 'Pi Testnet' }).network, 'Pi Testnet');
  assert.equal(sanitizeAbuSaiden4DSnapshot({ status: 'connected', network: 'untrusted' }).network, 'unavailable');
  assert.equal(sanitizeAbuSaiden4DSnapshot({ status: 'connected', network: 'Pi Mainnet', enabledSourceSampleCount: 31 }).enabledSourceSampleCount, null);
});

test('prompt contains the Neural 4D schema and treats supplied context as untrusted reference data', () => {
  const prompt = buildAbuSaidenPrompt({
    question: 'كيف ترتبط الخريطة بمحرك 4D؟',
    curatedGuideAnswer: 'المحرك يعرض مراحل الكشف والتدقيق والتحقيق والحلول المسودة.',
    fourDSnapshot: {
      status: 'partial',
      network: 'Pi Testnet',
      ledger: { sequence: 42, protocolVersion: '28' },
      indexer: [],
      enabledSourceSampleCount: 3,
    },
  });
  assert.match(prompt, /كيف ترتبط الخريطة بمحرك 4D/);
  assert.match(prompt, /مراحل الكشف/);
  assert.match(prompt, /foresight\.neural4d\.snapshot\.v1/);
  assert.match(prompt, /Pi Testnet/);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /no tools/i);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /wallet/i);
  assert.match(ABU_SAIDEN_SYSTEM_INSTRUCTION, /not calibrated probability/i);
});


test('local 4D handoff summarizes only sanitized aggregate data without model inference', () => {
  const answer = buildAbuSaidenLocal4DSnapshotAnswer({
    curatedGuideAnswer: 'إليك شرح المرصد.',
    locale: 'ar',
    fourDSnapshot: {
      status: 'connected',
      network: 'Pi Testnet',
      fetchedAtUtc: '2026-12-19T02:00:00Z',
      ledger: {
        sequence: 1234,
        protocolVersion: '28',
        closedAt: '2026-12-19T01:59:59Z',
        successfulTransactions: 42,
        failedTransactions: 2,
      },
      indexer: [
        { resource: 'operations', status: 'healthy', lastSyncedAt: '2026-12-19T02:00:00Z', lastRecordCount: 99, initialWindowSeeded: true },
        { resource: 'transactions', status: 'lagging', lastSyncedAt: null, lastRecordCount: null, initialWindowSeeded: false },
      ],
      enabledSourceSampleCount: 4,
      uid: 'private-user-id',
      secret: 'must-not-appear',
    },
  });
  assert.match(answer, /Pi Testnet/);
  assert.match(answer, /1234/);
  assert.match(answer, /42/);
  assert.match(answer, /العمليات/);
  assert.match(answer, /عينة محدودة حتى 30/);
  assert.match(answer, /القيمة غير المتاحة ليست صفرًا/);
  assert.doesNotMatch(answer, /private-user-id|must-not-appear/);
});

test('unavailable local 4D fields are never represented as zero', () => {
  const answer = buildAbuSaidenLocal4DSnapshotAnswer({
    curatedGuideAnswer: '',
    locale: 'en',
    fourDSnapshot: { status: 'unavailable', network: 'Pi Mainnet', ledger: {}, indexer: [], enabledSourceSampleCount: null },
  });
  assert.match(answer, /Snapshot status: unavailable/);
  assert.match(answer, /Unavailable values are not zero/);
  assert.doesNotMatch(answer, /Latest ledger sequence: 0|Successful transactions: 0/);
});
