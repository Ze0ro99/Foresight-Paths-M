export const MARKET_INDICATOR_SYMBOLS = Object.freeze([
  'BTCUSDT',
  'ETHUSDT',
  'BNBUSDT',
  'SOLUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
]);

const ALLOWED_SYMBOLS = new Set(MARKET_INDICATOR_SYMBOLS);

// Unauthenticated public market-data sources. The Worker tries Binance first,
// then Kraken, then Coinbase. Exact provider prices are used only server-side
// to derive percentage movements and are never returned to clients.
export const MARKET_DATA_ENDPOINTS = Object.freeze([
  'https://data-api.binance.vision/api/v3/ticker/24hr',
  'https://api.binance.com/api/v3/ticker/24hr',
]);
export const MARKET_DATA_KRAKEN_ENDPOINT = 'https://api.kraken.com/0/public/Ticker';
export const KRAKEN_MARKET_PAIRS = Object.freeze([
  'XBTUSD',
  'ETHUSD',
  'BNBUSD',
  'SOLUSD',
  'XRPUSD',
  'ADAUSD',
  'DOGEUSD',
]);
export const MARKET_DATA_COINBASE_ENDPOINT = 'https://api.exchange.coinbase.com/products';
export const COINBASE_MARKET_PRODUCTS = Object.freeze([
  { symbol: 'BTC', productId: 'BTC-USD' },
  { symbol: 'ETH', productId: 'ETH-USD' },
  { symbol: 'BNB', productId: 'BNB-USD' },
  { symbol: 'SOL', productId: 'SOL-USD' },
  { symbol: 'XRP', productId: 'XRP-USD' },
  { symbol: 'ADA', productId: 'ADA-USD' },
  { symbol: 'DOGE', productId: 'DOGE-USD' },
]);

const KRAKEN_PAIR_SYMBOLS = Object.freeze({
  XXBTZUSD: 'BTC',
  XBTUSD: 'BTC',
  XETHZUSD: 'ETH',
  ETHUSD: 'ETH',
  BNBUSD: 'BNB',
  SOLUSD: 'SOL',
  XXRPZUSD: 'XRP',
  XRPUSD: 'XRP',
  ADAUSD: 'ADA',
  XDGUSD: 'DOGE',
  DOGEUSD: 'DOGE',
});

/**
 * Keep only an allowlisted set of Binance public 24-hour ticker changes.
 *
 * @param {unknown} payload
 * @returns {{symbol: string, changePercent: number, closeTimeUtc: string, observedAtUtc: string}[]}
 */
export const MARKET_TICKER_MAX_AGE_MS = 15 * 60 * 1000;
export const MARKET_OBSERVATION_SPREAD_PARTIAL_MS = 20 * 60 * 1000;
const MARKET_TICKER_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

export function normalizeMarketTickers(payload, nowMs = Date.now()) {
  if (!Array.isArray(payload)) return [];
  const clockMs = Number.isFinite(nowMs) ? nowMs : Date.now();

  const normalized = [];
  const seen = new Set();
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const symbol = item.symbol;
    if (typeof symbol !== 'string' || !ALLOWED_SYMBOLS.has(symbol) || seen.has(symbol)) continue;

    const changePercent = Number(item.priceChangePercent);
    const closeTime = Number(item.closeTime);
    if (!Number.isFinite(changePercent) || Math.abs(changePercent) > 1000) continue;
    if (!Number.isFinite(closeTime) || closeTime <= 0 || closeTime > 8640000000000000) continue;
    // A frozen/cached upstream ticker must not be dressed as a live
    // connected market: a closeTime far in the past (or implausibly in
    // the future) is dropped so Kraken/Coinbase can fill that symbol
    // and coverage reports partial if nobody can. The symbol is only
    // marked seen after validation, so an invalid first duplicate can
    // no longer bury a valid second row for the same symbol.
    if (closeTime < clockMs - MARKET_TICKER_MAX_AGE_MS
      || closeTime > clockMs + MARKET_TICKER_MAX_FUTURE_SKEW_MS) continue;
    seen.add(symbol);

    const timestamp = new Date(closeTime).toISOString();
    normalized.push({
      symbol: symbol.replace(/USDT$/, ''),
      changePercent,
      closeTimeUtc: timestamp,
      observedAtUtc: timestamp,
      provider: 'binance',
      window: '24h',
      observedBasis: 'provider_close_time',
    });
  }

  const order = new Map(MARKET_INDICATOR_SYMBOLS.map((symbol, index) => [symbol.replace(/USDT$/, ''), index]));
  return normalized.sort((a, b) => order.get(a.symbol) - order.get(b.symbol));
}

