/**
 * Dollar-stress index — a descriptive, source-backed gauge, NOT a collapse
 * probability and NOT a forecast. Every input is a free, keyless, public
 * source; every weight and scaling rule is declared here and echoed by the
 * API so the number can be reproduced by hand from the published inputs.
 *
 * Components (weights sum to 100; missing components renormalize and the
 * coverage is reported — a partial index is labelled partial, never padded):
 *  - fxBasket (40): USD value change vs an equal-weight basket of EUR, GBP,
 *    JPY, CHF, CNY, CAD, AUD from ECB daily reference rates (via the free
 *    Frankfurter API). USD depreciation raises stress.
 *  - gold (30): PAXG/USD daily closes from Kraken's public OHLC (PAXG is a
 *    gold-backed token, used and labelled as a gold proxy, not spot XAU).
 *    Gold rising against the dollar raises stress.
 *  - publicDebt (20): year-over-year growth of total US public debt
 *    outstanding (US Treasury Fiscal Data, debt_to_penny). Structural, slow.
 *  - stablecoinPar (10): USDT/USD deviation below par on Kraken's public
 *    ticker. A depeg below $1 raises stress.
 *
 * Only percentage movements and scores leave the server; no absolute FX,
 * gold or debt levels are returned, matching the app's percentage-only
 * market presentation.
 */

export const DOLLAR_STRESS_WEIGHTS = Object.freeze({
  fxBasket: 40,
  gold: 30,
  publicDebt: 20,
  stablecoinPar: 10,
});

export const FX_BASKET_CURRENCIES = Object.freeze(['EUR', 'GBP', 'JPY', 'CHF', 'CNY', 'CAD', 'AUD']);

/**
 * Per-component freshness bounds (days since the component's own asOf).
 * A frozen upstream (ECB holiday stretch, a halted Kraken pair, a Treasury
 * publishing pause) must be labelled stale and excluded from the score
 * instead of silently anchoring the index at an old value. Bounds reflect
 * each source's real cadence: ECB reference rates are business-daily
 * (weekends/holidays), Kraken daily candles roll daily, Treasury
 * debt_to_penny is business-daily with a short lag, and the stablecoin
 * ticker is fetched live so anything older than a day is not current.
 */
export const DOLLAR_STRESS_MAX_AGE_DAYS = Object.freeze({
  fxBasket: 7,
  gold: 4,
  publicDebt: 14,
  stablecoinPar: 1,
});

/**
 * Annotate one component with its freshness against its bound.
 * A component without a parseable asOf cannot prove freshness and is
 * treated as stale ('unknown' age), never assumed current.
 */
export function dollarStressComponentFreshness(id, component, now = new Date()) {
  const maxAgeDays = DOLLAR_STRESS_MAX_AGE_DAYS[id] ?? null;
  const asOfMs = component && typeof component.asOf === 'string' ? Date.parse(component.asOf) : NaN;
  if (!Number.isFinite(asOfMs) || maxAgeDays === null) {
    return { freshness: 'stale', stale: true, ageDays: null, maxAgeDays };
  }
  const ageDays = Math.max(0, (now.getTime() - asOfMs) / 86400000);
  const stale = ageDays > maxAgeDays || asOfMs > now.getTime() + 86400000;
  return {
    freshness: stale ? 'stale' : 'fresh',
    stale,
    ageDays: round2(ageDays),
    maxAgeDays,
  };
}

/** Return a copy of components with freshness fields attached (nulls kept). */
export function annotateDollarStressFreshness(components, now = new Date()) {
  return Object.fromEntries(
    Object.keys(DOLLAR_STRESS_WEIGHTS).map((id) => {
      const component = components?.[id] ?? null;
      return [id, component === null
        ? null
        : { ...component, ...dollarStressComponentFreshness(id, component, now) }];
    }),
  );
}

