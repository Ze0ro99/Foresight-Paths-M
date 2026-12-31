import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPiPersonalAccountUrl,
  buildPiPersonalPaymentsUrl,
  normalizePiPersonalAccount,
  normalizePiPersonalPayment,
  summarizePiPersonalPayments,
} from '../lib/pi-personal-wallet.mjs';

const WALLET = 'G' + 'A'.repeat(55);
const OTHER = 'G' + 'B'.repeat(55);
const HASH = 'a'.repeat(64);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function account(overrides = {}) {
  return {
    id: WALLET,
    account_id: WALLET,
    subentry_count: 0,
    last_modified_ledger: 30479878,
    balances: [{
      balance: '11.0023704',
      buying_liabilities: '0.0000000',
      selling_liabilities: '0.5000000',
      asset_type: 'native',
    }],
    signers: [{ key: WALLET, weight: 1 }],
    ...overrides,
  };
}

function payment(overrides = {}) {
  return {
    id: '130910079196090394',
    type: 'payment',
    transaction_successful: true,
    transaction_hash: HASH,
    created_at: '2026-12-27T00:51:44Z',
    from: OTHER,
    to: WALLET,
    asset_type: 'native',
    amount: '1.0000000',
    memo: 'must-not-be-returned',
    envelope_xdr: 'must-not-be-returned',
    signatures: ['must-not-be-returned'],
    ...overrides,
  };
}

test('personal wallet URLs are fixed to Pi Mainnet Horizon and validated', () => {
  assert.equal(
    buildPiPersonalAccountUrl(WALLET),
    'https://api.mainnet.minepi.com/accounts/' + WALLET,
  );
  const payments = new URL(buildPiPersonalPaymentsUrl(WALLET));
  assert.equal(payments.pathname, '/accounts/' + WALLET + '/payments');
  assert.equal(payments.searchParams.get('order'), 'desc');
  assert.equal(payments.searchParams.get('limit'), '20');
  assert.throws(() => buildPiPersonalAccountUrl('https://evil.test'));
  assert.throws(() => buildPiPersonalPaymentsUrl('not-a-wallet'));
});

test('normalizes the real native balance only for the connected account', () => {
  assert.deepEqual(normalizePiPersonalAccount(account(), WALLET), {
    addressMasked: 'G' + 'A'.repeat(5) + '…' + 'A'.repeat(5),
    nativeBalancePi: '11.0023704',
    buyingLiabilitiesPi: '0.0000000',
    sellingLiabilitiesPi: '0.5000000',
    subentryCount: 0,
    lastModifiedLedger: 30479878,
  });
  // A different account, a missing native balance or a malformed amount
  // must never be shown as the user's balance.
  assert.equal(normalizePiPersonalAccount(account({ id: OTHER, account_id: OTHER }), WALLET), null);
  assert.equal(normalizePiPersonalAccount(account({ balances: [] }), WALLET), null);
  assert.equal(normalizePiPersonalAccount(account({
    balances: [{ balance: '1.00000001', asset_type: 'native' }],
  }), WALLET), null);
  assert.equal(normalizePiPersonalAccount(account({
    balances: [{ balance: '-5', asset_type: 'native' }],
  }), WALLET), null);
  assert.equal(normalizePiPersonalAccount(null, WALLET), null);
});

test('keeps incoming, outgoing, self and create-account activity, masked', () => {
  const incoming = normalizePiPersonalPayment(payment(), WALLET);
  assert.equal(incoming.direction, 'incoming');
  assert.equal(incoming.amountPi, '1.0000000');
  assert.equal(incoming.counterpartyMasked, 'G' + 'B'.repeat(5) + '…' + 'B'.repeat(5));
  assert.equal(Object.hasOwn(incoming, 'memo'), false);
  assert.equal(Object.hasOwn(incoming, 'signatures'), false);

  const outgoing = normalizePiPersonalPayment(payment({ from: WALLET, to: OTHER }), WALLET);
  assert.equal(outgoing.direction, 'outgoing');

  const self = normalizePiPersonalPayment(payment({ from: WALLET, to: WALLET }), WALLET);
  assert.equal(self.direction, 'self');

  const created = normalizePiPersonalPayment(payment({
    type: 'create_account',
    asset_type: undefined,
    amount: undefined,
    account: WALLET,
    funder: OTHER,
    starting_balance: '0.0000001',
  }), WALLET);
  assert.equal(created.direction, 'incoming');
  assert.equal(created.kind, 'create_account');
  assert.equal(created.amountPi, '0.0000001');
});

test('drops failed, non-native, unrelated, zero or malformed operations', () => {
  assert.equal(normalizePiPersonalPayment(payment({ transaction_successful: false }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ asset_type: 'credit_alphanum4' }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ from: OTHER, to: OTHER }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ amount: '0.0000000' }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ amount: '1e3' }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ type: 'manage_offer' }), WALLET), null);
  assert.equal(normalizePiPersonalPayment(payment({ transaction_hash: 'bad' }), WALLET), null);
});

test('page totals use exact stroop arithmetic, self excluded', () => {
  const summary = summarizePiPersonalPayments([
    { direction: 'incoming', amountPi: '0.0000001' },
    { direction: 'incoming', amountPi: '1.0000000' },
    { direction: 'outgoing', amountPi: '0.5000000' },
    { direction: 'self', amountPi: '9.0000000' },
    { direction: 'incoming', amountPi: 'garbage' },
  ]);
  assert.equal(summary.incomingPi, '1.0000001');
  assert.equal(summary.outgoingPi, '0.5000000');
  assert.equal(summary.incomingCount, 2);
  assert.equal(summary.outgoingCount, 1);
  assert.equal(summary.completeHistoricalArchive, false);
});

test('personal wallet route is read-only, no-store and honest about 404', () => {
  const route = read('app/api/pi/personal-wallet/route.ts');
  assert.match(route, /isPiAccountAddress\(address\)/);
  assert.match(route, /not_found_on_mainnet/);
  assert.match(route, /'Cache-Control': 'no-store'/);
  assert.match(route, /signingEnabled: false/);
  assert.match(route, /transfersEnabled: false/);
  assert.doesNotMatch(route, /method: 'POST'|createPayment|A2U|x402|signTransaction/);
  // The address is never persisted by this handler.
  assert.doesNotMatch(route, /supabase|insert\(|upsert\(|console\.log/);
});

test('wallet UI shows the Horizon balance and recorded transactions only', () => {
  const wallet = read('components/WalletCenter.tsx');
  assert.match(wallet, /\/api\/pi\/personal-wallet\?address=/);
  assert.match(wallet, /personalWallet\.account\.nativeBalancePi/);
  assert.match(wallet, /id="fp-wallet-personal"/);
  assert.match(wallet, /href="#fp-wallet-personal"/);
  assert.match(wallet, /href="#fp-wallet-fee"/);
  assert.match(wallet, /accountNotOnMainnet/);
  assert.match(wallet, /onChainNote/);
  // Still no signing, transfer or payment creation from the wallet UI.
  assert.doesNotMatch(wallet, /createPayment|payments\.create|A2U|x402|signTransaction|withdraw\(/);
});
