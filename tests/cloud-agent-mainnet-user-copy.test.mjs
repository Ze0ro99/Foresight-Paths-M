import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../components/CloudAgentView.tsx', import.meta.url), 'utf8');

test('Hermes progress is clearly identified as verified device compute, not developer work', () => {
  assert.match(view, /Verified compute tasks/);
  assert.match(view, /Compute tasks remaining for Hermes reward/);
  assert.match(view, /not software-development tasks or product-completion status/);
  assert.match(view, /لا تمثل مهام تطوير التطبيق أو نسبة اكتمال المنتج/);
  assert.doesNotMatch(view, /Verified completed tasks/);
  assert.doesNotMatch(view, /Tasks remaining:/);
});

test('Mainnet agent billing copy distinguishes Premium U2A from inactive marketplace billing', () => {
  assert.match(view, /Premium membership remains available through its separate Pi U2A checkout/);
  assert.match(view, /Agent execution billing, marketplace rentals and settlement, Hermes rewards, and PFOs redemption are not enabled on Mainnet/);
  assert.doesNotMatch(view, /Pi subscriptions and payments are disabled in this Mainnet release/i);
  assert.match(view, /Mainnet · read-only/);
  assert.doesNotMatch(view, /No Mainnet/);
});

test('agent plan previews remain non-billing and market scope is precise', () => {
  assert.match(view, /Agent-service plan previews \(inactive\)/);
  assert.match(view, /Preview only: no wallet prompt, charge, renewal, or entitlement is started\./);
  assert.match(view, /The separate Observatory market panel shows 24-hour movement only/);
});
