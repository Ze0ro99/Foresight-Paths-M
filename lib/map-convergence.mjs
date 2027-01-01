/**
 * Clean-room map convergence engine (phase29b).
 *
 * Inspired only by the general idea of layered, searchable situational maps.
 * No code, assets, text or data from any third-party monitor are used here;
 * every input is a signal already sensed by Foresight Paths from its own
 * documented free official sources (see docs/MAP_CONVERGENCE_PHASE29B.md).
 *
 * Honesty rules enforced by construction:
 * - Nothing is invented: clusters/convergence only group existing signals.
 * - Seismic catalogues are ONE source family, so ten catalogues reporting
 *   related shaking never masquerade as ten independent confirmations.
 * - The attention index is a declared, uncalibrated heuristic for sorting
 *   reading order. It is not a probability, a forecast, or a risk score,
 *   and every component point is returned so the UI can show the recipe.
 * - There is deliberately no "explosion" classification: no licensed,
 *   official, free explosion/conflict-event feed is connected, so events
 *   keep the honest category their own source assigned.
 */

export const CONVERGENCE_MAX_SIGNALS = 500;
export const CONVERGENCE_CELL_DEGREES = 2.5;
export const CONVERGENCE_WINDOW_HOURS = 72;
export const NEARBY_RADIUS_KM = 500;

/** Source -> independence family. Same family = not independent evidence. */
export const SOURCE_FAMILIES = Object.freeze({
  USGS_Seismic: 'seismic_catalogue',
  EMSC_Seismic: 'seismic_catalogue',
  GeoNet_Seismic: 'seismic_catalogue',
  INGV_Seismic: 'seismic_catalogue',
  BMKG_Seismic: 'seismic_catalogue',
  JMA_Seismic: 'seismic_catalogue',
  AFAD_Seismic: 'seismic_catalogue',
  GA_Seismic: 'seismic_catalogue',
  IMO_Seismic: 'seismic_catalogue',
  NOA_Seismic: 'seismic_catalogue',
  NASA_EONET: 'natural_hazard_feed',
  GDACS: 'natural_hazard_feed',
  NOAA_NWS: 'weather_alert_feed',
  OSINT_Relay: 'osint_relay',
});

const CATEGORIES = new Set(['seismic', 'natural_hazard', 'cyber_infra', 'maritime']);

