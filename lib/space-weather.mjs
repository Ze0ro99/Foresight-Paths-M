/**
 * NOAA SWPC space-weather adapter (manual, supervised; phase 1).
 *
 * Source permission verified 2027-01-02 against official pages:
 * - SWPC Data Access (https://www.spaceweather.gov/content/data-access)
 *   publishes the SWPC Data Service base URL services.swpc.noaa.gov with
 *   Products and JSON directories; the two products below are the
 *   documented public JSON files, no key or registration.
 * - https://services.swpc.noaa.gov/robots.txt returns 404 (no robots
 *   rules on the data host); https://www.spaceweather.gov/robots.txt
 *   disallows only admin/user/search paths, not the data-access page.
 * - NWS disclaimer (https://www.weather.gov/disclaimer): NWS web-page
 *   information is public domain unless noted, usable without charge for
 *   any lawful purpose, provided we do not claim it as our own, imply
 *   NOAA/NWS endorsement or affiliation, or present modified content as
 *   official. Appropriate-use notice: know the refresh frequency,
 *   request only what is needed, retry at >=1 minute intervals; abusive
 *   IPs may be blocked.
 *
 * Guardrails implemented here:
 * - Feature flag SPACE_WEATHER_ENABLED is OFF by default; when off, zero
 *   upstream requests are made and no signal is fabricated.
 * - Server-side fetch only (never from the user's browser to SWPC),
 *   fixed allowlisted URLs, identifying User-Agent, 5s timeout, 1MB
 *   body cap, strict shape validation, dedupe, supersede/expired
 *   handling, and explicit live/stale/expired labelling with provenance
 *   (source, product, serial, issued_at, fetched_at).
 * - Edge/memory cache only: 5-minute in-process cache + single-flight +
 *   circuit breaker. No Supabase writes in phase 1 (free-tier guard).
 * - Planetary signal only: Kp and G/S/R scales describe the whole
 *   Earth, so nothing here carries coordinates or a map pin.
 */

export const SPACE_WEATHER_ALERTS_URL =
  'https://services.swpc.noaa.gov/products/alerts.json';
export const SPACE_WEATHER_KP_URL =
  'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
export const SPACE_WEATHER_SCALES_URL =
  'https://services.swpc.noaa.gov/products/noaa-scales.json';
export const SPACE_WEATHER_SOURCE_NAME = 'NOAA Space Weather Prediction Center (SWPC)';
export const SPACE_WEATHER_SOURCE_PAGE = 'https://www.spaceweather.gov/content/data-access';
export const SPACE_WEATHER_ATTRIBUTION =
  'Space weather data: NOAA Space Weather Prediction Center (SWPC), public domain via the NWS. ' +
  'This application is not affiliated with or endorsed by NOAA/NWS, and modified summaries are not official government material.';
export const SPACE_WEATHER_PROCESSING_LABEL =
  'Alert headlines are verbatim SWPC text; selection, deduplication, freshness labelling and any summary are processing by this application, not NOAA.';

export const SPACE_WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;
// Conservative per-product cadence (research 2027-01-02): alerts 2-5m,
// scales 5m, 3-hourly Kp 10-15m. No 1-minute Kp product is used.
export const SPACE_WEATHER_PRODUCT_TTL_MS = {
  alerts: 5 * 60 * 1000,
  scales: 5 * 60 * 1000,
  kp: 15 * 60 * 1000,
};
export const SPACE_WEATHER_FETCH_TIMEOUT_MS = 5000;
export const SPACE_WEATHER_MAX_BODY_BYTES = 1_000_000;
// NWS appropriate-use: retries at >=1 minute intervals.
export const SPACE_WEATHER_MIN_RETRY_MS = 60 * 1000;
export const SPACE_WEATHER_BREAKER_FAILURES = 3;
export const SPACE_WEATHER_BREAKER_OPEN_MS = 5 * 60 * 1000;
export const SPACE_WEATHER_MAX_ALERTS = 20;

const USER_AGENT = 'ForesightPaths/1.0 (+https://foresight-paths-mainnet.vercel.app)';
const PRODUCT_ID_PATTERN = /^[A-Z0-9]{3,8}$/;
const MESSAGE_CODE_PATTERN = /Space Weather Message Code:\s*([A-Z0-9]{3,12})/;
const SERIAL_PATTERN = /Serial Number:\s*(\d{1,10})/;
const SCALE_PATTERN = /NOAA Scale:\s*([GSR][1-5])/i;
const HEADLINE_PATTERN =
  /^(CONTINUED ALERT|EXTENDED WARNING|ALERT|WARNING|WATCH|SUMMARY|CANCELLED[^:\n]*|CANCELED[^:\n]*):[^\n]*/m;
