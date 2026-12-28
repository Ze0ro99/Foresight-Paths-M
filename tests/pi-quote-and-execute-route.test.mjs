import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const route = readFileSync(new URL('../app/api/quote-and-execute/route.ts', import.meta.url), 'utf8');

test('quote-and-execute endpoint exposes quote-only mode and explicitly rejects execution', () => {
  assert.match(route, /action === 'execute'\) return deniedExecutionResponse/);
  assert.match(route, /status: 409/);
  assert.match(route, /executionEnabled: false/);
  assert.match(route, /batchSettlementEnabled: false/);
  assert.match(route, /action !== 'quote'/);
});

test('quote endpoint validates the single utility preview action and bounded request body', () => {
  assert.match(route, /readBoundedJsonObject\(request, 2048\)/);
  assert.match(route, /QUOTE_UTILITY_ACTION = 'wallet\.fee-estimate-preview'/);
  assert.match(route, /utilityActionId !== QUOTE_UTILITY_ACTION/);
  assert.match(route, /createFeeAndRoutingQuote/);
});

test('quote endpoint has no payment, wallet, database, batch or entitlement side effects', () => {
  assert.doesNotMatch(route, /Pi\.createPayment|payments\/.*approve|payments\/.*complete|getSupabase|createClient|service_role|ledger_entries|settlement_batches|\.insert\(|\.update\(|\.delete\(|\.rpc\(/i);
  assert.match(route, /Cache-Control/);
  assert.match(route, /quoteOnly: true/);
  assert.match(route, /chargeable: false/);
});
