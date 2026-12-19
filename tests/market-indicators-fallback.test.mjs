import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MARKET_DATA_ENDPOINTS,
  MARKET_DATA_KRAKEN_ENDPOINT,
  MARKET_INDICATOR_SYMBOLS,
  KRAKEN_MARKET_PAIRS,
  fetchMarketTickersWithFallback,
} from '../lib/market-indicators.mjs';

const closeTime = Date.parse('2026-12-19T12:00:00.000Z');
const validBinancePayload = MARKET_INDICATOR_SYMBOLS.map((symbol, index) => ({
  symbol,
  priceChangePercent: String(index - 3),
  closeTime,
}));

const validKrakenPayload = {
  error: [],
  result: {
    XXBTZUSD: { o: '100', c: ['110', '1'] },
    XETHZUSD: { o: '200', c: ['190', '1'] },
    BNBUSD: { o: '300', c: ['315', '1'] },
    SOLUSD: { o: '50', c: ['52.5', '1'] },
    XXRPZUSD: { o: '0.5', c: ['0.49', '1'] },
    ADAUSD: { o: '0.4', c: ['0.42', '1'] },
    XDGUSD: { o: '0.1', c: ['0.11', '1'] },
  },
};

test('market ticker fallback uses only documented unauthenticated public provider endpoints', () => {
  assert.deepEqual(MARKET_DATA_ENDPOINTS, [
    'https://data-api.binance.vision/api/v3/ticker/24hr',
    'https://api.binance.com/api/v3/ticker/24hr',
  ]);
  assert.equal(MARKET_DATA_KRAKEN_ENDPOINT, 'https://api.kraken.com/0/public/Ticker');
  assert.deepEqual(KRAKEN_MARKET_PAIRS, [
    'XBTUSD', 'ETHUSD', 'BNBUSD', 'SOLUSD', 'XRPUSD', 'ADAUSD', 'DOGEUSD',
  ]);
});

test('market ticker fetch returns normalized percentage-only data from the primary Binance host', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify(validBinancePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0]).hostname, 'data-api.binance.vision');
  assert.equal(result.sourceHost, 'data-api.binance.vision');
  assert.equal(result.provider, 'binance');
  assert.equal(result.errorCode, null);
  assert.deepEqual(result.markets.map(item => item.symbol), ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);
  assert.equal('lastPrice' in result.markets[0], false);
  assert.equal('price' in result.markets[0], false);
});

test('market ticker fetch falls back to Binance public REST host after primary HTTP failure', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      if (calls.length === 1) return new Response('temporarily unavailable', { status: 503 });
      return new Response(JSON.stringify(validBinancePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0]).hostname, 'data-api.binance.vision');
  assert.equal(new URL(calls[1]).hostname, 'api.binance.com');
  assert.equal(result.sourceHost, 'api.binance.com');
  assert.equal(result.provider, 'binance');
  assert.equal(result.errorCode, null);
  assert.equal(result.markets.length, MARKET_INDICATOR_SYMBOLS.length);
});

test('market ticker fetch falls back to Kraken when both Binance hosts are regionally blocked', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      if (calls.length <= 2) return new Response('region restricted', { status: 451 });
      return new Response(JSON.stringify(validKrakenPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[2]).hostname, 'api.kraken.com');
  assert.equal(new URL(calls[2]).pathname, '/0/public/Ticker');
  assert.deepEqual(new URL(calls[2]).searchParams.get('pair').split(','), [...KRAKEN_MARKET_PAIRS]);
  assert.equal(result.sourceHost, 'api.kraken.com');
  assert.equal(result.provider, 'kraken');
  assert.equal(result.errorCode, null);
  assert.deepEqual(result.markets.map(item => item.symbol), ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);
  assert.equal(result.markets[0].changePercent, 10);
  assert.equal(result.markets[1].changePercent, -5);
  assert.equal(result.markets[2].changePercent, 5);
  assert.ok(result.markets.every(item => Number.isFinite(item.changePercent) && typeof item.observedAtUtc === 'string'));
  for (const item of result.markets) {
    assert.equal('price' in item, false);
    assert.equal('lastPrice' in item, false);
    assert.equal('open' in item, false);
  }
});

test('market ticker fetch rejects malformed provider data and fails closed when all hosts fail', async () => {
  const calls = [];
  const result = await fetchMarketTickersWithFallback({
    timeoutMs: 100,
    fetchImpl: async (input) => {
      calls.push(String(input));
      return calls.length === 1
        ? new Response('not-json', { status: 200 })
        : new Response(JSON.stringify({ error: ['EGeneral:Temporary lockout'], result: {} }), { status: calls.length === 2 ? 451 : 503 });
    },
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(result, {
    markets: [],
    sourceHost: null,
    provider: null,
    errorCode: 'MARKET_SOURCE_HTTP_503',
  });
});

test('market API route delegates to the shared bounded fallback and never exposes quote prices', () => {
  const route = readFileSync(new URL('../app/api/market-indicators/route.ts', import.meta.url), 'utf8');
  const helper = readFileSync(new URL('../lib/market-indicators.mjs', import.meta.url), 'utf8');
  assert.match(route, /fetchMarketTickersWithFallback/);
  assert.match(route, /MARKET_SOURCE_UNAVAILABLE/);
  assert.match(helper, /https:\/\/data-api\.binance\.vision/);
  assert.match(helper, /https:\/\/api\.binance\.com/);
  assert.match(helper, /https:\/\/api\.kraken\.com\/0\/public\/Ticker/);
  assert.doesNotMatch(route, /lastPrice|quoteVolume|weightedAvgPrice/);
});
