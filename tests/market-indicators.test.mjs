import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MARKET_INDICATOR_SYMBOLS,
  normalizeMarketTickers,
  normalizeKrakenMarketTickers,
  normalizeCoinbaseMarketStats,
} from '../lib/market-indicators.mjs';

test('market symbol allowlist is small, fixed, and does not imply Pi or PFO prices', () => {
  assert.deepEqual(MARKET_INDICATOR_SYMBOLS, [
    'BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT','ADAUSDT','DOGEUSDT'
  ]);
  assert.equal(MARKET_INDICATOR_SYMBOLS.some(symbol => symbol.startsWith('PI') || symbol.startsWith('PFO')), false);
});

test('Binance normalizer retains only valid allowlisted 24-hour percentage changes and source times', () => {
  const result = normalizeMarketTickers([
    {symbol:'ETHUSDT',priceChangePercent:'-1.25',closeTime:1797120000000},
    {symbol:'BTCUSDT',priceChangePercent:'2.5',closeTime:1797120000000},
    {symbol:'PIUSDT',priceChangePercent:'7.0',closeTime:1797120000000},
    {symbol:'DOGEUSDT',priceChangePercent:'NaN',closeTime:1797120000000},
    {symbol:'ADAUSDT',priceChangePercent:'5',closeTime:0},
  ], 1797120000000 + 60000);
  assert.deepEqual(result.map(x=>x.symbol),['BTC','ETH']);
  assert.equal(result[0].changePercent,2.5);
  assert.equal(result[1].changePercent,-1.25);
  assert.equal(result[0].closeTimeUtc,'2026-12-13T00:00:00.000Z');
  assert.equal(result[0].observedAtUtc,'2026-12-13T00:00:00.000Z');
  assert.equal('lastPrice' in result[0],false);
  assert.equal('pair' in result[0],false);
});

test('Kraken normalizer maps the public ticker pair aliases and returns percentage movement only', () => {
  const result = normalizeKrakenMarketTickers({
    error: [],
    result: {
      XXBTZUSD: { o: '100', c: ['110', '1'] },
      XETHZUSD: { o: '200', c: ['190', '1'] },
      BNBUSD: { o: '300', c: ['315', '1'] },
      SOLUSD: { o: '50', c: ['52.5', '1'] },
      XXRPZUSD: { o: '0.5', c: ['0.49', '1'] },
      ADAUSD: { o: '0.4', c: ['0.42', '1'] },
      XDGUSD: { o: '0.1', c: ['0.11', '1'] },
      PIUSD: { o: '1', c: ['2', '1'] },
    },
  }, '2026-12-19T13:00:00.000Z');

  assert.deepEqual(result.map(x=>x.symbol),['BTC','ETH','BNB','SOL','XRP','ADA','DOGE']);
  assert.equal(result[0].changePercent,10);
  assert.equal(result[1].changePercent,-5);
  assert.equal(result[2].changePercent,5);
  assert.equal(result[0].observedAtUtc,'2026-12-19T13:00:00.000Z');
  for (const item of result) {
    assert.equal('lastPrice' in item,false);
    assert.equal('price' in item,false);
    assert.equal('open' in item,false);
    assert.equal('pair' in item,false);
  }
});

test('Coinbase normalizer calculates percentage movement without exposing quote prices or volumes', () => {
  const result = normalizeCoinbaseMarketStats(
    { open: '100', last: '110', high: '125', low: '95', volume: '1234' },
    'BTC',
    '2026-12-19T13:00:00.000Z',
  );
  assert.deepEqual(result, {
    symbol: 'BTC',
    changePercent: 10,
    observedAtUtc: '2026-12-19T13:00:00.000Z',
    provider: 'coinbase',
    window: '24h',
    observedBasis: 'fetch_time_no_provider_timestamp',
  });
  for (const field of ['open','last','high','low','volume']) {
    assert.equal(field in result, false);
  }
  assert.equal(normalizeCoinbaseMarketStats({open:'100',last:'110'}, 'PI'), null);
  assert.equal(normalizeCoinbaseMarketStats({open:'0',last:'110'}, 'BTC'), null);
  assert.equal(normalizeCoinbaseMarketStats({open:'NaN',last:'110'}, 'BTC'), null);
});


test('Kraken normalizer fails closed for provider errors, malformed tickers, and zero open values', () => {
  assert.deepEqual(normalizeKrakenMarketTickers(null),[]);
  assert.deepEqual(normalizeKrakenMarketTickers({error:['EGeneral:Temporary lockout'],result:{}}),[]);
  assert.deepEqual(normalizeKrakenMarketTickers({error:[],result:{BTCUSD:{o:'0',c:['10']}}}),[]);
});

