import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MARKET_DATA_ENDPOINTS,
  MARKET_INDICATOR_SYMBOLS,
  fetchMarketTickersWithFallback,
} from '../lib/market-indicators.mjs';

const closeTime = Date.parse('2026-12-19T12:00:00.000Z');
const validPayload = MARKET_INDICATOR_SYMBOLS.map((symbol, index) => ({
  symbol,
  priceChangePercent: String(index - 3),
  closeTime,
}));

test('market ticker fallback uses only the allowlisted Binance public hosts', () => {
  assert.deepEqual(MARKET_DATA_ENDPOINTS, [
    'https://data-api.binance.vision/api/v3/ticker/24hr',
    'https://api.binance.com/api/v3/ticker/24hr',
  ]);
});

test('market ticker fetch returns normalized percentage-only data from the primary host', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify(validPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0]).hostname, 'data-api.binance.vision');
  assert.equal(result.sourceHost, 'data-api.binance.vision');
  assert.equal(result.errorCode, null);
  assert.deepEqual(result.markets.map(item => item.symbol), ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);
  assert.equal('lastPrice' in result.markets[0], false);
  assert.equal('price' in result.markets[0], false);
});

test('market ticker fetch falls back to the public REST host after a primary HTTP failure', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      if (calls.length === 1) return new Response('temporarily unavailable', { status: 503 });
      return new Response(JSON.stringify(validPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0]).hostname, 'data-api.binance.vision');
  assert.equal(new URL(calls[1]).hostname, 'api.binance.com');
  assert.equal(result.sourceHost, 'api.binance.com');
  assert.equal(result.errorCode, null);
  assert.equal(result.markets.length, MARKET_INDICATOR_SYMBOLS.length);
});

test('market ticker fetch rejects malformed provider data and fails closed when all hosts fail', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      return calls.length === 1
        ? new Response('not-json', { status: 200 })
        : new Response(JSON.stringify({ code: 451, msg: 'restricted' }), { status: 451 });
    },
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(result, {
    markets: [],
    sourceHost: null,
    errorCode: 'MARKET_SOURCE_HTTP_451',
  });
});

test('market API route delegates to the shared bounded fallback and never exposes quote prices', () => {
  const route = readFileSync(new URL('../app/api/market-indicators/route.ts', import.meta.url), 'utf8');
  const helper = readFileSync(new URL('../lib/market-indicators.mjs', import.meta.url), 'utf8');
  assert.match(route, /fetchMarketTickersWithFallback/);
  assert.match(route, /MARKET_SOURCE_UNAVAILABLE/);
  assert.match(helper, /https:\/\/data-api\.binance\.vision/);
  assert.match(helper, /https:\/\/api\.binance\.com/);
  assert.doesNotMatch(route, /lastPrice|quoteVolume|weightedAvgPrice/);
});
