import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHorizonPageUrl,
  normalizeLedger,
  normalizeOperation,
  normalizeTransaction,
  parsePagingToken,
} from '../supabase/functions/pi-mainnet-indexer/horizon.mjs';

test('builds only fixed Pi Mainnet Horizon resource URLs', () => {
  const url = new URL(buildHorizonPageUrl('operations', { cursor: '12345', order: 'asc', limit: 50 }));
  assert.equal(url.origin, 'https://api.mainnet.minepi.com');
  assert.equal(url.pathname, '/operations');
  assert.equal(url.searchParams.get('cursor'), '12345');
  assert.equal(url.searchParams.get('order'), 'asc');
  assert.equal(url.searchParams.get('limit'), '50');
  assert.throws(() => buildHorizonPageUrl('accounts/GA123'), /Unsupported Horizon resource/);
  assert.throws(() => buildHorizonPageUrl('operations', { cursor: 'https://evil.test' }), /Invalid Horizon cursor/);
});

test('normalizes public ledger records without raw header XDR', () => {
  const row = normalizeLedger({
    sequence: 30149459,
    hash: 'a'.repeat(64),
    prev_hash: 'b'.repeat(64),
    closed_at: '2026-12-07T21:56:49Z',
    successful_transaction_count: 1,
    failed_transaction_count: 0,
    operation_count: 1,
    total_coins: '100000000000.0000000',
    fee_pool: '12.1234567',
    base_fee_in_stroops: 100000,
    protocol_version: 28,
    header_xdr: 'must-not-be-copied',
  });
  assert.equal(row.sequence, 30149459);
  assert.equal(row.protocol_version, 28);
  assert.equal(Object.hasOwn(row, 'header_xdr'), false);
});

test('normalizes confirmed public payment operations with exact decimal strings', () => {
  const row = normalizeOperation({
    id: '129490940397096961',
    paging_token: '129490940397096961',
    transaction_hash: 'c'.repeat(64),
    transaction_successful: true,
    source_account: 'GCVBRWVNLCJKCKGHPEMEW2V5NARV5RZJYML5UEH3PEAMFGNM3UHVQ4HG',
    type: 'payment',
    type_i: 1,
    created_at: '2026-12-07T21:56:49Z',
    from: 'GCVBRWVNLCJKCKGHPEMEW2V5NARV5RZJYML5UEH3PEAMFGNM3UHVQ4HG',
    to: 'GBC6NRTTQLRCABQHIR5J4R4YDJWFWRAO4ZRQIM2SVI5GSIZ2HZ42RINW',
    asset_type: 'native',
    amount: '3000.0000000',
    envelope_xdr: 'must-not-be-copied',
  });
  assert.equal(row.amount, '3000.0000000');
  assert.equal(row.ledger_sequence, null);
  assert.equal(row.operation_type, 'payment');
  assert.equal(row.transaction_successful, true);
  assert.equal(Object.hasOwn(row, 'envelope_xdr'), false);
});

test('rejects incomplete or malformed Horizon objects and validates cursors', () => {
  assert.equal(normalizeTransaction({ hash: 'bad' }), null);
  assert.equal(normalizeOperation({ id: 'not-a-token' }), null);
  assert.equal(normalizeLedger({ sequence: -1 }), null);
  assert.equal(parsePagingToken('1.2'), null);
  assert.equal(parsePagingToken('999999999999999999999999999'), null);
  assert.equal(parsePagingToken('129490940397096961'), '129490940397096961');
});

test('normalizes transaction metadata and never copies transaction envelope data', () => {
  const row = normalizeTransaction({
    hash: 'd'.repeat(64),
    paging_token: '129490940397096960',
    ledger: 30149459,
    created_at: '2026-12-07T21:56:49Z',
    source_account: 'GCVBRWVNLCJKCKGHPEMEW2V5NARV5RZJYML5UEH3PEAMFGNM3UHVQ4HG',
    successful: true,
    fee_charged: '100000',
    operation_count: 1,
    envelope_xdr: 'must-not-be-copied',
    signatures: ['must-not-be-copied'],
  });
  assert.equal(row.fee_charged_stroops, '100000');
  assert.equal(row.successful, true);
  assert.equal(Object.hasOwn(row, 'envelope_xdr'), false);
  assert.equal(Object.hasOwn(row, 'signatures'), false);
});
