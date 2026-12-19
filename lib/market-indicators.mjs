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

// Both endpoints expose the same public Spot ticker contract. Keep the
// market-data-only host first; use the public REST host only as failover.
export const MARKET_DATA_ENDPOINTS = Object.freeze([
  'https://data-api.binance.vision/api/v3/ticker/24hr',
  'https://api.binance.com/api/v3/ticker/24hr',
]);

/**
 * Keep only an allowlisted set of public 24-hour ticker changes.
 * No exact quote price or portfolio value is returned to the UI.
 *
 * @param {unknown} payload
 * @returns {{symbol: string, changePercent: number, closeTimeUtc: string}[]}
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
    if (!Number.isFinite(closeTime) || closeTime <= 0) continue;

    normalized.push({
      symbol: symbol.replace(/USDT$/, ''),
      changePercent,
      closeTimeUtc: new Date(closeTime).toISOString(),
    });
  }

  const order = new Map(MARKET_INDICATOR_SYMBOLS.map((symbol, index) => [symbol.replace(/USDT$/, ''), index]));
  return normalized.sort((a, b) => order.get(a.symbol) - order.get(b.symbol));
}

/**
 * Fetch a bounded set of public 24-hour tickers with one documented host
 * fallback. The helper never fetches quote prices into its return value.
 *
 * @param {{fetchImpl?: typeof fetch, timeoutMs?: number}} options
 * @returns {Promise<{markets: ReturnType<typeof normalizeMarketTickers>, sourceHost: string | null, errorCode: string | null}>}
 */
export async function fetchMarketTickersWithFallback({
  fetchImpl = fetch,
  timeoutMs = 2500,
} = {}) {
  let errorCode = 'MARKET_SOURCE_UNAVAILABLE';

  for (const endpoint of MARKET_DATA_ENDPOINTS) {
    const url = new URL(endpoint);
    url.searchParams.set('symbols', JSON.stringify(MARKET_INDICATOR_SYMBOLS));

    try {
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        next: { revalidate: 300 },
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

      const markets = normalizeMarketTickers(payload);
      if (markets.length === 0) {
        errorCode = 'MARKET_DATA_EMPTY';
        continue;
      }

      return { markets, sourceHost: url.hostname, errorCode: null };
    } catch (error) {
      errorCode = error instanceof Error && error.name === 'TimeoutError'
        ? 'MARKET_SOURCE_TIMEOUT'
        : 'MARKET_FETCH_FAILED';
    }
  }

  return { markets: [], sourceHost: null, errorCode };
}