const MONTHS = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

export function isSpaceWeatherEnabled(env = {}) {
  const value = env && typeof env.SPACE_WEATHER_ENABLED === 'string'
    ? env.SPACE_WEATHER_ENABLED.trim().toLowerCase()
    : '';
  return value === 'true';
}

function cleanText(value, maxLength) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';
}

/** Parse "2027-01-02 05:00:18.337" (SWPC issue_datetime, UTC) strictly. */
export function parseSwpcIssueDatetime(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(\.\d{1,6})?Z?$/,
  );
  if (!match) return null;
  const ms = Date.UTC(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    Number(match[4]), Number(match[5]), Number(match[6]),
  );
  return Number.isFinite(ms) ? ms : null;
}

/** Parse "2027 Jan 02 1200 UTC" as printed inside SWPC message bodies. */
export function parseSwpcMessageTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4}) ([A-Za-z]{3}) (\d{2}) (\d{2})(\d{2}) UTC$/);
  if (!match || !(match[2] in MONTHS)) return null;
  const ms = Date.UTC(
    Number(match[1]), MONTHS[match[2]], Number(match[3]),
    Number(match[4]), Number(match[5]),
  );
  return Number.isFinite(ms) ? ms : null;
}

function messageTimeField(message, labels) {
  for (const label of labels) {
    const match = message.match(
      new RegExp(label + ':\\s*(\\d{4} [A-Za-z]{3} \\d{2} \\d{4} UTC)'),
    );
    if (match) return parseSwpcMessageTime(match[1]);
  }
  return null;
}

function alertKind(code, headline) {
  if (code.startsWith('ALT') || headline.startsWith('ALERT') || headline.startsWith('CONTINUED ALERT')) return 'alert';
  if (code.startsWith('WAR') || headline.includes('WARNING')) return 'warning';
  if (code.startsWith('WAT') || headline.startsWith('WATCH')) return 'watch';
  if (code.startsWith('SUM') || headline.startsWith('SUMMARY')) return 'summary';
  return 'notice';
}

/**
 * Freshness of one alert at nowMs. Expired validity is never presented
 * as active; an alert with no explicit validity ages out of "live"
 * after 6 hours and is labelled stale rather than silently carried.
 */
export function spaceWeatherAlertFreshness(alert, nowMs) {
  if (alert.validUntilMs !== null && alert.validUntilMs <= nowMs) return 'expired';
  if (alert.validUntilMs !== null && alert.validUntilMs > nowMs) return 'live';
  return nowMs - alert.issuedMs <= 6 * 60 * 60 * 1000 ? 'live' : 'stale';
}

/**
 * Validate + normalize the SWPC alerts product. Returns null when the
 * top-level shape is wrong; malformed rows are rejected and counted,
 * never repaired by guessing. Duplicates (same product + serial, e.g.
 * a corrected reissue) keep only the latest issue. A WATCH that states
 * it supersedes prior watches retires older watches. Expired alerts
 * are counted and excluded from the active list.
 */