/**
 * Normalize Kraken's public ticker snapshot to percentage changes only.
 * Kraken's `o` is today's opening price (today starts midnight UTC), NOT a
 * rolling 24h open — rows are labelled window 'since_midnight_utc' so they
 * are never compared as if equal to Binance/Coinbase 24h rows, especially
 * just after midnight UTC when the Kraken move is near 0% by construction.
 * Kraken/Coinbase carry no provider timestamp here: observedAtUtc is fetch
 * time and is labelled as such.
 *
 * @param {unknown} payload
 * @param {string} observedAtUtc
 * @returns {{symbol: string, changePercent: number, observedAtUtc: string}[]}
 */
export function normalizeKrakenMarketTickers(payload, observedAtUtc = new Date().toISOString()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  if (!Array.isArray(payload.error) || payload.error.length > 0) return [];
  if (!payload.result || typeof payload.result !== 'object' || Array.isArray(payload.result)) return [];

  const normalized = [];
  const seen = new Set();
  for (const [pair, ticker] of Object.entries(payload.result)) {
    const symbol = KRAKEN_PAIR_SYMBOLS[pair];
    if (!symbol || seen.has(symbol) || !ticker || typeof ticker !== 'object') continue;

    const open = Number(ticker.o);
    const last = Number(Array.isArray(ticker.c) ? ticker.c[0] : NaN);
    if (!Number.isFinite(open) || open <= 0 || !Number.isFinite(last) || last <= 0) continue;

    const changePercent = ((last - open) / open) * 100;
    if (!Number.isFinite(changePercent) || Math.abs(changePercent) > 1000) continue;

    seen.add(symbol);
    normalized.push({
      symbol, changePercent, observedAtUtc,
      provider: 'kraken', window: 'since_midnight_utc',
      observedBasis: 'fetch_time_no_provider_timestamp',
    });
  }

  const order = new Map(MARKET_INDICATOR_SYMBOLS.map((symbol, index) => [symbol.replace(/USDT$/, ''), index]));
  return normalized.sort((a, b) => order.get(a.symbol) - order.get(b.symbol));
}

/**
 * Normalize Coinbase Exchange's public product stats to percentage movements.
 * Exact opening and last prices remain server-side.
 *
 * @param {unknown} payload
 * @param {string} symbol
 * @param {string} observedAtUtc
 * @returns {{symbol: string, changePercent: number, observedAtUtc: string} | null}
 */
export function normalizeCoinbaseMarketStats(payload, symbol, observedAtUtc = new Date().toISOString()) {
  if (!ALLOWED_SYMBOLS.has(symbol + 'USDT')) return null;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;

  const open = Number(payload.open);
  const last = Number(payload.last);
  if (!Number.isFinite(open) || open <= 0 || !Number.isFinite(last) || last <= 0) return null;

  const changePercent = ((last - open) / open) * 100;
  if (!Number.isFinite(changePercent) || Math.abs(changePercent) > 1000) return null;

  return {
    symbol, changePercent, observedAtUtc,
    provider: 'coinbase', window: '24h',
    observedBasis: 'fetch_time_no_provider_timestamp',
  };
}

/**
 * Fetch bounded public data with regional fallbacks, completing partial
 * coverage instead of stopping at the first provider that answers.
 *
 * A provider that returns only some symbols (the buried-event failure:
 * one symbol answered, the rest silently missing) no longer ends the
 * search: missing symbols are filled from the next sources in order
 * (Binance hosts, then Kraken, then Coinbase for still-missing symbols
 * only), earlier providers keep priority per symbol, and the result
 * honestly reports `partial` plus `missingSymbols` when coverage is
 * still incomplete after every source. Coinbase's per-symbol requests
 * run in parallel, keeping the route inside its platform time limit.
 *
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number}} options
 * @returns {Promise<{markets: Array<{symbol:string,changePercent:number,observedAtUtc:string,closeTimeUtc?:string,provider?:string,window?:string,observedBasis?:string}>, sourceHost: string | null, provider: string | null, providers: string[], sourceHosts: string[], partial: boolean, missingSymbols: string[], oldestObservedAtUtc: string | null, observationSpreadMs: number | null, windows: string[], errorCode: string | null}>}
 */
