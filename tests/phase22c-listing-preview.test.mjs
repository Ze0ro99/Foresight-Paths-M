import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildListingPreview } from '../lib/listing-preview.mjs';

const BASE = {
  intent: 'rent',
  title: 'Earthquake early warning watcher',
  summary: 'Monitors seismic feeds and sends hazard alerts for nearby regions',
  differentiation: 'Adds coastal tsunami gauges and lower effort runs',
  category: 'global_intelligence',
  pricingMode: 'algorithmic',
  creatorSharePercent: '70',
  billingPeriod: 'weekly',
  license: 'personal_use_rental',
};

test('preview: rent card is catalogue-visible with honest limits', () => {
  const preview = buildListingPreview(BASE);
  assert.equal(preview.badgeIntent, 'rent');
  assert.equal(preview.visibleInCatalogue, true);
  assert.equal(preview.complete, true);
  assert.deepEqual(preview.missing, []);
  // Algorithmic price is computed at publish: preview invents no number.
  assert.equal(preview.rentPrice.kind, 'algorithmic_reference');
  assert.equal(preview.rentPrice.pricePfos, null);
  assert.equal(preview.rentPrice.capBps, 1500);
  assert.equal(preview.salePrice, null);
  assert.equal(preview.payable, false);
  assert.equal(preview.settlement, 'disabled');
  assert.equal(preview.profitPromise, false);
  assert.equal(preview.pointsNature, 'internal_app_points_only');
});

test('preview: sale intent badges rent + sale, private never shows', () => {
  const sale = buildListingPreview({
    ...BASE,
    intent: 'sale',
    pricingMode: 'seller',
    pricePfos: '500',
    salePricingMode: 'seller',
    salePricePfos: '9000',
  });
  assert.equal(sale.badgeIntent, 'rent_and_sale');
  assert.equal(sale.rentPrice.pricePfos, '500');
  assert.equal(sale.salePrice.pricePfos, '9000');
  assert.equal(sale.complete, true);

  const priv = buildListingPreview({ ...BASE, intent: 'private' });
  assert.equal(priv.badgeIntent, 'private');
  assert.equal(priv.visibleInCatalogue, false);
  assert.equal(priv.salePrice, null);

  // Unknown intent fails closed to private, never to a sale.
  assert.equal(buildListingPreview({ ...BASE, intent: 'buy-now' }).badgeIntent, 'private');
});

test('preview: private fields are never echoed, missing fields named', () => {
  const preview = buildListingPreview({
    ...BASE,
    title: 'Ab',
    summary: 'too short',
    pricingMode: 'seller',
    pricePfos: '0',
    creatorSharePercent: '140',
    mission: 'SECRET MISSION TEXT',
    agentName: 'Internal Agent Name',
    templateKey: 'cyber-threat-watch',
  });
  const serialized = JSON.stringify(preview);
  assert.ok(!serialized.includes('SECRET MISSION TEXT'));
  assert.ok(!serialized.includes('Internal Agent Name'));
  assert.ok(!serialized.includes('cyber-threat-watch'));
  assert.deepEqual(preview.privateFieldsExcluded, ['mission', 'agentName', 'templateKey']);
  assert.equal(preview.complete, false);
  assert.deepEqual(preview.missing, ['title', 'summary', 'pricePfos', 'creatorSharePercent']);
  assert.equal(preview.creatorSharePercent, null);
});

test('preview: allowlists and truncation match the publish form', () => {
  const preview = buildListingPreview({
    ...BASE,
    title: 'x'.repeat(200),
    summary: 'y'.repeat(900),
    category: 'not-a-category',
    billingPeriod: 'yearly',
    license: 'full_ownership',
  });
  assert.equal(preview.title.length, 80);
  assert.equal(preview.summary.length, 600);
  assert.equal(preview.category, 'other');
  assert.equal(preview.billingPeriod, 'per_run');
  assert.equal(preview.license, 'rental_access_only');
});

test('phone surface: preview card wired into publish form, no mission passed', async () => {
  const [card, market] = await Promise.all([
    readFile(new URL('../components/ListingPreviewCard.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(card, /max-w-\[390px\]/);
  assert.match(card, /data-listing-preview/);
  assert.match(card, /نقاط داخلية داخل التطبيق فقط وليست Pi/);
  assert.match(market, /<ListingPreviewCard/);
  // The preview receives public form fields only — never the mission.
  const wiring = market.slice(market.indexOf('<ListingPreviewCard'));
  assert.ok(!wiring.slice(0, wiring.indexOf('/>')).includes('mission'));
});
