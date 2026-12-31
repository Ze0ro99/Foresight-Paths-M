import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  calculateBotFeeQuote,
  suggestRentInstead,
  RENTAL_ECONOMY_POLICY,
} from '../lib/rental-economy.mjs';

test('bot fee scales with effort and frequency, breakdown sums to total', () => {
  const once = calculateBotFeeQuote({ effortUnits: 5, runsPerPeriod: 1 });
  const frequent = calculateBotFeeQuote({ effortUnits: 5, runsPerPeriod: 30 });
  assert.equal(once.costBasisPfos, 500);
  assert.equal(once.totalPfos, 500);
  assert.equal(frequent.costBasisPfos, 15000);
  assert.equal(frequent.totalPfos, 15000);
  assert.equal(frequent.perRunPfos, 500);
  assert.equal(
    frequent.costBasisPfos + frequent.demandPremiumPfos + frequent.sellerMarkupPfos,
    frequent.totalPfos,
  );
  assert.equal(frequent.creatorSharePfos + frequent.platformSharePfos, frequent.totalPfos);
});

test('demand and seller markup share the +15% ceiling over cost', () => {
  const quote = calculateBotFeeQuote({
    effortUnits: 10,
    runsPerPeriod: 20,
    uniqueRenters: 100,
    sellerMarkupBps: 5000,
  });
  assert.equal(quote.demandPremiumBps, 1000);
  assert.equal(quote.sellerMarkupBps, 500);
  assert.equal(quote.totalAdjustmentBps, 1500);
  assert.equal(quote.costBasisPfos, 20000);
  assert.equal(quote.capPfos, 23000);
  assert.equal(quote.totalPfos, 23000);
  assert.ok(quote.totalPfos <= quote.capPfos);
});

test('creator share follows use but is internal points only, never payable', () => {
  const quote = calculateBotFeeQuote({
    effortUnits: 4,
    runsPerPeriod: 10,
    uniqueRenters: 8,
    sellerMarkupBps: 500,
    creatorShareBps: 7000,
  });
  assert.ok(quote.creatorSharePfos > 0);
  assert.equal(quote.payable, false);
  assert.equal(quote.settlement, 'disabled');
  assert.equal(quote.pointsNature, 'internal_app_points_only');
  assert.equal(quote.piPrice, null);
  assert.equal(RENTAL_ECONOMY_POLICY.totalAdjustmentCapBps, 1500);
});

test('invalid fee inputs are rejected', () => {
  assert.throws(() => calculateBotFeeQuote({ effortUnits: 0, runsPerPeriod: 1 }), RangeError);
  assert.throws(() => calculateBotFeeQuote({ effortUnits: 5, runsPerPeriod: 0 }), RangeError);
  assert.throws(() => calculateBotFeeQuote({ effortUnits: 5, runsPerPeriod: 1.5 }), RangeError);
  assert.throws(
    () => calculateBotFeeQuote({ effortUnits: 5, runsPerPeriod: 1, creatorShareBps: 10001 }),
    RangeError,
  );
});

const EXISTING = [
  {
    id: 'listing-quake',
    title: 'Earthquake early warning watcher',
    summary: 'Monitors seismic feeds and sends hazard alerts for nearby regions',
    pricePfos: '500',
    billingPeriod: 'per_run',
    creatorLabel: 'Creator A',
    status: 'published',
  },
  {
    id: 'listing-news',
    title: 'News source verifier',
    summary: 'Checks publisher coverage and source freshness for a topic',
    pricePfos: '300',
    billingPeriod: 'weekly',
    creatorLabel: 'Creator B',
    status: 'published',
  },
];

test('asking for an existing service suggests renting it instead of copying', () => {
  const result = suggestRentInstead(
    {
      title: 'Earthquake early warning watcher',
      summary: 'Monitors seismic feeds and sends hazard alerts for nearby regions',
    },
    EXISTING,
  );
  assert.equal(result.action, 'rent_existing');
  assert.equal(result.allowedToPublish, false);
  assert.equal(result.suggestions[0].id, 'listing-quake');
  assert.equal(result.suggestions[0].pricePfos, '500');
  assert.ok(result.suggestions[0].similarityPercent >= 60);
  assert.equal(result.payable, false);
  assert.equal(result.settlement, 'disabled');
});

test('a distinct service is free to publish with no rental suggestion', () => {
  const result = suggestRentInstead(
    {
      title: 'Harbour tide timetable builder',
      summary: 'Builds daily tide tables for small fishing harbours from public gauges',
    },
    EXISTING,
  );
  assert.equal(result.action, 'publish_distinct');
  assert.equal(result.allowedToPublish, true);
  assert.equal(result.suggestions.length, 0);
});

test('rental economy panel is prominent in the marketplace portal and honest', async () => {
  const portal = await readFile(
    new URL('../app/portals/[portal]/page.tsx', import.meta.url),
    'utf8',
  );
  const panel = await readFile(
    new URL('../components/RentalEconomyPanel.tsx', import.meta.url),
    'utf8',
  );
  const marketplace = await readFile(
    new URL('../components/AgentMarketplacePanel.tsx', import.meta.url),
    'utf8',
  );
  assert.match(portal, /RentalEconomyPanel/);
  assert.ok(
    portal.indexOf('<RentalEconomyPanel') < portal.indexOf('<AgentMarketplacePanel'),
    'rental economy panel renders before the marketplace panel',
  );
  assert.match(panel, /calculateBotFeeQuote/);
  assert.match(panel, /internal in-app points/i);
  assert.match(panel, /not an alternative currency/i);
  assert.match(panel, /no fixed exchange rate/i);
  assert.match(panel, /settlement is disabled/i);
  assert.doesNotMatch(panel, /guaranteed (income|profit|earnings)/i);
  assert.match(marketplace, /suggestRentInstead/);
  assert.match(marketplace, /rent_existing/);
});