export function normalizeSpaceWeatherAlerts(raw, nowMs = Date.now()) {
  if (!Array.isArray(raw)) return null;
  let rejectedCount = 0;
  const byKey = new Map();
  let duplicateCount = 0;

  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      rejectedCount += 1;
      continue;
    }
    const productId = typeof row.product_id === 'string' ? row.product_id.trim() : '';
    const issuedMs = parseSwpcIssueDatetime(row.issue_datetime);
    const message = typeof row.message === 'string' ? row.message : '';
    if (
      !PRODUCT_ID_PATTERN.test(productId) ||
      issuedMs === null ||
      issuedMs > nowMs + 15 * 60 * 1000 ||
      message.length < 20 ||
      message.length > 20_000
    ) {
      rejectedCount += 1;
      continue;
    }
    const code = (message.match(MESSAGE_CODE_PATTERN) || [])[1] || '';
    const serialMatch = message.match(SERIAL_PATTERN);
    const serial = serialMatch ? Number(serialMatch[1]) : null;
    const headline = cleanText((message.match(HEADLINE_PATTERN) || [])[0] || '', 240);
    if (!code || !headline) {
      rejectedCount += 1;
      continue;
    }
    const scaleMatch = message.match(SCALE_PATTERN);
    const alert = {
      productId,
      messageCode: code,
      serial,
      kind: alertKind(code, headline),
      headline,
      scale: scaleMatch ? scaleMatch[1].toUpperCase() : null,
      issuedMs,
      issuedAtUtc: new Date(issuedMs).toISOString(),
      validFromMs: messageTimeField(message, ['Valid From', 'Begin Time']),
      validUntilMs: messageTimeField(message, ['Now Valid Until', 'Valid Until', 'Valid To']),
      supersedesPriorWatches: /SUPERSEDES ANY\/ALL PRIOR WATCHES/i.test(message),
      source: SPACE_WEATHER_SOURCE_NAME,
      sourceUrl: SPACE_WEATHER_ALERTS_URL,
    };
    alert.validFromUtc = alert.validFromMs === null ? null : new Date(alert.validFromMs).toISOString();
    alert.validUntilUtc = alert.validUntilMs === null ? null : new Date(alert.validUntilMs).toISOString();
    const key = serial === null ? productId + ':' + issuedMs : productId + ':' + serial;
    const previous = byKey.get(key);
    if (previous) {
      duplicateCount += 1;
      if (alert.issuedMs < previous.issuedMs) continue;
    }
    byKey.set(key, alert);
  }

  const deduped = [...byKey.values()].sort((a, b) => b.issuedMs - a.issuedMs);
  const newestSupersedingWatchMs = deduped
    .filter((alert) => alert.kind === 'watch' && alert.supersedesPriorWatches)
    .reduce((max, alert) => Math.max(max, alert.issuedMs), -Infinity);

  let supersededCount = 0;
  let expiredCount = 0;
  const active = [];
  for (const alert of deduped) {
    if (
      alert.kind === 'watch' &&
      alert.issuedMs < newestSupersedingWatchMs
    ) {
      supersededCount += 1;
      continue;
    }
    const freshness = spaceWeatherAlertFreshness(alert, nowMs);
    if (freshness === 'expired') {
      expiredCount += 1;
      continue;
    }
    active.push({ ...alert, freshness, ageMinutes: Math.max(0, Math.round((nowMs - alert.issuedMs) / 60000)) });
  }

  const severity = (alert) => (alert.scale ? Number(alert.scale[1]) : 0);
  active.sort((a, b) => severity(b) - severity(a) || b.issuedMs - a.issuedMs);
  return {
    alerts: active.slice(0, SPACE_WEATHER_MAX_ALERTS),
    validatedCount: deduped.length,
    rejectedCount,
    duplicateCount,
    supersededCount,
    expiredCount,
  };
}

/**
 * Validate + normalize the planetary K-index product (3-hourly rows).
 * The latest valid row wins; freshness is explicit: live within two
 * synoptic periods (6h), stale up to 24h, expired beyond that.
 */
export function normalizeSpaceWeatherKp(raw, nowMs = Date.now()) {
  if (!Array.isArray(raw)) return null;
  let rejectedCount = 0;
  let latest = null;
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      rejectedCount += 1;
      continue;
    }
    const timeTag = typeof row.time_tag === 'string' ? row.time_tag.trim() : '';
    const timeMs = parseSwpcIssueDatetime(
      /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(timeTag) ? timeTag + ':00' : timeTag,
    );
    const kp = typeof row.Kp === 'number' ? row.Kp : Number(row.Kp);
    if (
      timeMs === null ||
      timeMs > nowMs + 15 * 60 * 1000 ||
      !Number.isFinite(kp) ||
      kp < 0 ||
      kp > 9
    ) {
      rejectedCount += 1;
      continue;
    }
    if (!latest || timeMs > latest.timeMs) {
      latest = {
        kp: Math.round(kp * 100) / 100,
        timeMs,
        observedAtUtc: new Date(timeMs).toISOString(),
        stationCount:
          Number.isSafeInteger(row.station_count) && row.station_count >= 0
            ? row.station_count
            : null,
        source: SPACE_WEATHER_SOURCE_NAME,
        sourceUrl: SPACE_WEATHER_KP_URL,
      };
    }
  }
  if (!latest) return { kp: null, rejectedCount };
  const ageMs = nowMs - latest.timeMs;
  latest.freshness = ageMs <= 6 * 60 * 60 * 1000
    ? 'live'
    : ageMs <= 24 * 60 * 60 * 1000
      ? 'stale'
      : 'expired';
  latest.ageMinutes = Math.max(0, Math.round(ageMs / 60000));
  return { kp: latest, rejectedCount };
}

/**
 * Validate + normalize the official NOAA scales product. Key "0" is
 * the current observed G/R/S scale; forecast keys ("1".."3") and
 * yesterday ("-1") are not presented as current. The official scale
 * is shown as published — G is never derived from Kp here, because
 * sources disagree at the Kp 4.67/5.00 boundary.
 */