export const DOLLAR_STRESS_SOURCES = Object.freeze({
  fxBasket: 'ECB daily reference rates via Frankfurter (api.frankfurter.dev)',
  gold: 'Kraken public OHLC, PAXG/USD daily closes (gold-backed token proxy)',
  publicDebt: 'US Treasury Fiscal Data, Debt to the Penny (api.fiscaldata.treasury.gov)',
  stablecoinPar: 'Kraken public ticker, USDT/USD',
});

const clampScore = (value) => Math.min(100, Math.max(0, value));
const round2 = (value) => Math.round(value * 100) / 100;

export function dollarStressBand(score) {
  if (!Number.isFinite(score)) return 'unavailable';
  if (score < 35) return 'calm';
  if (score < 55) return 'watch';
  if (score < 70) return 'elevated';
  if (score < 85) return 'high';
  return 'severe';
}

/**
 * USD depreciation (%) vs the basket between two ECB reference snapshots.
 * Rates are foreign-currency units per 1 USD, so a falling rate means a
 * weaker dollar: depreciation per currency = (1 - now/then) * 100.
 * The basket figure is the geometric-mean ratio across available currencies.
 */
export function fxBasketDepreciationPercent(thenRates, nowRates) {
  if (!thenRates || !nowRates || typeof thenRates !== 'object' || typeof nowRates !== 'object') return null;
  let logSum = 0;
  let counted = 0;
  for (const currency of FX_BASKET_CURRENCIES) {
    const then = Number(thenRates[currency]);
    const now = Number(nowRates[currency]);
    if (!Number.isFinite(then) || then <= 0 || !Number.isFinite(now) || now <= 0) continue;
    logSum += Math.log(now / then);
    counted += 1;
  }
  if (counted < 4) return null;
  return { depreciationPercent: (1 - Math.exp(logSum / counted)) * 100, currencies: counted };
}

/** fx sub-score: ±10% depreciation over 30d spans 0..100; ±20% over 90d. */
export function fxBasketScore(depreciation30d, depreciation90d) {
  const parts = [];
  if (Number.isFinite(depreciation30d)) parts.push({ weight: 0.6, score: clampScore(50 + 5 * depreciation30d) });
  if (Number.isFinite(depreciation90d)) parts.push({ weight: 0.4, score: clampScore(50 + 2.5 * depreciation90d) });
  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  return parts.reduce((sum, part) => sum + part.weight * part.score, 0) / totalWeight;
}

/** Percentage change between the close `daysAgo` entries back and the last close. */
export function closeChangePercent(closes, daysAgo) {
  if (!Array.isArray(closes) || closes.length <= daysAgo) return null;
  const now = Number(closes[closes.length - 1]);
  const then = Number(closes[closes.length - 1 - daysAgo]);
  if (!Number.isFinite(now) || now <= 0 || !Number.isFinite(then) || then <= 0) return null;
  return ((now - then) / then) * 100;
}

/** gold sub-score: ±20% over 30d spans 0..100; ±40% over 90d. */
export function goldScore(change30d, change90d) {
  const parts = [];
  if (Number.isFinite(change30d)) parts.push({ weight: 0.6, score: clampScore(50 + 2.5 * change30d) });
  if (Number.isFinite(change90d)) parts.push({ weight: 0.4, score: clampScore(50 + 1.25 * change90d) });
  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  return parts.reduce((sum, part) => sum + part.weight * part.score, 0) / totalWeight;
}

/** debt sub-score: 2%/yr growth -> 0, 6%/yr -> 50, 10%/yr -> 100 (linear). */
export function publicDebtScore(yoyGrowthPercent) {
  if (!Number.isFinite(yoyGrowthPercent)) return null;
  return clampScore((yoyGrowthPercent - 2) * 12.5);
}

/** stablecoin sub-score: <=0.05% below par -> 0, 0.5% below par -> 100. */
export function stablecoinParScore(deviationBelowParPercent) {
  if (!Number.isFinite(deviationBelowParPercent)) return null;
  return clampScore(((deviationBelowParPercent - 0.05) / 0.45) * 100);
}

