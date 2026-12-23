/**
 * Provenance-aware map outlook.
 *
 * The output is an explainable scenario-weighting and cross-domain watch,
 * never a calibrated real-world event probability or macroeconomic forecast.
 * Feed velocity is computed only from one shared timestamp basis.
 *
 * @param {{
 *   signals?: Array<Record<string, any>>,
 *   forecasts?: Array<Record<string, any>>,
 *   sourceStatus?: Record<string, string>,
 *   lastSenseUtc?: string | null,
 *   marketSnapshot?: Record<string, any> | null,
 *   now?: number
 * }} options
 * @returns {import('./types').MapPredictiveOutlook}
 */
export function buildMapPredictiveOutlook({
  signals = [],
  forecasts = [],
  sourceStatus = {},
  lastSenseUtc = null,
  marketSnapshot = null,
  now = Date.now(),
} = {}) {
  const allowedSources = new Set(['USGS_Seismic', 'EMSC_Seismic', 'NASA_EONET', 'GDACS', 'OSINT_Relay']);
  const allowedCategories = new Set(['seismic', 'natural_hazard', 'cyber_infra', 'maritime']);
  const uniqueSignals = new Map();
  for (const signal of Array.isArray(signals) ? signals : []) {
    if (signal && typeof signal.id === 'string' && !uniqueSignals.has(signal.id)) uniqueSignals.set(signal.id, signal);
  }
  const validSignals = [...uniqueSignals.values()].filter((signal) =>
    signal &&
    allowedSources.has(signal.source) &&
    allowedCategories.has(signal.category) &&
    typeof signal.id === 'string' &&
    typeof signal.source === 'string' &&
    typeof signal.category === 'string' &&
    typeof signal.title === 'string' &&
    Number.isFinite(signal.lat) &&
    Number.isFinite(signal.lng) &&
    signal.lat >= -90 && signal.lat <= 90 &&
    signal.lng >= -180 && signal.lng <= 180
  );

  const timestampFields = [
    ['occurredAtIso', 'event_occurrence'],
    ['publishedAtIso', 'publisher_publication'],
    ['observedAtIso', 'source_observation'],
  ];
  const timestampBasis = timestampFields
    .map(([field, basis]) => ({
      field,
      basis,
      coverage: validSignals.filter((signal) => typeof signal[field] === 'string' && Number.isFinite(Date.parse(signal[field]))).length,
    }))
    .sort((a, b) => b.coverage - a.coverage)[0];

  const selectedField = timestampBasis?.coverage ? timestampBasis.field : null;
  const selectedBasis = timestampBasis?.coverage ? timestampBasis.basis : null;
  const datedSignals = selectedField
    ? validSignals.flatMap((signal) => {
        const timestamp = Date.parse(signal[selectedField]);
        return Number.isFinite(timestamp) && timestamp <= now
          ? [{ signal, timestamp }]
          : [];
      })
    : [];
  const dayStart = now - 24 * 60 * 60 * 1000;
  const sixHoursStart = now - 6 * 60 * 60 * 1000;
  const twelveHoursStart = now - 12 * 60 * 60 * 1000;
  const recentSignals = datedSignals.filter(({ timestamp }) => timestamp >= dayStart);
  const currentWindowRecords = recentSignals.filter(({ timestamp }) => timestamp >= sixHoursStart).length;
  const previousWindowRecords = recentSignals.filter(({ timestamp }) =>
    timestamp >= twelveHoursStart && timestamp < sixHoursStart
  ).length;

  let momentum = 'insufficient_baseline';
  if (recentSignals.length === 0) momentum = 'unavailable';
  else if (currentWindowRecords > 0 && previousWindowRecords === 0) momentum = 'new_activity';
  else if (currentWindowRecords >= 3 && previousWindowRecords >= 3) {
    const ratio = currentWindowRecords / previousWindowRecords;
    momentum = ratio >= 1.2 ? 'rising' : ratio <= 0.8 ? 'falling' : 'steady';
  }

  const sources = [...new Set(recentSignals.map(({ signal }) => signal.source))].sort();
  const categoryCounts = Object.fromEntries(
    [...new Set(recentSignals.map(({ signal }) => signal.category))]
      .sort()
      .map((category) => [category, recentSignals.filter(({ signal }) => signal.category === category).length]),
  );

  const fetchedAt = typeof lastSenseUtc === 'string' ? Date.parse(lastSenseUtc) : Number.NaN;
  const ageMs = Number.isFinite(fetchedAt) ? now - fetchedAt : null;
  const freshnessAgeState = ageMs === null
    ? 'unavailable'
    : ageMs < -30_000 || ageMs > 180_000
      ? 'stale'
      : 'fresh';
  const liveProviderAvailable = sources.some((source) => {
    const key = source === 'USGS_Seismic' ? 'usgs'
      : source === 'EMSC_Seismic' ? 'emsc'
        : source === 'NASA_EONET' ? 'nasaEonet'
          : source === 'GDACS' ? 'gdacs' : 'osint';
    return sourceStatus?.[key] === 'ok';
  });
  const cachedProviderAvailable = sources.some((source) => {
    const key = source === 'USGS_Seismic' ? 'usgs'
      : source === 'EMSC_Seismic' ? 'emsc'
        : source === 'NASA_EONET' ? 'nasaEonet'
          : source === 'GDACS' ? 'gdacs' : 'osint';
    return sourceStatus?.[key] === 'cached';
  });
  const freshnessState = freshnessAgeState === 'fresh' && !liveProviderAvailable && cachedProviderAvailable
    ? 'cached'
    : freshnessAgeState;
  const ageSeconds = ageMs === null ? null : Math.max(0, Math.floor(ageMs / 1000));

  const rawMarkets = Array.isArray(marketSnapshot?.markets) ? marketSnapshot.markets : [];
  const marketItems = rawMarkets.filter((item) =>
    item &&
    typeof item.symbol === 'string' &&
    Number.isFinite(item.changePercent)
  );
  const marketFetchedAt = typeof marketSnapshot?.fetchedAtUtc === 'string'
    ? Date.parse(marketSnapshot.fetchedAtUtc)
    : typeof marketSnapshot?.updatedAtUtc === 'string'
      ? Date.parse(marketSnapshot.updatedAtUtc)
      : Number.NaN;
  const marketAgeMs = Number.isFinite(marketFetchedAt) ? now - marketFetchedAt : null;
  const marketObservedAt = marketItems.reduce((latest, item) => {
    const observedAt = typeof item.closeTimeUtc === 'string'
      ? item.closeTimeUtc
      : typeof item.observedAtUtc === 'string'
        ? item.observedAtUtc
        : null;
    const timestamp = observedAt ? Date.parse(observedAt) : Number.NaN;
    return Number.isFinite(timestamp) && timestamp > latest ? timestamp : latest;
  }, Number.NEGATIVE_INFINITY);
  const marketObservationAgeMs = Number.isFinite(marketObservedAt) ? now - marketObservedAt : null;
  const marketFresh = marketSnapshot?.status === 'connected' &&
    marketItems.length > 0 &&
    marketAgeMs !== null &&
    marketAgeMs >= -30_000 &&
    marketAgeMs <= 30 * 60 * 1000 &&
    marketObservationAgeMs !== null &&
    marketObservationAgeMs >= -30_000 &&
    marketObservationAgeMs <= 30 * 60 * 1000;
  const marketState = marketItems.length === 0 || marketSnapshot?.status !== 'connected'
    ? 'unavailable'
    : marketFresh ? 'fresh' : 'stale';
  const downsideCount = marketItems.filter((item) => item.changePercent < 0).length;
  const downsideBreadthPct = marketItems.length >= 3
    ? Math.round((downsideCount / marketItems.length) * 100)
    : null;
  const averageChangePct = marketItems.length >= 3
    ? Math.round((marketItems.reduce((sum, item) => sum + item.changePercent, 0) / marketItems.length) * 100) / 100
    : null;

  const activeSourceCount = sources.filter((source) => {
    const key = source === 'USGS_Seismic' ? 'usgs'
      : source === 'EMSC_Seismic' ? 'emsc'
        : source === 'NASA_EONET' ? 'nasaEonet'
          : source === 'GDACS' ? 'gdacs' : 'osint';
    return sourceStatus?.[key] === 'ok' || sourceStatus?.[key] === 'cached';
  }).length;
  const evidenceReady = (freshnessState === 'fresh' || freshnessState === 'cached') &&
    recentSignals.length >= 3 &&
    sources.length >= 1 &&
    activeSourceCount >= 1;
  const status = freshnessState === 'unavailable'
    ? 'unavailable'
    : freshnessState === 'stale'
      ? 'stale'
      : evidenceReady ? (freshnessState === 'cached' ? 'cached' : 'ready') : 'insufficient_evidence';

  const validForecasts = (Array.isArray(forecasts) ? forecasts : [])
    .filter((forecast) =>
      forecast &&
      typeof forecast.id === 'string' &&
      typeof forecast.title === 'string' &&
      Number.isFinite(forecast.probability) &&
      forecast.probability >= 0 &&
      forecast.probability <= 100 &&
      typeof forecast.horizonLabel === 'string'
    )
    .sort((a, b) => Number(b.probability) - Number(a.probability));

  const forecastRows = (status === 'ready' || status === 'cached')
    ? validForecasts.map((forecast) => ({
        id: forecast.id,
        title: forecast.title,
        targetScenario: forecast.targetScenario,
        horizonLabel: forecast.horizonLabel,
        etaMinutes: Number.isFinite(forecast.etaMinutes) ? forecast.etaMinutes : 0,
        scenarioWeightPct: Math.round(forecast.probability * 10) / 10,
        triggerCondition: typeof forecast.triggerCondition === 'string' ? forecast.triggerCondition : '',
        referenceAnchor: typeof forecast.projectedCoords?.city === 'string' ? forecast.projectedCoords.city : null,
        calibrationStatus: 'uncalibrated',
      }))
    : [];

  const broadDownside = marketFresh &&
    downsideBreadthPct !== null &&
    downsideBreadthPct >= 70 &&
    averageChangePct !== null &&
    averageChangePct < 0;
  const crossDomainSignal = recentSignals.length < 3
    ? 'insufficient_data'
    : broadDownside && momentum === 'rising'
      ? 'convergent_watch'
      : marketFresh || momentum === 'rising' || momentum === 'new_activity'
        ? 'mixed'
        : 'not_observed';

  return {
    status,
    modelVersion: 'map-outlook-rules-v1',
    calibrationStatus: 'uncalibrated',
    calibratedEconomicCollapseProbability: null,
    asOfUtc: Number.isFinite(fetchedAt) ? new Date(fetchedAt).toISOString() : null,
    freshness: { state: freshnessState, ageSeconds },
    evidence: {
      records24h: recentSignals.length,
      sourceCount: sources.length,
      activeSourceCount,
      sources,
      timestampBasis: selectedBasis,
      currentWindowRecords,
      previousWindowRecords,
      momentum,
      categoryCounts,
    },
    digitalAssets: {
      state: marketState,
      sampleCount: marketItems.length,
      downsideCount,
      downsideBreadthPct,
      averageChangePct,
      source: typeof marketSnapshot?.source === 'string' ? marketSnapshot.source : null,
      updatedAtUtc: typeof marketSnapshot?.updatedAtUtc === 'string' ? marketSnapshot.updatedAtUtc : null,
    },
    crossDomainSignal,
    forecasts: forecastRows,
    note: 'Scenario weights are uncalibrated model outputs, not event probabilities. Digital-asset spot breadth is not a measure of the whole economy. No economic-collapse probability is calculated.',
  };
}