export function normalizeSpaceWeatherScales(raw, nowMs = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const current = raw['0'];
  if (!current || typeof current !== 'object' || Array.isArray(current)) return null;
  const observedMs = parseSwpcIssueDatetime(
    typeof current.DateStamp === 'string' && typeof current.TimeStamp === 'string'
      ? current.DateStamp + ' ' + current.TimeStamp
      : '',
  );
  if (observedMs === null || observedMs > nowMs + 15 * 60 * 1000) return null;
  const readScale = (entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const scale = typeof entry.Scale === 'string' ? entry.Scale.trim() : '';
    if (!/^[0-5]$/.test(scale)) return null;
    return {
      level: Number(scale),
      text: cleanText(entry.Text, 40) || null,
    };
  };
  const g = readScale(current.G);
  const r = readScale(current.R);
  const sScale = readScale(current.S);
  if (!g || !r || !sScale) return null;
  const ageMs = nowMs - observedMs;
  return {
    scales: {
      G: g,
      R: r,
      S: sScale,
      observedMs,
      observedAtUtc: new Date(observedMs).toISOString(),
      ageMinutes: Math.max(0, Math.round(ageMs / 60000)),
      freshness: ageMs <= 30 * 60 * 1000 ? 'live' : ageMs <= 2 * 60 * 60 * 1000 ? 'stale' : 'expired',
      source: SPACE_WEATHER_SOURCE_NAME,
      sourceUrl: SPACE_WEATHER_SCALES_URL,
    },
  };
}

async function fetchJsonBounded(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response || response.status !== 200) {
      throw new Error('SPACE_WEATHER_UPSTREAM_' + (response ? response.status : 'NO_RESPONSE'));
    }
    const text = await response.text();
    if (typeof text !== 'string' || text.length > SPACE_WEATHER_MAX_BODY_BYTES) {
      throw new Error('SPACE_WEATHER_BODY_TOO_LARGE');
    }
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

let cachedSnapshot = null;
let inFlight = null;
let consecutiveFailures = 0;
let breakerOpenUntilMs = 0;
let lastAttemptMs = -Infinity;
// Per-product cache so each product is fetched only at its own
// conservative cadence (alerts/scales 5m, 3-hourly Kp 15m).
let productCache = { alerts: null, kp: null, scales: null };

export function resetSpaceWeatherCacheForTests() {
  cachedSnapshot = null;
  inFlight = null;
  consecutiveFailures = 0;
  breakerOpenUntilMs = 0;
  lastAttemptMs = -Infinity;
  productCache = { alerts: null, kp: null, scales: null };
}

function disabledSnapshot() {
  return {
    status: 'disabled',
    enabled: false,
    fetchedAtUtc: null,
    freshness: null,
    kp: null,
    scales: null,
    alerts: [],
    provenance: {
      source: SPACE_WEATHER_SOURCE_NAME,
      sourcePage: SPACE_WEATHER_SOURCE_PAGE,
      attribution: SPACE_WEATHER_ATTRIBUTION,
      processing: SPACE_WEATHER_PROCESSING_LABEL,
    },
  };
}

const PRODUCTS = [
  {
    id: 'alerts',
    url: SPACE_WEATHER_ALERTS_URL,
    normalize: (raw, nowMs) => normalizeSpaceWeatherAlerts(raw, nowMs),
    usable: (value) => value !== null,
  },
  {
    id: 'kp',
    url: SPACE_WEATHER_KP_URL,
    normalize: (raw, nowMs) => normalizeSpaceWeatherKp(raw, nowMs),
    usable: (value) => value !== null && value.kp !== null,
  },
  {
    id: 'scales',
    url: SPACE_WEATHER_SCALES_URL,
    normalize: (raw, nowMs) => normalizeSpaceWeatherScales(raw, nowMs),
    usable: (value) => value !== null && value.scales !== null,
  },
];

/**
 * One supervised snapshot. Disabled flag => no fetch at all. Enabled:
 * per-product in-process cache at conservative cadence, single-flight,
 * >=60s between upstream attempts (one attempt, no immediate retry),
 * circuit breaker after repeated failures, stale-labelled cache
 * fallback on upstream failure, partial when a product fails. Kp is
 * shown as published and the G/R/S level comes only from the official
 * noaa-scales product — never derived at the Kp 4.67/5.00 boundary.
 * Nothing is written to Supabase or any database.
 */
