import test from 'node:test';
import assert from 'node:assert/strict';
import {
  D1_DIRECT_READ_TIMEOUT_MS,
  D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS,
  fetchD1WorkerProxyEvidence,
  resolveWithin,
  formatD1StroopsAsPi,
  normalizeD1VerifiedChainActivity,
  normalizeD1WorkerActivityEnvelope,
  normalizeD1WorkerIndexerHeartbeatEnvelope,
  normalizeD1WorkerIndexerStatus,
} from '../lib/pi-mainnet-d1-fallback.mjs';

const txid = 'a'.repeat(64);
const record = {
  txid,
  operation_id: '130308474536992769',
  ledger_seq: 30339806,
  source_account: 'G' + 'A'.repeat(55),
  destination_account: 'G' + 'B'.repeat(55),
  amount_stroops: 1000,
  fee_stroops: 100000,
  created_at: '2026-12-18T22:19:04.000Z',
  provider: 'pi_horizon_mainnet',
  network: 'Pi Network',
  verification_reference: 'https://api.mainnet.minepi.com/transactions/' + txid,
  evidence_sha256: 'b'.repeat(64),
  verified_at: '2026-12-21T13:40:00.000Z',
};

test('stroops formatting uses exact integer arithmetic', () => {
  assert.equal(formatD1StroopsAsPi(1000), '0.0001000');
  assert.equal(formatD1StroopsAsPi(10_000_000), '1.0000000');
  assert.equal(formatD1StroopsAsPi('25000000'), '2.5000000');
  assert.equal(formatD1StroopsAsPi(-1), null);
  assert.equal(formatD1StroopsAsPi('1.5'), null);
});

test('D1 indexer heartbeat is normalized without conflating it with Supabase chain sync', () => {
  const status = normalizeD1WorkerIndexerStatus({
    last_attempted_at: '2026-12-27T11:00:07.276Z',
    last_successful_at: '2026-12-27T11:00:07.276Z',
    last_status: 'healthy',
    last_records_scanned: 0,
    last_records_verified: 0,
    last_ledger_sequence: 30339806,
    last_error_code: null,
  });
  assert.deepEqual(status, {
    status: 'healthy',
    lastAttemptedAtUtc: '2026-12-27T11:00:07.276Z',
    lastSuccessfulAtUtc: '2026-12-27T11:00:07.276Z',
    recordsScanned: 0,
    recordsVerified: 0,
    lastLedgerSequence: 30339806,
    lastErrorCode: null,
  });
  assert.equal(normalizeD1WorkerIndexerStatus({ last_status: 'healthy', last_records_scanned: -1 }), null);
  assert.equal(normalizeD1WorkerIndexerStatus({ last_status: 'healthy', last_error_code: 'secret text' }), null);
  assert.equal(normalizeD1WorkerIndexerStatus({ last_status: 'unknown', last_records_scanned: 0, last_records_verified: 0, last_ledger_sequence: 1 }), null);
  assert.deepEqual(normalizeD1WorkerIndexerStatus(status), status);
  assert.equal(normalizeD1WorkerIndexerStatus({ ...status, recordsScanned: -1 }), null);
});

test('verified Horizon D1 evidence maps to activity with no identity or entitlement claim', () => {
  const activity = normalizeD1VerifiedChainActivity(record);
  assert.equal(activity.amount, '0.0001000');
  assert.equal(activity.transaction_hash, txid);
  assert.equal(activity.operation_type, 'payment');
  assert.equal(activity.transaction_successful, true);
  assert.equal(activity.evidence_provider, 'pi_horizon_mainnet');
  assert.equal(activity.pioneer_uid_mapped, false);
  assert.equal(activity.entitlement_verified, false);
  assert.equal(activity.is_self_transfer, false);
});

test('self transfers are retained but explicitly classified', () => {
  const self = normalizeD1VerifiedChainActivity({
    ...record,
    destination_account: record.source_account,
  });
  assert.equal(self.is_self_transfer, true);
  assert.equal(self.entitlement_verified, false);
});

test('untrusted or malformed chain evidence is rejected', () => {
  assert.equal(normalizeD1VerifiedChainActivity(null), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, provider: 'unknown' }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, network: 'Pi Testnet' }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, verification_reference: 'https://evil.example/tx/' + txid }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, evidence_sha256: 'short' }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, amount_stroops: -1 }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, source_account: 'not-an-account' }), null);
  assert.equal(normalizeD1VerifiedChainActivity({ ...record, txid: 'bad' }), null);
});


