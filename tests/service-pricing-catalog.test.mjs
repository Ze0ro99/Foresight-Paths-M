import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('catalogue describes the exact Mainnet Premium and disabled Link Sentinel rates', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  assert.ok(catalogue.includes('0.0001 Pi / 30 days'));
  assert.ok(catalogue.includes('0.00003 Pi / use'));
  assert.ok(catalogue.includes('Defined · payment disabled'));
  assert.ok(catalogue.includes('No scan is charged or delivered while disabled.'));
});

test('draft catalogue items remain unpriced and owner approval is explicit', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  const pricingDoc = await read('../docs/MAINNET_PRODUCT_CATALOGUE_AND_PRICING_STATUS_2026-12-18.md');
  assert.ok(catalogue.includes('30,000 agent catalogue templates'));
  assert.ok(catalogue.includes('Awaiting owner approval'));
  assert.ok(catalogue.includes('no approved PFO amount'));
  assert.ok(pricingDoc.includes('price_per_compute_unit_pfos'));
  assert.ok(pricingDoc.includes("policy_status='awaiting_owner_approval'"));
});

test('the public reference calculator is never a payment or wallet operation', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  const engine = await read('../lib/marketplace-reference-pricing.mjs');
  assert.ok(catalogue.includes('calculateMarketplaceReferencePrice'));
  assert.ok(engine.includes('payable: false'));
  assert.ok(engine.includes('indicative_policy_only'));
  assert.doesNotMatch(catalogue, /createPayment|approvePayment|completePayment|transfer|signTransaction|A2U/);
});

test('service catalogue includes approved, disabled, quote-only, and network fee states', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  for (const value of [
    'Premium membership',
    'Link Sentinel inspection',
    'Agent marketplace reference policy',
    'Adaptive platform fee',
    'Pi network fee',
    'Community text rooms',
    'Peer-to-peer voice rooms',
  ]) assert.ok(catalogue.includes(value), 'missing catalogue section: ' + value);
});