export async function getSpaceWeatherSnapshot({
  env = {},
  fetchImpl,
  nowMs = Date.now(),
  timeoutMs = SPACE_WEATHER_FETCH_TIMEOUT_MS,
} = {}) {
  if (!isSpaceWeatherEnabled(env)) return disabledSnapshot();
  if (inFlight) return inFlight;

  const due = PRODUCTS.filter((product) => {
    const entry = productCache[product.id];
    return !entry || nowMs - entry.atMs >= SPACE_WEATHER_PRODUCT_TTL_MS[product.id];
  });
  if (due.length === 0 && cachedSnapshot) return cachedSnapshot;

  const coolingDown =
    nowMs < breakerOpenUntilMs || nowMs - lastAttemptMs < SPACE_WEATHER_MIN_RETRY_MS;
  if (coolingDown) {
    if (cachedSnapshot) {
      return { ...cachedSnapshot, status: 'stale', freshness: 'stale' };
    }
    return {
      ...disabledSnapshot(),
      status: 'unavailable',
      enabled: true,
      errorCode: 'SPACE_WEATHER_UPSTREAM_COOLDOWN',
    };
  }

  const doFetch = fetchImpl || ((url, init) => fetch(url, init));
  lastAttemptMs = nowMs;
  const request = (async () => {
    const results = await Promise.allSettled(
      due.map((product) =>
        fetchJsonBounded(doFetch, product.url, timeoutMs)
          .then((raw) => product.normalize(raw, nowMs)),
      ),
    );
    let anyDueOk = false;
    due.forEach((product, index) => {
      const result = results[index];
      if (result.status === 'fulfilled' && product.usable(result.value)) {
        productCache[product.id] = { value: result.value, atMs: nowMs };
        anyDueOk = true;
      }
    });

    const haveAny = PRODUCTS.some((product) => productCache[product.id] !== null);
    if (!anyDueOk && !haveAny) {
      consecutiveFailures += 1;
      if (consecutiveFailures >= SPACE_WEATHER_BREAKER_FAILURES) {
        breakerOpenUntilMs = nowMs + SPACE_WEATHER_BREAKER_OPEN_MS;
      }
      return {
        ...disabledSnapshot(),
        status: 'unavailable',
        enabled: true,
        errorCode: 'SPACE_WEATHER_UPSTREAM_UNAVAILABLE',
      };
    }
    if (anyDueOk) consecutiveFailures = 0;

    const alertsEntry = productCache.alerts;
    const kpEntry = productCache.kp;
    const scalesEntry = productCache.scales;
    const alerts = alertsEntry ? alertsEntry.value.alerts : [];
    const kp = kpEntry ? kpEntry.value.kp : null;
    const scales = scalesEntry ? scalesEntry.value.scales : null;
    const complete = Boolean(alertsEntry && kpEntry && scalesEntry);
    const servedStale = !anyDueOk;
    const anyStale =
      servedStale ||
      (kp && kp.freshness !== 'live') ||
      (scales && scales.freshness !== 'live') ||
      alerts.some((alert) => alert.freshness === 'stale');
    const snapshot = {
      status: servedStale ? 'stale' : complete ? 'connected' : 'partial',
      enabled: true,
      fetchedAtUtc: new Date(
        Math.max(
          alertsEntry ? alertsEntry.atMs : 0,
          kpEntry ? kpEntry.atMs : 0,
          scalesEntry ? scalesEntry.atMs : 0,
        ),
      ).toISOString(),
      freshness: anyStale ? 'stale' : 'live',
      kp,
      scales,
      alerts,
      counts: {
        validatedAlerts: alertsEntry ? alertsEntry.value.validatedCount : 0,
        rejectedAlerts: alertsEntry ? alertsEntry.value.rejectedCount : 0,
        duplicateAlerts: alertsEntry ? alertsEntry.value.duplicateCount : 0,
        supersededAlerts: alertsEntry ? alertsEntry.value.supersededCount : 0,
        expiredAlerts: alertsEntry ? alertsEntry.value.expiredCount : 0,
        rejectedKpRows: kpEntry ? kpEntry.value.rejectedCount : 0,
      },
      provenance: {
        source: SPACE_WEATHER_SOURCE_NAME,
        sourcePage: SPACE_WEATHER_SOURCE_PAGE,
        alertsUrl: SPACE_WEATHER_ALERTS_URL,
        kpUrl: SPACE_WEATHER_KP_URL,
        scalesUrl: SPACE_WEATHER_SCALES_URL,
        attribution: SPACE_WEATHER_ATTRIBUTION,
        processing: SPACE_WEATHER_PROCESSING_LABEL,
      },
    };
    cachedSnapshot = snapshot;
    return snapshot;
  })();

  inFlight = request;
  try {
    return await request;
  } finally {
    if (inFlight === request) inFlight = null;
  }
}