test('Vercel Worker evidence proxy returns only explicitly verified Pi Mainnet records', () => {
  const publicRow = {
    id: 'pi-horizon:' + record.operation_id,
    transaction_hash: txid,
    ledger_sequence: record.ledger_seq,
    operation_type: 'payment',
    created_at: record.created_at,
    transaction_successful: true,
    source_account: record.source_account,
    from_account: record.source_account,
    to_account: record.destination_account,
    asset_type: 'native',
    asset_code: null,
    amount: '0.0001000',
    fee_charged_stroops: record.fee_stroops,
    data_source: 'cloudflare_d1_horizon_verified_evidence',
    evidence_provider: 'pi_horizon_mainnet',
    evidence_reference: record.verification_reference,
    evidence_sha256: record.evidence_sha256,
    evidence_verified_at: record.verified_at,
    pioneer_uid_mapped: false,
    entitlement_verified: false,
  };
  const envelope = {
    status: 'partial',
    network: 'Pi Mainnet',
    source: 'Pi Mainnet indexed ledger with Cloudflare D1 Horizon evidence fallback',
    data: { chainEvidence: [publicRow] },
    chainEvidence: {
      source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
      recordCount: 1,
      fallbackRecordsAdded: 1,
      pioneerUidMapped: false,
      subscriptionEntitlementVerified: false,
    },
  };
  const converted = normalizeD1WorkerActivityEnvelope(envelope);
  assert.equal(converted.length, 1);
  assert.equal(converted[0].txid, txid);
  assert.equal(converted[0].amount_stroops, 1000);
  assert.equal(normalizeD1VerifiedChainActivity(converted[0]).entitlement_verified, false);
});

test('Vercel Worker evidence proxy rejects incorrect provenance and entitlement claims', () => {
  const validRow = {
    id: 'pi-horizon:' + record.operation_id,
    transaction_hash: txid,
    ledger_sequence: record.ledger_seq,
    operation_type: 'payment',
    created_at: record.created_at,
    transaction_successful: true,
    source_account: record.source_account,
    from_account: record.source_account,
    to_account: record.destination_account,
    asset_type: 'native',
    amount: '0.0001000',
    fee_charged_stroops: record.fee_stroops,
    data_source: 'cloudflare_d1_horizon_verified_evidence',
    evidence_provider: 'pi_horizon_mainnet',
    evidence_reference: record.verification_reference,
    evidence_sha256: record.evidence_sha256,
    evidence_verified_at: record.verified_at,
    pioneer_uid_mapped: false,
    entitlement_verified: false,
  };
  const envelope = {
    status: 'partial',
    network: 'Pi Mainnet',
    source: 'Pi Mainnet indexed ledger with Cloudflare D1 Horizon evidence fallback',
    data: { chainEvidence: [validRow] },
    chainEvidence: {
      source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
      recordCount: 1,
      fallbackRecordsAdded: 1,
      pioneerUidMapped: false,
      subscriptionEntitlementVerified: false,
    },
  };
  assert.equal(normalizeD1WorkerActivityEnvelope({
    ...envelope,
    chainEvidence: { ...envelope.chainEvidence, pioneerUidMapped: true },
  }).length, 0);
  assert.equal(normalizeD1WorkerActivityEnvelope({
    ...envelope,
    chainEvidence: { ...envelope.chainEvidence, subscriptionEntitlementVerified: true },
  }).length, 0);
  assert.equal(normalizeD1WorkerActivityEnvelope({
    ...envelope,
    data: { chainEvidence: [{ ...validRow, data_source: 'unverified' }] },
  }).length, 0);
  assert.equal(normalizeD1WorkerActivityEnvelope({
    ...envelope,
    data: { chainEvidence: [{ ...validRow, amount: '0.00010001' }] },
  }).length, 0);
  assert.equal(normalizeD1WorkerActivityEnvelope({
    ...envelope,
    chainEvidence: { ...envelope.chainEvidence, recordCount: 2 },
  }).length, 0);
});

