import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildPiPublicWalletPaymentsUrl,
  extractPiPublicWalletNextCursor,
  isPiAccountAddress,
  normalizePiPublicIncomingPayment,
  parsePiWalletActivityCursor,
} from '../lib/pi-public-wallet-activity.mjs';

const WALLET = 'G' + 'A'.repeat(55);
const SENDER = 'G' + 'B'.repeat(55);
const HASH = 'a'.repeat(64);

function payment(overrides = {}) {
  return {
    id: '15209346778533953',
    type: 'payment',
    transaction_successful: true,
    transaction_hash: HASH,
    created_at: '2026-12-18T22:19:04Z',
    from: SENDER,
    to: WALLET,
    asset_type: 'native',
    amount: '0.0001000',
    memo: 'must-not-be-returned',
    envelope_xdr: 'must-not-be-returned',
    signatures: ['must-not-be-returned'],
    ...overrides,
  };
}

test('accepts only valid Pi account addresses and bounded numeric cursors', () => {
  assert.equal(isPiAccountAddress(WALLET), true);
  assert.equal(isPiAccountAddress('not-a-wallet'), false);
  assert.equal(parsePiWalletActivityCursor('15209346778533953'), '15209346778533953');
  assert.equal(parsePiWalletActivityCursor('1.5'), null);
  assert.equal(parsePiWalletActivityCursor('https://evil.test'), null);
  assert.equal(parsePiWalletActivityCursor('9'.repeat(23)), null);
});

test('builds a fixed Pi Mainnet Horizon URL for the configured receiving wallet', () => {
  const url = new URL(buildPiPublicWalletPaymentsUrl(WALLET));
  assert.equal(url.origin, 'https://api.mainnet.minepi.com');
  assert.equal(url.pathname, '/accounts/' + WALLET + '/payments');
  assert.equal(url.searchParams.get('order'), 'desc');
  assert.equal(url.searchParams.get('limit'), '50');
  assert.throws(() => buildPiPublicWalletPaymentsUrl('https://evil.test'));
  assert.throws(() => buildPiPublicWalletPaymentsUrl(WALLET, 'https://evil.test'));
});

test('normalizes only successful incoming native Pi payments with exact decimal strings', () => {
  const result = normalizePiPublicIncomingPayment(payment(), WALLET);
  assert.deepEqual(result, {
    operationId: '15209346778533953',
    transactionHash: HASH,
    createdAtUtc: '2026-12-18T22:19:04.000Z',
    amountPi: '0.0001000',
    senderMasked: 'G' + 'B'.repeat(5) + '…' + 'B'.repeat(5),
    asset: 'Pi',
    direction: 'incoming',
    onChainSuccessful: true,
  });
});

test('rejects failed, outgoing, non-native, non-payment, malformed or zero-value operations', () => {
  assert.equal(normalizePiPublicIncomingPayment(payment({ transaction_successful: false }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ to: SENDER }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ asset_type: 'credit_alphanum4' }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ type: 'create_claimable_balance' }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ amount: '0.0000000' }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ amount: '1.00000001' }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ transaction_hash: 'bad' }), WALLET), null);
  assert.equal(normalizePiPublicIncomingPayment(payment({ from: 'invalid' }), WALLET), null);
});

test('ignores raw memo, signatures and transaction envelopes', () => {
  const result = normalizePiPublicIncomingPayment(payment(), WALLET);
  assert.equal(Object.hasOwn(result, 'memo'), false);
  assert.equal(Object.hasOwn(result, 'envelope_xdr'), false);
  assert.equal(Object.hasOwn(result, 'signatures'), false);
  assert.deepEqual(Object.keys(result).sort(), [
    'amountPi',
    'asset',
    'createdAtUtc',
    'direction',
    'onChainSuccessful',
    'operationId',
    'senderMasked',
    'transactionHash',
  ].sort());
});

test('accepts a next-page cursor only from the exact account payments endpoint', () => {
  const trusted = 'https://api.mainnet.minepi.com/accounts/' + WALLET + '/payments?cursor=15209346778533953&order=desc';
  assert.equal(extractPiPublicWalletNextCursor(trusted, WALLET), '15209346778533953');
  assert.equal(extractPiPublicWalletNextCursor('https://evil.test/accounts/' + WALLET + '/payments?cursor=123', WALLET), null);
  assert.equal(extractPiPublicWalletNextCursor('https://api.mainnet.minepi.com/transactions?cursor=123', WALLET), null);
  assert.equal(extractPiPublicWalletNextCursor('https://api.mainnet.minepi.com/accounts/' + WALLET + '/payments?cursor=bad', WALLET), null);
});

test('the API route returns the configured public app receiving address without exposing wallet secrets', async () => {
  const source = await readFile(new URL('../app/api/pi/public-wallet-activity/route.ts', import.meta.url), 'utf8');
  assert.match(source, /receivingWalletAddress:\s*walletAddress/);
  assert.match(source, /PI_APP_WALLET_ADDRESS/);
  assert.doesNotMatch(source, /PI_APP_WALLET_SECRET|SEED_PHRASE|PRIVATE_KEY|SECRET_KEY/);
});

test('the API route is public-read-only and does not depend on Supabase or payment secrets', async () => {
  const source = await readFile(new URL('../app/api/pi/public-wallet-activity/route.ts', import.meta.url), 'utf8');
  assert.match(source, /https|buildPiPublicWalletPaymentsUrl/);
  assert.match(source, /PI_APP_WALLET_ADDRESS/);
  assert.match(source, /Cache-Control/);
  assert.doesNotMatch(source, /SUPABASE|PI_API_KEY|PINETWORK_API_KEY|SUPABASE_SECRET_KEY/);
  for (const forbidden of ['createPayment(', 'completePayment(', 'approvePayment(', 'walletSign', 'insert(', 'update(', 'delete(']) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});
