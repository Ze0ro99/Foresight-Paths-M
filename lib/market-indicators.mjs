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
export function normalizeMarketTickers(payload) {
  if (!Array.isArray(payload)) return [];

  const normalized = [];
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const symbol = item.symbol;
    if (typeof symbol !== 'string' || !ALLOWED_SYMBOLS.has(symbol)) continue;

    const changePercent = Number(item.priceChangePercent);
    const closeTime = Number(item.closeTime);
    if (!Number.isFinite(changePercent) || Math.abs(changePercent) > 1000) continue;
    if (!Number.isFinite(closeTime) || closeTime <= 0 || closeTime > 8640000000000000) continue;

    const timestamp = new Date(closeTime).toISOString();
    normalized.push({
      symbol: symbol.replace(/USDT$/, ''),
      changePercent,
      closeTimeUtc: timestamp,
      observedAtUtc: timestamp,
    });
  }

  const order = new Map(MARKET_INDICATOR_SYMBOLS.map((symbol, index) => [symbol.replace(/USDT$/, ''), index]));
  return normalized.sort((a, b) => order.get(a.symbol) - order.get(b.symbol));
}

/**
 * Normalize Kraken's public 24-hour ticker snapshot to percentage changes only.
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
    normalized.push({ symbol, changePercent, observedAtUtc });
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

  return { symbol, changePercent, observedAtUtc };
}

/**
 * Fetch bounded public data with regional fallbacks. Coinbase's seven product
 * requests run in parallel after the first three provider attempts, keeping the
 * total route runtime under the ten-second platform limit in the worst case.
 *
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number}} options
 * @returns {Promise<{markets: Array<{symbol:string,changePercent:number,observedAtUtc:string,closeTimeUtc?:string}>, sourceHost: string | null, provider: string | null, errorCode: string | null}>}
 */
export async function fetchMarketTickersWithFallback({
  fetchImpl = fetch,
  timeoutMs = 1800,
} = {}) {
  let errorCode = 'MARKET_SOURCE_UNAVAILABLE';
  const sources = [
    ...MARKET_DATA_ENDPOINTS.map(endpoint => ({ provider: 'binance', endpoint })),
    { provider: 'kraken', endpoint: MARKET_DATA_KRAKEN_ENDPOINT },
  ];

  for (const source of sources) {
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

      return { markets, sourceHost: url.hostname, provider: source.provider, errorCode: null };
    } catch (error) {
      errorCode = error instanceof Error && error.name === 'TimeoutError'
        ? 'MARKET_SOURCE_TIMEOUT'
        : 'MARKET_FETCH_FAILED';
    }
  }

  const coinbase = await Promise.all(COINBASE_MARKET_PRODUCTS.map(async product => {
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

  const markets = coinbase.map(result => result.market).filter(Boolean);
  if (markets.length > 0) {
    return {
      markets,
      sourceHost: new URL(MARKET_DATA_COINBASE_ENDPOINT).hostname,
      provider: 'coinbase',
      errorCode: null,
    };
  }

  const failed = coinbase.find(result => result.errorCode);
  return {
    markets: [],
    sourceHost: null,
    provider: null,
    errorCode: failed?.errorCode || errorCode || 'MARKET_SOURCE_UNAVAILABLE',
  };
}