test('Vercel Worker proxy uses a bounded, credential-free read-only GET', async () => {
  let requestedUrl = '';
  let requestedOptions;
  let diagnostic = null;
  const body = JSON.stringify({
    status: 'partial',
    network: 'Pi Mainnet',
    source: 'Pi Mainnet indexed ledger with Cloudflare D1 Horizon evidence fallback',
    data: { chainEvidence: [{
      id: 'pi-horizon:' + record.operation_id,
      transaction_hash: txid,
      ledger_sequence: record.ledger_seq,
      operation_type: 'payment',
      created_at: record.created_at,
      transaction_successful: true,
      source_account: record.source_account,
      from_account: record.source_account,
      to_account: record.destination_account,
      asset_type: 'native',
      amount: '0.0001000',
      fee_charged_stroops: record.fee_stroops,
      data_source: 'cloudflare_d1_horizon_verified_evidence',
      evidence_provider: 'pi_horizon_mainnet',
      evidence_reference: record.verification_reference,
      evidence_sha256: record.evidence_sha256,
      evidence_verified_at: record.verified_at,
      pioneer_uid_mapped: false,
      entitlement_verified: false,
    }] },
    chainEvidence: {
      source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
      recordCount: 1,
      pioneerUidMapped: false,
      subscriptionEntitlementVerified: false,
      indexerStatus: {
        last_attempted_at: '2026-12-27T11:00:07.276Z',
        last_successful_at: '2026-12-27T11:00:07.276Z',
        last_status: 'healthy',
        last_records_scanned: 0,
        last_records_verified: 0,
        last_ledger_sequence: 30339806,
        last_error_code: null,
      },
    },
  });
  const records = await fetchD1WorkerProxyEvidence({
    timeoutMs: 1800,
    onDiagnostic: (value) => { diagnostic = value; },
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return {
        ok: true,
        status: 200,
        url: 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/verified-chain-evidence',
        headers: { get: () => String(Buffer.byteLength(body)) },
        text: async () => body,
      };
    },
  });
  assert.equal(records.length, 1);
  assert.deepEqual(diagnostic, {
    code: 'accepted',
    httpStatus: 200,
    candidateRows: 1,
    reportedRecordCount: 1,
    acceptedRows: 1,
    indexerStatus: {
      status: 'healthy',
      lastAttemptedAtUtc: '2026-12-27T11:00:07.276Z',
      lastSuccessfulAtUtc: '2026-12-27T11:00:07.276Z',
      recordsScanned: 0,
      recordsVerified: 0,
      lastLedgerSequence: 30339806,
      lastErrorCode: null,
    },
  });
  assert.equal(requestedUrl, 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/verified-chain-evidence');
  assert.equal(requestedOptions.method, 'GET');
  assert.equal(requestedOptions.redirect, 'error');
  assert.equal(requestedOptions.cache, 'no-store');
  assert.deepEqual(Object.keys(requestedOptions.headers).sort(), ['Accept', 'Cache-Control']);
});

test('Vercel Worker proxy reports sanitized HTTP and timeout diagnostics', async () => {
  let diagnostic = null;
  const rejected = await fetchD1WorkerProxyEvidence({
    fetchImpl: async () => ({ ok: false, status: 503 }),
    onDiagnostic: (value) => { diagnostic = value; },
  });
  assert.deepEqual(rejected, []);
  assert.deepEqual(diagnostic, { code: 'http_error', httpStatus: 503 });

  diagnostic = null;
  const timeout = new Error('private request detail must not be emitted');
  timeout.name = 'TimeoutError';
  const timedOut = await fetchD1WorkerProxyEvidence({
    fetchImpl: async () => { throw timeout; },
    onDiagnostic: (value) => { diagnostic = value; },
  });
  assert.deepEqual(timedOut, []);
  assert.deepEqual(diagnostic, { code: 'timeout', errorName: 'TimeoutError' });
  assert.equal(JSON.stringify(diagnostic).includes('private request detail'), false);
});


test('Worker proxy default timeout covers the bounded seven-second upstream read budget', () => {
  assert.equal(D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS, 5000);
});


test('direct D1 runtime-context reads have a bounded wait deadline', async () => {
  assert.equal(D1_DIRECT_READ_TIMEOUT_MS, 2500);
  const stalledRead = new Promise(() => {});
  const fallback = await resolveWithin(stalledRead, 10, { bindingAvailable: false, rows: [] });
  assert.deepEqual(fallback, { bindingAvailable: false, rows: [] });
});

