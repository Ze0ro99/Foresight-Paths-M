import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatD1StroopsAsPi,
  normalizeD1VerifiedChainActivity,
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
