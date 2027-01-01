import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DOLLAR_STRESS_WEIGHTS,
  combineDollarStressIndex,
  dollarStressBand,
  fetchDollarStressIndex,
  fxBasketDepreciationPercent,
  fxBasketScore,
  goldScore,
  publicDebtScore,
  stablecoinParScore,
} from '../lib/dollar-stress-index.mjs';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('weights are declared and sum to 100', () => {
  assert.deepEqual({ ...DOLLAR_STRESS_WEIGHTS }, {
    fxBasket: 40, gold: 30, publicDebt: 20, stablecoinPar: 10,
  });
  assert.equal(Object.values(DOLLAR_STRESS_WEIGHTS).reduce((a, b) => a + b, 0), 100);
});

test('fx basket depreciation is geometric and sign-correct', () => {
  const then = { EUR: 0.9, GBP: 0.8, JPY: 150, CHF: 0.88, CNY: 7.2, CAD: 1.36, AUD: 1.5 };
  // Every rate falls 10% (fewer foreign units per USD) => USD depreciated 10%.
  const weaker = Object.fromEntries(Object.entries(then).map(([k, v]) => [k, v * 0.9]));
  const result = fxBasketDepreciationPercent(then, weaker);
  assert.equal(result.currencies, 7);
  assert.ok(Math.abs(result.depreciationPercent - 10) < 1e-9);
  assert.equal(fxBasketDepreciationPercent(then, { EUR: 0.9 }), null);
  assert.equal(fxBasketScore(10, 20), 100);
  assert.equal(fxBasketScore(-10, -20), 0);
  assert.equal(fxBasketScore(0, 0), 50);
});

test('component scalings match the published methodology', () => {
  assert.equal(goldScore(20, 40), 100);
  assert.equal(goldScore(-20, -40), 0);
  assert.equal(publicDebtScore(2), 0);
  assert.equal(publicDebtScore(6), 50);
  assert.equal(publicDebtScore(10), 100);
  assert.equal(stablecoinParScore(0.05), 0);
  assert.equal(stablecoinParScore(0.5), 100);
  assert.equal(stablecoinParScore(-0.1), 0);
});

test('bands are descriptive thresholds, not probabilities', () => {
  assert.equal(dollarStressBand(10), 'calm');
  assert.equal(dollarStressBand(41.5), 'watch');
  assert.equal(dollarStressBand(60), 'elevated');
  assert.equal(dollarStressBand(80), 'high');
  assert.equal(dollarStressBand(90), 'severe');
});

test('combination renormalizes missing components and reports coverage', () => {
  const combined = combineDollarStressIndex({
    fxBasket: { score: 80, asOf: '2026-12-31' },
    gold: null,
    publicDebt: { score: 40, asOf: '2026-12-29' },
    stablecoinPar: null,
  }, new Date('2027-01-01T00:00:00Z'));
  assert.equal(combined.coveredWeight, 60);
  assert.equal(combined.partial, true);
  assert.ok(Math.abs(combined.score - (40 * 80 + 20 * 40) / 60) < 0.01);
  assert.ok(Math.abs(combined.effectiveWeights.fxBasket - 66.67) < 0.01);
});

test('index refuses to fabricate from fewer than two components or no market input', () => {
  assert.equal(combineDollarStressIndex({ fxBasket: { score: 90, asOf: '2026-12-31' } }, new Date('2027-01-01T00:00:00Z')), null);
  assert.equal(combineDollarStressIndex({
    publicDebt: { score: 90, asOf: '2026-12-29' },
    stablecoinPar: { score: 90, asOf: '2027-01-01T00:00:00.000Z' },
  }, new Date('2027-01-01T00:00:00Z')), null);
  assert.equal(combineDollarStressIndex({}), null);
});

function fakeFetch(routes) {
  return async (url) => {
    const key = String(url);
    for (const [needle, payload] of Object.entries(routes)) {
      if (key.includes(needle)) {
        return { ok: true, status: 200, json: async () => payload };
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

const fxRates = {};
for (let day = 0; day <= 100; day += 1) {
  const date = new Date(Date.UTC(2026, 8, 22) + day * 86400000).toISOString().slice(0, 10);
  fxRates[date] = { EUR: 0.9, GBP: 0.8, JPY: 150, CHF: 0.88, CNY: 7.2, CAD: 1.36, AUD: 1.5 };
}
// Daily candles ending 2026-12-31 so gold is inside its freshness bound
// for the 2026-12-31 fetch time used below (a frozen series is stale).
const goldRows = Array.from({ length: 120 }, (_, i) => [
  Math.floor(Date.UTC(2026, 11, 31) / 1000) - (119 - i) * 86400,
  '3000', '3100', '2900', String(3000 + i), '3000', '10', 5,
]);

test('fetch combines all four free sources and returns percentages only', async () => {
  const fetchImpl = fakeFetch({
    'api.frankfurter.dev': { rates: fxRates },
    'OHLC': { error: [], result: { PAXGUSD: goldRows } },
    'Ticker': { error: [], result: { USDTZUSD: { c: ['0.9990', '1'] } } },
    'record_date%3Alte': { data: [{ record_date: '2025-12-29', tot_pub_debt_out_amt: '40000000000000' }] },
    'debt_to_penny': { data: [{ record_date: '2026-12-29', tot_pub_debt_out_amt: '40000000000000' }] },
  });
  // Debt latest and year-ago stubs carry the same amount, so growth is 0% here.
  const { components, combined } = await fetchDollarStressIndex({
    fetchImpl, now: new Date('2026-12-31T00:00:00Z'),
  });
  assert.ok(components.fxBasket);
  assert.ok(components.gold);
  assert.ok(components.publicDebt);
  assert.ok(components.stablecoinPar);
  assert.equal(combined.coveredWeight, 100);
  assert.equal(combined.partial, false);
  const serialized = JSON.stringify(components);
  assert.ok(!serialized.includes('40000000000000'), 'absolute debt level must not leave the server');
  assert.ok(!serialized.includes('0.999'), 'absolute stablecoin price must not leave the server');
});

test('a failing source degrades to a labelled partial index, never an estimate', async () => {
  const fetchImpl = fakeFetch({
    'OHLC': { error: [], result: { PAXGUSD: goldRows } },
    'Ticker': { error: [], result: { USDTZUSD: { c: ['1.0000', '1'] } } },
  });
  const { components, combined } = await fetchDollarStressIndex({
    fetchImpl, now: new Date('2026-12-31T00:00:00Z'),
  });
  assert.equal(components.fxBasket, null);
  assert.equal(components.publicDebt, null);
  assert.equal(combined.partial, true);
  assert.equal(combined.coveredWeight, 40);
});

test('route and panel disclose methodology and refuse prediction claims', async () => {
  const route = await read('../app/api/dollar-stress-index/route.ts');
  const panel = await read('../components/DollarStressIndexPanel.tsx');
  const portal = await read('../app/portals/[portal]/page.tsx');
  assert.ok(route.includes('methodology'));
  assert.ok(route.includes('Not a collapse probability'));
  assert.ok(panel.includes('ليس احتمال انهيار ولا تنبؤاً'));
  assert.ok(panel.includes('المنهجية والأوزان'));
  assert.ok(portal.includes('<DollarStressIndexPanel locale={locale} />'));
  for (const forbidden of ['createPayment', 'A2U', 'x402', 'PI_API_KEY']) {
    assert.ok(!route.includes(forbidden), forbidden);
    assert.ok(!panel.includes(forbidden), forbidden);
  }
});