test('bounded D1 helper returns immediate values and preserves read errors', async () => {
  assert.deepEqual(
    await resolveWithin(Promise.resolve({ bindingAvailable: true, rows: [] }), 100, null),
    { bindingAvailable: true, rows: [] },
  );
  await assert.rejects(
    resolveWithin(Promise.reject(new Error('D1 runtime read failed')), 100, null),
    /D1 runtime read failed/,
  );
});


const emptyEvidenceHeartbeat = {
  status: 'unavailable',
  network: 'Pi Mainnet',
  source: 'Cloudflare D1 verified chain evidence',
  chainEvidence: {
    source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
    recordCount: 0,
    pioneerUidMapped: false,
    subscriptionEntitlementVerified: false,
    indexerStatus: {
      last_attempted_at: '2026-12-27T16:30:07.276Z',
      last_successful_at: '2026-12-27T16:30:07.276Z',
      last_status: 'healthy',
      last_records_scanned: 0,
      last_records_verified: 0,
      last_ledger_sequence: 30339806,
      last_error_code: null,
    },
  },
};

test('empty-evidence Worker response preserves only a validated operational heartbeat', () => {
  assert.deepEqual(normalizeD1WorkerIndexerHeartbeatEnvelope(emptyEvidenceHeartbeat), {
    status: 'healthy',
    lastAttemptedAtUtc: '2026-12-27T16:30:07.276Z',
    lastSuccessfulAtUtc: '2026-12-27T16:30:07.276Z',
    recordsScanned: 0,
    recordsVerified: 0,
    lastLedgerSequence: 30339806,
    lastErrorCode: null,
  });
  assert.equal(normalizeD1WorkerIndexerHeartbeatEnvelope({
    ...emptyEvidenceHeartbeat,
    chainEvidence: { ...emptyEvidenceHeartbeat.chainEvidence, recordCount: 1 },
  }), null);
  assert.equal(normalizeD1WorkerIndexerHeartbeatEnvelope({
    ...emptyEvidenceHeartbeat,
    chainEvidence: { ...emptyEvidenceHeartbeat.chainEvidence, subscriptionEntitlementVerified: true },
  }), null);
  assert.equal(normalizeD1WorkerIndexerHeartbeatEnvelope({
    ...emptyEvidenceHeartbeat,
    network: 'Pi Testnet',
  }), null);
  assert.equal(normalizeD1WorkerIndexerHeartbeatEnvelope({
    ...emptyEvidenceHeartbeat,
    data: { chainEvidence: [] },
  }), null);
});

test('Vercel Worker proxy accepts the bounded 503 heartbeat but adds no chain evidence', async () => {
  let diagnostic = null;
  const body = JSON.stringify(emptyEvidenceHeartbeat);
  const rows = await fetchD1WorkerProxyEvidence({
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      url: 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/verified-chain-evidence',
      headers: { get: () => String(Buffer.byteLength(body)) },
      text: async () => body,
    }),
    onDiagnostic: (value) => { diagnostic = value; },
  });
  assert.deepEqual(rows, []);
  assert.deepEqual(diagnostic, {
    code: 'heartbeat_only',
    httpStatus: 503,
    candidateRows: 0,
    reportedRecordCount: 0,
    acceptedRows: 0,
    indexerStatus: {
      status: 'healthy',
      lastAttemptedAtUtc: '2026-12-27T16:30:07.276Z',
      lastSuccessfulAtUtc: '2026-12-27T16:30:07.276Z',
      recordsScanned: 0,
      recordsVerified: 0,
      lastLedgerSequence: 30339806,
      lastErrorCode: null,
    },
  });
});

test('Vercel Worker proxy rejects an untrusted 503 heartbeat envelope', async () => {
  let diagnostic = null;
  const body = JSON.stringify({
    ...emptyEvidenceHeartbeat,
    chainEvidence: {
      ...emptyEvidenceHeartbeat.chainEvidence,
      pioneerUidMapped: true,
    },
  });
  const rows = await fetchD1WorkerProxyEvidence({
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      url: 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/verified-chain-evidence',
      headers: { get: () => String(Buffer.byteLength(body)) },
      text: async () => body,
    }),
    onDiagnostic: (value) => { diagnostic = value; },
  });
  assert.deepEqual(rows, []);
  assert.deepEqual(diagnostic, {
    code: 'invalid_unavailable_envelope',
    httpStatus: 503,
    candidateRows: 0,
    reportedRecordCount: 0,
    acceptedRows: 0,
  });
});