/**
 * Combine component scores with the declared weights. Requires at least two
 * components including one market component (fxBasket or gold); otherwise
 * the index is honestly unavailable rather than extrapolated from one input.
 */
export function combineDollarStressIndex(components, now = new Date()) {
  // Stale (or untimestamped) components are excluded from the score and
  // reported, so a frozen source cannot silently anchor the index.
  const staleComponents = Object.keys(DOLLAR_STRESS_WEIGHTS).filter(
    (id) => Number.isFinite(components?.[id]?.score) &&
      dollarStressComponentFreshness(id, components[id], now).stale,
  );
  const present = Object.entries(DOLLAR_STRESS_WEIGHTS)
    .filter(([id]) => Number.isFinite(components?.[id]?.score) && !staleComponents.includes(id))
    .map(([id, weight]) => ({ id, weight, score: clampScore(components[id].score) }));
  const hasMarket = present.some(({ id }) => id === 'fxBasket' || id === 'gold');
  if (present.length < 2 || !hasMarket) return null;
  const coveredWeight = present.reduce((sum, part) => sum + part.weight, 0);
  const score = present.reduce((sum, part) => sum + part.weight * part.score, 0) / coveredWeight;
  return {
    score: round2(score),
    band: dollarStressBand(score),
    coveredWeight,
    totalWeight: 100,
    partial: coveredWeight < 100,
    staleComponents,
    effectiveWeights: Object.fromEntries(
      present.map(({ id, weight }) => [id, round2((weight / coveredWeight) * 100)]),
    ),
  };
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

async function fetchJson(fetchImpl, url, timeoutMs) {
  const response = await fetchImpl(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error('upstream ' + response.status);
  return response.json();
}

/** ECB reference rates for the last ~100 days; picks nearest available dates. */
export async function fetchFxBasketComponent({ fetchImpl = fetch, timeoutMs = 4000, now = new Date() } = {}) {
  const start = new Date(now.getTime() - 100 * 86400000);
  const url = new URL(
    '/v1/' + isoDate(start) + '..' + isoDate(now),
    'https://api.frankfurter.dev',
  );
  url.searchParams.set('base', 'USD');
  url.searchParams.set('symbols', FX_BASKET_CURRENCIES.join(','));
  const payload = await fetchJson(fetchImpl, url, timeoutMs);
  const ratesByDate = payload?.rates;
  if (!ratesByDate || typeof ratesByDate !== 'object') return null;
  const dates = Object.keys(ratesByDate).filter((date) => Number.isFinite(Date.parse(date))).sort();
  if (dates.length < 20) return null;
  const latestDate = dates[dates.length - 1];
  const pickAtLeastDaysBefore = (days) => {
    const target = Date.parse(latestDate) - days * 86400000;
    let best = null;
    for (const date of dates) {
      if (Date.parse(date) <= target) best = date;
      else break;
    }
    return best;
  };
  // A picked comparison date must actually be ~30/90 days before the
  // latest rate: across a publishing gap the nearest older date could
  // be far older, and the move would be labelled 30d/90d it is not.
  const withinSpan = (date, days, toleranceDays) => date !== null
    && (Date.parse(latestDate) - Date.parse(date)) / 86400000 <= days + toleranceDays
    ? date
    : null;
  const date30 = withinSpan(pickAtLeastDaysBefore(30), 30, 7);
  const date90 = withinSpan(pickAtLeastDaysBefore(90), 90, 10);
  const dep30 = date30 ? fxBasketDepreciationPercent(ratesByDate[date30], ratesByDate[latestDate]) : null;
  const dep90 = date90 ? fxBasketDepreciationPercent(ratesByDate[date90], ratesByDate[latestDate]) : null;
  const score = fxBasketScore(dep30?.depreciationPercent, dep90?.depreciationPercent);
  if (score === null) return null;
  return {
    score: round2(score),
    asOf: latestDate,
    inputs: {
      usdDepreciation30dPercent: dep30 ? round2(dep30.depreciationPercent) : null,
      usdDepreciation90dPercent: dep90 ? round2(dep90.depreciationPercent) : null,
      basketCurrencies: dep30?.currencies ?? dep90?.currencies ?? null,
      window30dFrom: date30,
      window90dFrom: date90,
    },
  };
}

/** Kraken daily PAXG/USD closes (gold-backed token proxy) + USDT/USD par. */
export async function fetchKrakenComponents({ fetchImpl = fetch, timeoutMs = 4000, now = new Date() } = {}) {
  const [ohlc, ticker] = await Promise.allSettled([
    fetchJson(fetchImpl, 'https://api.kraken.com/0/public/OHLC?pair=PAXGUSD&interval=1440', timeoutMs),
    fetchJson(fetchImpl, 'https://api.kraken.com/0/public/Ticker?pair=USDTUSD', timeoutMs),
  ]);

  let gold = null;
  if (ohlc.status === 'fulfilled' && Array.isArray(ohlc.value?.error) && ohlc.value.error.length === 0) {
    const rows = ohlc.value?.result?.PAXGUSD;
    if (Array.isArray(rows) && rows.length > 31) {
      // Keep timestamp+close pairs together, sorted and deduped. The
      // previous closes-only filter silently shifted the 30/90-day
      // windows when a row was invalid, and paired an older close with
      // the newest row's timestamp as asOf — a stale value dressed as
      // current. The newest row itself must carry a valid close.
      const byTimestamp = new Map();
      for (const row of rows) {
        const timestamp = Number(row?.[0]);
        const close = Number(row?.[4]);
        if (Number.isFinite(timestamp) && timestamp > 0
          && Number.isFinite(close) && close > 0) {
          byTimestamp.set(timestamp, close);
        }
      }
      const sortedTimestamps = [...byTimestamp.keys()].sort((a, b) => a - b);
      const lastTimestamp = sortedTimestamps[sortedTimestamps.length - 1];
      const newestRowTimestamp = Math.max(
        ...rows.map((row) => Number(row?.[0])).filter((value) => Number.isFinite(value)),
      );
      // Windows by calendar span, not entry count: missing daily
      // candles silently stretched a "30d" change over more days.
      // The comparison candle must sit within tolerance of the target
      // date, and its date is disclosed like the FX windows.
      const changeOverDays = (days, toleranceDays) => {
        const target = lastTimestamp - days * 86400;
        let best = null;
        for (const timestamp of sortedTimestamps) {
          if (timestamp <= target) best = timestamp;
          else break;
        }
        if (best === null || target - best > toleranceDays * 86400) return null;
        const then = byTimestamp.get(best);
        const nowClose = byTimestamp.get(lastTimestamp);
        if (!Number.isFinite(then) || then <= 0 || !Number.isFinite(nowClose) || nowClose <= 0) return null;
        return {
          percent: ((nowClose - then) / then) * 100,
          from: new Date(best * 1000).toISOString().slice(0, 10),
        };
      };
      const change30 = changeOverDays(30, 4);
      const change90 = changeOverDays(90, 7);
      const score = goldScore(change30?.percent, change90?.percent);
      if (score !== null && Number.isFinite(lastTimestamp)
        && lastTimestamp === newestRowTimestamp) {
        gold = {
          score: round2(score),
          asOf: new Date(lastTimestamp * 1000).toISOString(),
          inputs: {
            goldProxyChange30dPercent: change30 === null ? null : round2(change30.percent),
            goldProxyChange90dPercent: change90 === null ? null : round2(change90.percent),
            window30dFrom: change30?.from ?? null,
            window90dFrom: change90?.from ?? null,
          },
        };
      }
    }
  }

  let stablecoinPar = null;
  if (ticker.status === 'fulfilled' && Array.isArray(ticker.value?.error) && ticker.value.error.length === 0) {
    const entry = Object.values(ticker.value?.result ?? {})[0];
    const last = Number(Array.isArray(entry?.c) ? entry.c[0] : NaN);
    if (Number.isFinite(last) && last > 0 && last < 1.1) {
      const deviation = (1 - last) * 100;
      stablecoinPar = {
        score: round2(stablecoinParScore(deviation)),
        // Kraken's ticker carries no provider timestamp: asOf is fetch
        // time, declared as such instead of dressing a possibly frozen
        // upstream as a provider-observed live value.
        asOf: now.toISOString(),
        observedBasis: 'fetch_time_no_provider_timestamp',
        inputs: { deviationBelowParPercent: round2(deviation) },
      };
    }
  }

  return { gold, stablecoinPar };
}

/** Total US public debt YoY growth from Treasury Fiscal Data (keyless). */
export async function fetchPublicDebtComponent({ fetchImpl = fetch, timeoutMs = 4000, now = new Date() } = {}) {
  const base = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny';
  const query = (filter) => {
    const url = new URL(base);
    url.searchParams.set('format', 'json');
    url.searchParams.set('fields', 'record_date,tot_pub_debt_out_amt');
    url.searchParams.set('sort', '-record_date');
    url.searchParams.set('page[size]', '1');
    if (filter) url.searchParams.set('filter', filter);
    return url;
  };
  const latest = await fetchJson(fetchImpl, query(null), timeoutMs);
  const latestRow = latest?.data?.[0];
  const latestAmount = Number(latestRow?.tot_pub_debt_out_amt);
  const latestDate = String(latestRow?.record_date ?? '');
  if (!Number.isFinite(latestAmount) || latestAmount <= 0 || !Number.isFinite(Date.parse(latestDate))) return null;
  const yearAgo = new Date(Date.parse(latestDate) - 365 * 86400000);
  const prior = await fetchJson(fetchImpl, query('record_date:lte:' + isoDate(yearAgo)), timeoutMs);
  const priorRow = prior?.data?.[0];
  const priorAmount = Number(priorRow?.tot_pub_debt_out_amt);
  const priorDate = String(priorRow?.record_date ?? '');
  if (!Number.isFinite(priorAmount) || priorAmount <= 0 || !Number.isFinite(Date.parse(priorDate))) return null;
  // The comparison row must actually be about a year before the latest
  // row. A publishing gap that returns a much older (or barely older)
  // row would otherwise be labelled YoY growth it is not.
  const spanDays = (Date.parse(latestDate) - Date.parse(priorDate)) / 86400000;
  if (spanDays < 320 || spanDays > 410) return null;
  const growth = ((latestAmount - priorAmount) / priorAmount) * 100;
  if (!Number.isFinite(growth) || Math.abs(growth) > 50) return null;
  return {
    score: round2(publicDebtScore(growth)),
    asOf: latestDate,
    inputs: {
      debtGrowthYoyPercent: round2(growth),
      comparedFrom: priorDate,
    },
  };
}

/** Fetch all components in parallel; each may fail independently. */
export async function fetchDollarStressIndex({ fetchImpl = fetch, timeoutMs = 4000, now = new Date() } = {}) {
  const [fx, kraken, debt] = await Promise.allSettled([
    fetchFxBasketComponent({ fetchImpl, timeoutMs, now }),
    fetchKrakenComponents({ fetchImpl, timeoutMs, now }),
    fetchPublicDebtComponent({ fetchImpl, timeoutMs, now }),
  ]);
  const components = annotateDollarStressFreshness({
    fxBasket: fx.status === 'fulfilled' ? fx.value : null,
    gold: kraken.status === 'fulfilled' ? kraken.value.gold : null,
    publicDebt: debt.status === 'fulfilled' ? debt.value : null,
    stablecoinPar: kraken.status === 'fulfilled' ? kraken.value.stablecoinPar : null,
  }, now);
  const combined = combineDollarStressIndex(components, now);
  return { components, combined };
}