test('malformed Binance provider responses fail closed', () => {
  assert.deepEqual(normalizeMarketTickers(null),[]);
  assert.deepEqual(normalizeMarketTickers({}),[]);
});


import {
  getMarketIndicatorBarWidth,
  getMarketIndicatorDirection,
  getMarketIndicatorTimestamp,
  isMarketIndicatorSnapshotStale,
  normalizeMarketIndicatorRows,
  normalizeMarketIndicatorsSnapshot,
  resolveMarketIndicatorUpdatedAt,
} from '../lib/market-indicator-presentation.mjs';

test('market indicator presentation accepts Binance close time and Kraken/Coinbase observation time', () => {
  const rows = normalizeMarketIndicatorRows([
    { symbol: 'BTC', changePercent: 2.5, closeTimeUtc: '2026-12-28T11:55:00.000Z', observedAtUtc: '2026-12-28T11:55:00.000Z' },
    { symbol: 'ETH', changePercent: -1.25, observedAtUtc: '2026-12-28T11:56:00.000Z' },
    { symbol: 'SOL', changePercent: 0.5, closeTimeUtc: 'invalid', observedAtUtc: '2026-12-28T11:57:00.000Z' },
  ]);
  assert.deepEqual(rows.map((item) => item.symbol), ['BTC', 'ETH', 'SOL']);
  assert.equal(getMarketIndicatorTimestamp(rows[0]), '2026-12-28T11:55:00.000Z');
  assert.equal(getMarketIndicatorTimestamp(rows[1]), '2026-12-28T11:56:00.000Z');
  assert.equal(getMarketIndicatorTimestamp(rows[2]), '2026-12-28T11:57:00.000Z');
});

test('market indicator presentation drops malformed, duplicate, non-finite and non-allowlisted rows', () => {
  const rows = normalizeMarketIndicatorRows([
    { symbol: 'BTC', changePercent: 2, observedAtUtc: '2026-12-28T11:55:00.000Z' },
    { symbol: 'BTC', changePercent: 3, observedAtUtc: '2026-12-28T11:56:00.000Z' },
    { symbol: 'PI', changePercent: 4, observedAtUtc: '2026-12-28T11:56:00.000Z' },
    { symbol: 'ETH', changePercent: Number.NaN, observedAtUtc: '2026-12-28T11:56:00.000Z' },
    { symbol: 'SOL', changePercent: 1, observedAtUtc: 'invalid' },
    { symbol: 'XRP', changePercent: 1001, observedAtUtc: '2026-12-28T11:56:00.000Z' },
  ]);
  assert.deepEqual(rows.map((item) => item.symbol), ['BTC']);
});

test('market indicator snapshot update time falls back to the newest valid provider observation', () => {
  const markets = [
    { symbol: 'BTC', changePercent: 1, observedAtUtc: '2026-12-28T11:50:00.000Z' },
    { symbol: 'ETH', changePercent: -1, observedAtUtc: '2026-12-28T11:57:00.000Z' },
  ];
  assert.equal(
    resolveMarketIndicatorUpdatedAt('invalid', markets),
    '2026-12-28T11:57:00.000Z',
  );
  assert.equal(
    resolveMarketIndicatorUpdatedAt('2026-12-28T11:58:00.000Z', markets),
    '2026-12-28T11:58:00.000Z',
  );
  const snapshot = normalizeMarketIndicatorsSnapshot({ status: 'connected', markets });
  assert.equal(snapshot.updatedAtUtc, '2026-12-28T11:57:00.000Z');
});

test('market indicator freshness defaults to a 20-minute stale boundary and rejects invalid/future times', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');
  assert.equal(isMarketIndicatorSnapshotStale('2026-12-28T11:50:00.000Z', now), false);
  assert.equal(isMarketIndicatorSnapshotStale('2026-12-28T11:39:00.000Z', now), true);
  assert.equal(isMarketIndicatorSnapshotStale('invalid', now), true);
  assert.equal(isMarketIndicatorSnapshotStale('2026-12-28T12:01:00.000Z', now), true);
});

test('market indicator flat movement is neutral and uses a zero-width bar', () => {
  assert.equal(getMarketIndicatorDirection(2), 'positive');
  assert.equal(getMarketIndicatorDirection(-2), 'negative');
  assert.equal(getMarketIndicatorDirection(0), 'neutral');
  assert.equal(getMarketIndicatorDirection(Number.NaN), 'neutral');
  assert.equal(getMarketIndicatorBarWidth(0), 0);
  assert.equal(getMarketIndicatorBarWidth(-2), 6);
  assert.equal(getMarketIndicatorBarWidth(100), 100);
  assert.equal(getMarketIndicatorBarWidth(Number.NaN), 0);
});