/** Event time (when it happened), distinct from when we fetched it. */
export function signalEventTimeMs(signal) {
  for (const value of [signal?.occurredAtIso, signal?.publishedAtIso, signal?.observedAtIso]) {
    const ms = typeof value === 'string' ? Date.parse(value) : Number.NaN;
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

export function isUsableSignal(signal) {
  return Boolean(
    signal && typeof signal === 'object' && !Array.isArray(signal) &&
    typeof signal.id === 'string' && signal.id.trim() &&
    typeof signal.title === 'string' && signal.title.trim() &&
    Object.hasOwn(SOURCE_FAMILIES, signal.source) &&
    CATEGORIES.has(signal.category) &&
    Number.isFinite(signal.lat) && signal.lat >= -90 && signal.lat <= 90 &&
    Number.isFinite(signal.lng) && signal.lng >= -180 && signal.lng <= 180 &&
    signalEventTimeMs(signal) !== null,
  );
}

export function haversineKm(aLat, aLng, bLat, bLng) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Only https links from a source record may be rendered as links. */
export function safeHttpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Age of the event itself, never dressed up as feed freshness. */
export function eventAgeBucket(signal, now = Date.now()) {
  const ms = signalEventTimeMs(signal);
  if (ms === null || !Number.isFinite(now)) return { bucket: 'unknown', ageHours: null };
  const ageHours = Math.max(0, (now - ms) / 3_600_000);
  const bucket = ageHours <= 24 ? 'recent' : ageHours <= 72 ? 'aging' : 'older';
  return { bucket, ageHours: Math.round(ageHours * 10) / 10 };
}

/**
 * Search + layer toggles over existing signals only.
 * Empty category/source sets mean "all layers on".
 */
export function filterSignals(signals, {
  query = '', categories = [], sources = [], maxAgeHours = null, now = Date.now(),
} = {}) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const categorySet = new Set(Array.isArray(categories) ? categories : []);
  const sourceSet = new Set(Array.isArray(sources) ? sources : []);
  return (Array.isArray(signals) ? signals : [])
    .filter(isUsableSignal)
    .filter((signal) => categorySet.size === 0 || categorySet.has(signal.category))
    .filter((signal) => sourceSet.size === 0 || sourceSet.has(signal.source))
    .filter((signal) => {
      if (!Number.isFinite(maxAgeHours) || maxAgeHours <= 0) return true;
      const { ageHours } = eventAgeBucket(signal, now);
      return ageHours !== null && ageHours <= maxAgeHours;
    })
    .filter((signal) => !needle ||
      `${signal.title} ${signal.locationName || ''} ${signal.source} ${signal.category}`
        .toLowerCase().includes(needle))
    .sort((a, b) => signalEventTimeMs(b) - signalEventTimeMs(a))
    .slice(0, CONVERGENCE_MAX_SIGNALS);
}

function summarizeCluster(id, members, now) {
  const sorted = [...members].sort((a, b) => signalEventTimeMs(b) - signalEventTimeMs(a));
  const centroidLat = sorted.reduce((sum, s) => sum + s.lat, 0) / sorted.length;
  // Circular mean for longitude so clusters crossing the antimeridian
  // (e.g. Fiji/Tonga) do not average to the opposite side of the planet.
  const lngRad = sorted.map((s) => (s.lng * Math.PI) / 180);
  const centroidLng = (Math.atan2(
    lngRad.reduce((sum, v) => sum + Math.sin(v), 0),
    lngRad.reduce((sum, v) => sum + Math.cos(v), 0),
  ) * 180) / Math.PI;
  const sources = [...new Set(sorted.map((s) => s.source))];
  const families = [...new Set(sources.map((s) => SOURCE_FAMILIES[s]))];
  const categories = [...new Set(sorted.map((s) => s.category))];
  const latestMs = signalEventTimeMs(sorted[0]);
  const earliestMs = signalEventTimeMs(sorted[sorted.length - 1]);
  // Severity semantics differ per category (magnitude vs alert level), so
  // maxima are reported per category and never blended into one number.
  const maxSeverityByCategory = {};
  for (const signal of sorted) {
    if (!Number.isFinite(signal.magnitudeOrSeverity)) continue;
    const current = maxSeverityByCategory[signal.category];
    if (current === undefined || signal.magnitudeOrSeverity > current) {
      maxSeverityByCategory[signal.category] = signal.magnitudeOrSeverity;
    }
  }
  return {
    id,
    members: sorted,
    memberIds: sorted.map((s) => s.id),
    count: sorted.length,
    centroidLat: Math.round(centroidLat * 100) / 100,
    centroidLng: Math.round(centroidLng * 100) / 100,
    sources,
    families,
    categories,
    latestIso: new Date(latestMs).toISOString(),
    earliestIso: new Date(earliestMs).toISOString(),
    spanHours: Math.round(((latestMs - earliestMs) / 3_600_000) * 10) / 10,
    latestAgeHours: Math.round(Math.max(0, (now - latestMs) / 3_600_000) * 10) / 10,
    radiusKm: Math.round(Math.max(0, ...sorted.map(
      (s) => haversineKm(centroidLat, centroidLng, s.lat, s.lng),
    ))),
    maxSeverityByCategory,
    representative: sorted[0],
    placeLabel: sorted.find((s) => typeof s.locationName === 'string' && s.locationName.trim())
      ?.locationName || null,
  };
}

/**
 * Phone-readable clustering: fixed geographic cells (~2.5°, declared in the
 * UI) split when consecutive events are more than the window apart, so an
 * old event never silently joins a fresh group.
 */
export function clusterSignals(signals, {
  cellDegrees = CONVERGENCE_CELL_DEGREES,
  windowHours = CONVERGENCE_WINDOW_HOURS,
  now = Date.now(),
} = {}) {
  const usable = filterSignals(signals, { now });
  const cells = new Map();
  for (const signal of usable) {
    // Wrap longitude into the cell grid so +179.9 and -179.9 share a cell.
    const wrappedLng = ((signal.lng + 540) % 360) - 180;
    const key = `${Math.floor(signal.lat / cellDegrees)}:${Math.floor(wrappedLng / cellDegrees)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(signal);
  }
  const clusters = [];
  for (const [key, members] of cells) {
    const byTime = [...members].sort((a, b) => signalEventTimeMs(a) - signalEventTimeMs(b));
    let group = [byTime[0]];
    let groupIndex = 0;
    for (let i = 1; i < byTime.length; i += 1) {
      const gapHours = (signalEventTimeMs(byTime[i]) - signalEventTimeMs(byTime[i - 1])) / 3_600_000;
      if (gapHours > windowHours) {
        clusters.push(summarizeCluster(`cluster-${key}-${groupIndex}`, group, now));
        groupIndex += 1;
        group = [];
      }
      group.push(byTime[i]);
    }
    clusters.push(summarizeCluster(`cluster-${key}-${groupIndex}`, group, now));
  }
  return clusters.sort((a, b) =>
    b.families.length - a.families.length ||
    b.count - a.count ||
    Date.parse(b.latestIso) - Date.parse(a.latestIso));
}

/**
 * Declared heuristic attention index (0-100) for reading order only.
 * Recipe, also shown in the UI:
 *   independent source families  up to 40  (min(families,4)/4 * 40)
 *   distinct categories          up to 25  (min(categories,4)/4 * 25)
 *   recency of latest event      up to 20  (exp(-ageHours/72) * 20)
 *   number of signals            up to 15  (min(count,10)/10 * 15)
 * It is NOT a probability that anything will happen.
 */
export function attentionIndex(cluster) {
  const components = [
    { key: 'families', value: cluster.families.length, points: (Math.min(cluster.families.length, 4) / 4) * 40, maxPoints: 40 },
    { key: 'categories', value: cluster.categories.length, points: (Math.min(cluster.categories.length, 4) / 4) * 25, maxPoints: 25 },
    { key: 'recency', value: cluster.latestAgeHours, points: Math.exp(-cluster.latestAgeHours / 72) * 20, maxPoints: 20 },
    { key: 'signals', value: cluster.count, points: (Math.min(cluster.count, 10) / 10) * 15, maxPoints: 15 },
  ].map((c) => ({ ...c, points: Math.round(c.points * 10) / 10 }));
  return {
    score: Math.round(components.reduce((sum, c) => sum + c.points, 0)),
    components,
    calibrated: false,
  };
}

/**
 * Convergence = nearby-in-space-and-time signals backed by at least two
 * independent source families, or spanning at least two categories.
 * Single-family seismic clusters are activity, not convergence, and are
 * returned separately so the UI never overclaims.
 */
export function buildConvergence(signals, options = {}) {
  const clusters = clusterSignals(signals, options);
  const convergent = [];
  const activityOnly = [];
  for (const cluster of clusters) {
    const enriched = { ...cluster, attention: attentionIndex(cluster) };
    if (cluster.families.length >= 2 || cluster.categories.length >= 2) {
      convergent.push(enriched);
    } else if (cluster.count >= 2) {
      activityOnly.push(enriched);
    }
  }
  convergent.sort((a, b) => b.attention.score - a.attention.score);
  return { convergent, activityOnly, clusterCount: clusters.length };
}

/** Nearby context for one signal, from existing signals only. */
export function nearbyContext(signal, signals, {
  radiusKm = NEARBY_RADIUS_KM, windowHours = CONVERGENCE_WINDOW_HOURS,
} = {}) {
  if (!isUsableSignal(signal)) return null;
  const centerMs = signalEventTimeMs(signal);
  const nearby = (Array.isArray(signals) ? signals : [])
    .filter(isUsableSignal)
    .filter((other) => other.id !== signal.id)
    .map((other) => ({
      signal: other,
      distanceKm: Math.round(haversineKm(signal.lat, signal.lng, other.lat, other.lng)),
      deltaHours: Math.round(Math.abs(signalEventTimeMs(other) - centerMs) / 360_000) / 10,
    }))
    .filter((entry) => entry.distanceKm <= radiusKm && entry.deltaHours <= windowHours)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  return {
    radiusKm,
    windowHours,
    count: nearby.length,
    categories: [...new Set(nearby.map((e) => e.signal.category))],
    sources: [...new Set(nearby.map((e) => e.signal.source))],
    families: [...new Set(nearby.map((e) => SOURCE_FAMILIES[e.signal.source]))],
    nearest: nearby.slice(0, 5),
  };
}

const SEED_COPY = {
  en: {
    title: (place) => `Scenario seed — ${place}`,
    observed: 'Observed (from connected sources only)',
    assumptions: 'Declared assumptions (edit before use)',
    unknowns: 'Unknowns / what would change this',
    assumptionLines: [
      'Only the listed observations are treated as facts; everything else is a hypothesis.',
      'Source families are counted once each; related catalogues are not independent confirmation.',
      'No probability is claimed. Any weight added later must state its own basis.',
    ],
    unknownLines: [
      'Whether the grouped signals share a cause, or only a place and a time window.',
      'Coverage gaps: absence of a signal here is not evidence that nothing happened.',
    ],
    clusterLine: (c) => `${c.count} signal(s) near ${c.centroidLat}, ${c.centroidLng} within ~${c.radiusKm} km, spanning ${c.spanHours} h; families: ${c.families.join(', ')}; categories: ${c.categories.join(', ')}.`,
  },
  ar: {
    title: (place) => `بذرة سيناريو — ${place}`,
    observed: 'المرصود (من المصادر المتصلة فقط)',
    assumptions: 'افتراضات معلنة (عدّلها قبل الاستخدام)',
    unknowns: 'المجهول / ما قد يغيّر الصورة',
    assumptionLines: [
      'الإشارات المذكورة فقط تُعامل كوقائع؛ وما عداها فرضية.',
      'كل عائلة مصادر تُحسب مرة واحدة؛ الكتالوجات المتقاربة ليست تأكيداً مستقلاً.',
      'لا احتمال مُدّعى. أي وزن يُضاف لاحقاً يجب أن يعلن أساسه.',
    ],
    unknownLines: [
      'هل للإشارات المجموعة سبب مشترك، أم مكان ونافذة زمنية فقط؟',
      'فجوات التغطية: غياب إشارة هنا ليس دليلاً أن شيئاً لم يحدث.',
    ],
    clusterLine: (c) => `${c.count} إشارة قرب ${c.centroidLat}، ${c.centroidLng} ضمن ~${c.radiusKm} كم، عبر ${c.spanHours} ساعة؛ العائلات: ${c.families.join('، ')}؛ الفئات: ${c.categories.join('، ')}.`,
  },
};

/**
 * Turn a selected cluster into an editable scenario seed with declared
 * assumptions. Pure text; nothing is saved, sent, or scored.
 */
export function buildScenarioSeed(cluster, locale = 'en') {
  if (!cluster || !Array.isArray(cluster.members) || cluster.members.length === 0) return null;
  const copy = SEED_COPY[locale] || SEED_COPY.en;
  const place = cluster.placeLabel || `${cluster.centroidLat}, ${cluster.centroidLng}`;
  const observations = [
    copy.clusterLine(cluster),
    ...cluster.members.slice(0, 8).map((s) =>
      `- [${s.source}] ${s.title} (${new Date(signalEventTimeMs(s)).toISOString()})`),
  ];
  const title = copy.title(place);
  const text = [
    title, '',
    `${copy.observed}:`, ...observations, '',
    `${copy.assumptions}:`, ...copy.assumptionLines.map((l) => `- ${l}`), '',
    `${copy.unknowns}:`, ...copy.unknownLines.map((l) => `- ${l}`),
  ].join('\n');
  return {
    title,
    observations,
    assumptions: [...copy.assumptionLines],
    unknowns: [...copy.unknownLines],
    text,
  };
}
