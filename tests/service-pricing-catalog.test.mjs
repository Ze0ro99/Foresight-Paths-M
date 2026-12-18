import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('catalogue describes the exact Mainnet Premium and disabled Link Sentinel rates', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  assert.match(catalogue, /0\\.0001 Pi \\/ 30 days/);
  assert.match(catalogue, /0\\.00005 Pi \\/ use/);
  assert.match(catalogue, /payment disabled/);
  assert.match(catalogue, /0\\.00005 Pi/);
});

test('draft catalogue items remain unpriced and owner approval is explicit', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  const pricingDoc = await read('../docs/MAINNET_PRODUCT_CATALOGUE_AND_PRICING_STATUS_2026-12-18.md');
  assert.match(catalogue, /30,000 agent catalogue templates/);
  assert.match(catalogue, /awaiting owner approval/);
  assert.match(catalogue, /no approved PFO amount/);
  assert.match(pricingDoc, /price_per_compute_unit_pfos/);
  assert.match(pricingDoc, /policy_status='awaiting_owner_approval'/);
});

test('the public reference calculator is never a payment or wallet operation', async () => {
  const catalogue = await read('../components/ServicePricingCatalog.tsx');
  const engine = await read('../lib/marketplace-reference-pricing.mjs');
  assert.match(catalogue, /calculateMarketplaceReferencePrice/);
  assert.match(engine, /payable: false/);
  assert.match(engine, /indicative_policy_only/);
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
