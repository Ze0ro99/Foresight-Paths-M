import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchD1WorkerProxyEvidence,
  formatD1StroopsAsPi,
  normalizeD1VerifiedChainActivity,
  normalizeD1WorkerActivityEnvelope,
  resolveD1EvidenceRows,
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
    },
  });
  const records = await fetchD1WorkerProxyEvidence({
    timeoutMs: 1800,
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return {
        ok: true,
        url: 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/mainnet-activity',
        headers: { get: () => String(Buffer.byteLength(body)) },
        text: async () => body,
      };
    },
  });
  assert.equal(records.length, 1);
  assert.equal(requestedUrl, 'https://foresight-paths-m.kamelkadah910.workers.dev/api/pi/mainnet-activity');
  assert.equal(requestedOptions.method, 'GET');
  assert.equal(requestedOptions.redirect, 'error');
  assert.equal(requestedOptions.cache, 'no-store');
  assert.deepEqual(Object.keys(requestedOptions.headers).sort(), ['Accept', 'Cache-Control']);
});


test('direct non-empty D1 evidence always wins over the Worker proxy', async () => {
  const directRows = [{ txid, amount_stroops: 1000 }];
  let proxyCalls = 0;
  const rows = await resolveD1EvidenceRows({
    directRows,
    useWorkerProxy: true,
    fetchProxy: async () => { proxyCalls += 1; return [{ txid: 'b'.repeat(64) }]; },
  });
  assert.equal(rows, directRows);
  assert.equal(proxyCalls, 0);
});

test('an empty direct D1 binding on Vercel falls back to verified Worker evidence', async () => {
  const fallbackRows = [{ txid, amount_stroops: 1000 }];
  let proxyCalls = 0;
  const rows = await resolveD1EvidenceRows({
    directRows: [],
    useWorkerProxy: true,
    fetchProxy: async () => { proxyCalls += 1; return fallbackRows; },
  });
  assert.equal(rows, fallbackRows);
  assert.equal(proxyCalls, 1);
});

test('empty direct D1 evidence never calls the Worker outside the production gate', async () => {
  let proxyCalls = 0;
  const rows = await resolveD1EvidenceRows({
    directRows: [],
    useWorkerProxy: false,
    fetchProxy: async () => { proxyCalls += 1; return [{ txid }]; },
  });
  assert.deepEqual(rows, []);
  assert.equal(proxyCalls, 0);
});

test('Worker proxy failure preserves the empty direct D1 result without throwing', async () => {
  const rows = await resolveD1EvidenceRows({
    directRows: [],
    useWorkerProxy: true,
    fetchProxy: async () => { throw new Error('worker unavailable'); },
  });
  assert.deepEqual(rows, []);
});
