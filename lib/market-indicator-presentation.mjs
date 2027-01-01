const ALLOWED_SYMBOLS = new Set(['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'ADA', 'DOGE']);

export const MARKET_INDICATOR_STALE_AFTER_MS = 20 * 60 * 1000;
const FUTURE_CLOCK_SKEW_MS = 30 * 1000;

function parseUtc(value) {
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Prefer the exchange close time, but accept observedAtUtc for Kraken and
 * Coinbase fallback responses. Invalid close times do not mask a valid
 * observedAtUtc.
 *
 * @param {unknown} item
 * @returns {string | null}
 */
export function getMarketIndicatorTimestamp(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const closeTimeUtc = parseUtc(item.closeTimeUtc);
  if (closeTimeUtc !== null) return item.closeTimeUtc;
  const observedAtUtc = parseUtc(item.observedAtUtc);
  if (observedAtUtc !== null) return item.observedAtUtc;
  return null;
}

/**
 * Keep a small allowlisted set of percentage-only market observations.
 *
 * @param {unknown} rows
 * @returns {{symbol: string, changePercent: number, closeTimeUtc?: string, observedAtUtc?: string}[]}
 */
export function normalizeMarketIndicatorRows(rows) {
  if (!Array.isArray(rows)) return [];
  const normalized = [];
  const seen = new Set();

  for (const candidate of rows) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const symbol = candidate.symbol;
    const changePercent = candidate.changePercent;
    if (typeof symbol !== 'string' || !ALLOWED_SYMBOLS.has(symbol) || seen.has(symbol)) continue;
    if (typeof changePercent !== 'number' || !Number.isFinite(changePercent) || Math.abs(changePercent) > 1000) continue;
    if (!getMarketIndicatorTimestamp(candidate)) continue;

    seen.add(symbol);
    normalized.push({
      symbol,
      changePercent,
      ...(typeof candidate.closeTimeUtc === 'string' ? { closeTimeUtc: candidate.closeTimeUtc } : {}),
      ...(typeof candidate.observedAtUtc === 'string' ? { observedAtUtc: candidate.observedAtUtc } : {}),
      ...(typeof candidate.provider === 'string' ? { provider: candidate.provider } : {}),
      ...(candidate.window === '24h' || candidate.window === 'since_midnight_utc' ? { window: candidate.window } : {}),
      ...(typeof candidate.observedBasis === 'string' ? { observedBasis: candidate.observedBasis } : {}),
    });
  }

  return normalized;
}

/**
 * Use the API-level update timestamp when valid; otherwise recover it from
 * the newest valid provider observation.
 *
 * @param {unknown} updatedAtUtc
 * @param {unknown} markets
 * @returns {string | null}
 */
export function resolveMarketIndicatorUpdatedAt(updatedAtUtc, markets) {
  if (parseUtc(updatedAtUtc) !== null) return updatedAtUtc;
  if (!Array.isArray(markets)) return null;

  const timestamps = markets
    .map(getMarketIndicatorTimestamp)
    .filter((value) => typeof value === 'string')
    .sort((a, b) => Date.parse(b) - Date.parse(a));
  return timestamps[0] ?? null;
}

/**
 * @param {unknown} updatedAtUtc
 * @param {number} nowMs
 * @param {number} maxAgeMs
 * @returns {boolean}
 */
export function isMarketIndicatorSnapshotStale(
  updatedAtUtc,
  nowMs = Date.now(),
  maxAgeMs = MARKET_INDICATOR_STALE_AFTER_MS,
) {
  const updatedAt = parseUtc(updatedAtUtc);
  if (updatedAt === null || !Number.isFinite(nowMs) || !Number.isFinite(maxAgeMs) || maxAgeMs < 0) return true;
  const ageMs = nowMs - updatedAt;
  return ageMs < -FUTURE_CLOCK_SKEW_MS || ageMs > maxAgeMs;
}

/** @param {number} changePercent */
export function getMarketIndicatorDirection(changePercent) {
  if (!Number.isFinite(changePercent)) return 'neutral';
  if (changePercent > 0) return 'positive';
  if (changePercent < 0) return 'negative';
  return 'neutral';
}

/** @param {number} changePercent */
export function getMarketIndicatorBarWidth(changePercent) {
  if (!Number.isFinite(changePercent)) return 0;
  return Math.max(0, Math.min(100, Math.abs(changePercent) * 3));
}

/**
 * @param {unknown} value
 * @returns {{
 *   status: 'connected' | 'partial',
 *   source?: string,
 *   fetchedAtUtc?: string,
 *   updatedAtUtc: string,
 *   coverage?: {availableSymbols?: number, requestedSymbols?: number, partial?: boolean, missingSymbols?: string[]},
 *   markets: {symbol: string, changePercent: number, closeTimeUtc?: string, observedAtUtc?: string}[]
 * } | null}
 */
export function normalizeMarketIndicatorsSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || (value.status !== 'connected' && value.status !== 'partial')) return null;
  const markets = normalizeMarketIndicatorRows(value.markets);
  if (markets.length === 0) return null;
  const updatedAtUtc = resolveMarketIndicatorUpdatedAt(value.updatedAtUtc, markets);
  if (!updatedAtUtc) return null;

  const rawCoverage = value.coverage && typeof value.coverage === 'object' && !Array.isArray(value.coverage)
    ? value.coverage
    : null;
  const coverage = rawCoverage
    ? {
        ...(Number.isFinite(rawCoverage.availableSymbols) ? { availableSymbols: rawCoverage.availableSymbols } : {}),
        ...(Number.isFinite(rawCoverage.requestedSymbols) ? { requestedSymbols: rawCoverage.requestedSymbols } : {}),
        ...(typeof rawCoverage.partial === 'boolean' ? { partial: rawCoverage.partial } : {}),
        ...(Array.isArray(rawCoverage.missingSymbols)
          ? { missingSymbols: rawCoverage.missingSymbols.filter((item) => typeof item === 'string' && ALLOWED_SYMBOLS.has(item)) }
          : {}),
      }
    : undefined;

  // Derive partial from the rows themselves too: a payload claiming
  // "connected" while symbols are missing is still partial coverage.
  const partial = value.status === 'partial' || coverage?.partial === true || markets.length < ALLOWED_SYMBOLS.size;
  return {
    status: partial ? 'partial' : 'connected',
    ...(typeof value.source === 'string' ? { source: value.source } : {}),
    ...(typeof value.fetchedAtUtc === 'string' && parseUtc(value.fetchedAtUtc) !== null
      ? { fetchedAtUtc: value.fetchedAtUtc }
      : {}),
    updatedAtUtc,
    ...(typeof value.oldestObservedAtUtc === 'string' && parseUtc(value.oldestObservedAtUtc) !== null
      ? { oldestObservedAtUtc: value.oldestObservedAtUtc }
      : {}),
    ...(typeof value.marketWindow === 'string' ? { marketWindow: value.marketWindow } : {}),
    coverage: { ...(coverage ?? {}), availableSymbols: markets.length, requestedSymbols: ALLOWED_SYMBOLS.size, partial },
    markets,
  };
}