export async function fetchMarketTickersWithFallback({
  fetchImpl = fetch,
  timeoutMs = 1800,
} = {}) {
  let errorCode = 'MARKET_SOURCE_UNAVAILABLE';
  const bySymbol = new Map();
  const providers = [];
  const sourceHosts = [];
  const wantedSymbols = MARKET_INDICATOR_SYMBOLS.map((symbol) => symbol.replace(/USDT$/, ''));
  const missingSymbols = () => wantedSymbols.filter((symbol) => !bySymbol.has(symbol));
  const absorb = (markets, provider, sourceHost) => {
    let added = 0;
    for (const market of markets) {
      if (!bySymbol.has(market.symbol)) {
        bySymbol.set(market.symbol, market);
        added += 1;
      }
    }
    if (added > 0) {
      if (!providers.includes(provider)) providers.push(provider);
      if (!sourceHosts.includes(sourceHost)) sourceHosts.push(sourceHost);
    }
    return added;
  };
  const finish = () => {
    const order = new Map(wantedSymbols.map((symbol, index) => [symbol, index]));
    const markets = [...bySymbol.values()].sort((a, b) => order.get(a.symbol) - order.get(b.symbol));
    const missing = missingSymbols();
    // One fresh symbol must not mask stale others: disclose the oldest
    // observation and the spread, and call a wide spread partial.
    const observedMs = markets.map((m) => Date.parse(m.observedAtUtc)).filter(Number.isFinite);
    const oldestMs = observedMs.length ? Math.min(...observedMs) : null;
    const newestMs = observedMs.length ? Math.max(...observedMs) : null;
    const observationSpreadMs = oldestMs !== null && newestMs !== null ? newestMs - oldestMs : null;
    const wideSpread = observationSpreadMs !== null && observationSpreadMs > MARKET_OBSERVATION_SPREAD_PARTIAL_MS;
    return {
      markets,
      sourceHost: sourceHosts[0] ?? null,
      provider: providers[0] ?? null,
      providers,
      sourceHosts,
      partial: missing.length > 0 || wideSpread,
      missingSymbols: missing,
      oldestObservedAtUtc: oldestMs !== null ? new Date(oldestMs).toISOString() : null,
      observationSpreadMs,
      windows: [...new Set(markets.map((m) => m.window).filter(Boolean))],
      errorCode: markets.length > 0 ? null : errorCode,
    };
  };

  const sources = [
    ...MARKET_DATA_ENDPOINTS.map(endpoint => ({ provider: 'binance', endpoint })),
    { provider: 'kraken', endpoint: MARKET_DATA_KRAKEN_ENDPOINT },
  ];

  for (const source of sources) {
    if (missingSymbols().length === 0) break;
    const url = new URL(source.endpoint);
    if (source.provider === 'kraken') {
      url.searchParams.set('pair', KRAKEN_MARKET_PAIRS.join(','));
    } else {
      url.searchParams.set('symbols', JSON.stringify(MARKET_INDICATOR_SYMBOLS));
    }

    try {
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        errorCode = response.status === 429
          ? 'MARKET_SOURCE_RATE_LIMITED'
          : 'MARKET_SOURCE_HTTP_' + response.status;
        continue;
      }

      let payload;
      try {
        payload = await response.json();
      } catch {
        errorCode = 'MARKET_INVALID_RESPONSE';
        continue;
      }

      const observedAtUtc = new Date().toISOString();
      const markets = source.provider === 'kraken'
        ? normalizeKrakenMarketTickers(payload, observedAtUtc)
        : normalizeMarketTickers(payload);
      if (markets.length === 0) {
        errorCode = 'MARKET_DATA_EMPTY';
        continue;
      }

      // Absorb what this source has, then keep going for the rest.
      absorb(markets, source.provider, url.hostname);
    } catch (error) {
      errorCode = error instanceof Error && error.name === 'TimeoutError'
        ? 'MARKET_SOURCE_TIMEOUT'
        : 'MARKET_FETCH_FAILED';
    }
  }

  const stillMissing = new Set(missingSymbols());
  if (stillMissing.size > 0) {
    const coinbaseProducts = COINBASE_MARKET_PRODUCTS.filter(
      (product) => stillMissing.has(product.symbol),
    );
    const coinbase = await Promise.all(coinbaseProducts.map(async product => {
      const url = new URL('/products/' + product.productId + '/stats', MARKET_DATA_COINBASE_ENDPOINT);
      try {
        const response = await fetchImpl(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          return { market: null, errorCode: response.status === 429 ? 'MARKET_SOURCE_RATE_LIMITED' : 'MARKET_SOURCE_HTTP_' + response.status };
        }
        let payload;
        try {
          payload = await response.json();
        } catch {
          return { market: null, errorCode: 'MARKET_INVALID_RESPONSE' };
        }
        return {
          market: normalizeCoinbaseMarketStats(payload, product.symbol),
          errorCode: null,
        };
      } catch (error) {
        return {
          market: null,
          errorCode: error instanceof Error && error.name === 'TimeoutError'
            ? 'MARKET_SOURCE_TIMEOUT'
            : 'MARKET_FETCH_FAILED',
        };
      }
    }));

    absorb(
      coinbase.map(result => result.market).filter(Boolean),
      'coinbase',
      new URL(MARKET_DATA_COINBASE_ENDPOINT).hostname,
    );
    const failed = coinbase.find(result => result.errorCode);
    if (failed) errorCode = failed.errorCode;
  }

  return finish();
}
