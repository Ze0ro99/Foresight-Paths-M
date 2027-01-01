import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFeeAndRoutingQuote } from '../lib/pi-fee-routing-engine.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const wallet = read('components/WalletCenter.tsx');
const css = read('components/WalletCenter.css');

test('wallet redesign: premium card, quick actions and activity tabs exist', () => {
  assert.match(wallet, /fp-wallet-card/);
  assert.match(wallet, /role="tablist"/);
  assert.match(wallet, /activityTab === 'journal'/);
  assert.match(wallet, /id="fp-wallet-receive"/);
  assert.match(css, /@keyframes fp-wallet-shine/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('wallet redesign: no invented personal Pi balance', () => {
  assert.match(wallet, /personalPiUnavailable/);
  assert.match(wallet, /awaitingPiSession/);
  assert.match(wallet, /internalBalanceTag/);
  // The only personal Pi number allowed is the public on-chain balance
  // read from Horizon for the explicitly connected address; it is never
  // derived from local state or shown before connecting.
  assert.match(wallet, /personalWallet\.account\.nativeBalancePi/);
  assert.match(wallet, /onChainSource/);
  assert.doesNotMatch(wallet, /personalPiBalance|piBalance\s*[:=]/);
});

test('wallet redesign: send/withdraw stay disabled, no new payment paths', () => {
  assert.match(wallet, /disabledSoon/);
  assert.doesNotMatch(wallet, /createPayment|payments\.create|A2U|x402|signTransaction|withdraw\(/);
  // Only read endpoints are fetched (the personal-wallet one is a
  // read-only public Horizon lookup for the connected address).
  const fetches = [...wallet.matchAll(/fetch\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(fetches)].sort(), [
    '/api/pi/personal-wallet?address=',
    '/api/pi/public-wallet-activity',
    '/api/pi/wallet',
  ]);
});

test('wallet redesign: fee preview is honest and not payable', () => {
  assert.match(wallet, /createFeeAndRoutingQuote/);
  assert.match(wallet, /Preview only — nothing is charged or payable here/);
  assert.doesNotMatch(wallet, /payable = false/);
  assert.match(wallet, /0\.0000001 Pi/);
  assert.match(wallet, /feeNetworkNote/);
  const quote = createFeeAndRoutingQuote({ amountPi: '0.0001' });
  assert.equal(quote.payable, false);
  assert.equal(quote.quoteOnly, true);
  assert.equal(quote.policy.minimumFeeStroops, '1'); // 0.0000001 Pi floor
  assert.equal(quote.networkFee.estimatedFeePi, '0.01'); // ~0.01 Pi, separate
  assert.equal(quote.networkFee.status, 'fallback'); // never claimed live
  assert.ok(Number(quote.networkFee.ratioBps) > 10000); // small amount warning path
});

test('wallet redesign: 44px touch targets and RTL-safe layout', () => {
  const buttons = wallet.split('<button').slice(1).map((chunk) => chunk.slice(0, 900));
  assert.ok(buttons.length > 8);
  for (const button of buttons) {
    assert.match(button, /min-h-11|h-11/, `touch target too small: ${button.slice(0, 120)}`);
  }
  assert.match(wallet, /dir=\{locale === 'ar' \? 'rtl' : 'ltr'\}/);
  assert.match(wallet, /\[unicode-bidi:isolate\]/);
});
