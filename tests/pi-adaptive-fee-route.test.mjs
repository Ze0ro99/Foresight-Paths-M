import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../app/api/payments/quote/route.ts', import.meta.url), 'utf8');

test('adaptive quote endpoint is bounded and has no payment side effects', () => {
  assert.match(route, /calculateAdaptiveFeeQuote/);
  assert.match(route, /utilityActionId/);
  assert.match(route, /effortUnits/);
  assert.match(route, /quoteSignature: null/);
  assert.match(route, /Cache-Control.*no-store/);
  assert.doesNotMatch(route, /createPayment|approve|complete|ledger_entries|settlement_batches/i);
});
