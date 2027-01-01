const ALLOWED_HOSTS = new Set([
  'earthquake.usgs.gov',
  'eonet.gsfc.nasa.gov',
  'www.gdacs.org',
  'www.seismicportal.eu',
  'api.weather.gov',
  // Regional official seismic catalogues (free, no API key).
  'api.geonet.org.nz',
  'webservices.ingv.it',
  'data.bmkg.go.id',
  'www.jma.go.jp',
  'deprem.afad.gov.tr',
  // AFAD redirects its public API host to this gateway host.
  'servisnet.afad.gov.tr',
  'earthquakes.ga.gov.au',
  'api.vedur.is',
  // NOA Greece FDSN event service (format=text; geojson is rejected).
  'eida.gein.noa.gr',
]);

const DEFAULT_TIMEOUT_MS = 2500;
const MAX_RESPONSE_BYTES = 1_000_000;

const RETRYABLE_REASONS = new Set(['timeout', 'network_error', 'http_502', 'http_503', 'http_504']);

/**
 * One bounded retry for transient upstream failures (timeout, network,
 * gateway 5xx). A single 2.5s attempt used to mark a healthy official
 * source unavailable for a whole sensing cycle; the retry costs one
 * extra request only on failure. Never retries 429 (rate limit) or
 * validation failures, and the final reason stays explicit.
 */
export async function fetchBoundedJsonWithRetry(input, options = {}) {
  const first = await fetchBoundedJson(input, options);
  if (first.ok || !RETRYABLE_REASONS.has(first.reason)) return first;
  const sleep = typeof options.sleepImpl === 'function'
    ? options.sleepImpl
    : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await sleep(300);
  const second = await fetchBoundedJson(input, options);
  return second.ok ? second : { ...second, reason: second.reason + ';after_retry:' + first.reason };
}

export async function fetchBoundedTextWithRetry(input, options = {}) {
  return fetchBoundedJsonWithRetry(input, { ...options, responseType: 'text' });
}

export async function fetchBoundedJson(
  input,
  {
    fetchImpl = fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxResponseBytes = MAX_RESPONSE_BYTES,
    responseType = 'json',
  } = {},
) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: 'invalid_url', data: null };
  }

  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    return { ok: false, reason: 'host_not_allowed', data: null };
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 10000) {
    return { ok: false, reason: 'invalid_timeout', data: null };
  }
  if (!Number.isInteger(maxResponseBytes) || maxResponseBytes < 1024 || maxResponseBytes > 5_000_000) {
    return { ok: false, reason: 'invalid_size_limit', data: null };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/geo+json, application/json', 'User-Agent': 'ForesightPaths/2.1.6 (https://foresight-paths-mainnet.vercel.app)' },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response || typeof response.ok !== 'boolean') {
      return { ok: false, reason: 'invalid_response', data: null };
    }
    if (!response.ok) {
      return { ok: false, reason: 'http_' + response.status, data: null };
    }

    const declaredLength = Number(response.headers?.get?.('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > maxResponseBytes) {
      controller.abort();
      return { ok: false, reason: 'response_too_large', data: null };
    }

    const body = await response.text();
    const actualBytes = new TextEncoder().encode(body).byteLength;
    if (actualBytes > maxResponseBytes) {
      return { ok: false, reason: 'response_too_large', data: null };
    }

    if (responseType === 'text') {
      return { ok: true, reason: 'ok', data: body };
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return { ok: false, reason: 'invalid_json', data: null };
    }

    return { ok: true, reason: 'ok', data };
  } catch {
    return {
      ok: false,
      reason: controller.signal.aborted ? 'timeout' : 'network_error',
      data: null,
    };
  } finally {
    clearTimeout(timeout);
  }
}
