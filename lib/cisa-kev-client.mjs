/**
 * One shared browser fetch for /api/cyber/kev. The cyber portal mounts
 * CisaKevPanel and CyberDefensePlaybooks side by side; without this they
 * each issued their own request (one of them cache:'no-store'), doubling
 * egress and Supabase reads for identical data. Concurrent callers share
 * the in-flight promise; successful payloads are reused for five minutes
 * (the route itself is CDN-cached for 15). Failures are never cached, and
 * force:true (manual refresh button) always refetches.
 */
export const CISA_KEV_CLIENT_TTL_MS = 5 * 60 * 1000;

let cachedPayload = null;
let cachedAtMs = 0;
let inFlight = null;

export async function fetchCisaKevPayload({ force = false, fetchImpl, nowMs } = {}) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  if (!force && cachedPayload && now - cachedAtMs < CISA_KEV_CLIENT_TTL_MS) {
    return cachedPayload;
  }
  if (!force && inFlight) return inFlight;
  const doFetch = fetchImpl || ((url, init) => fetch(url, init));
  const request = (async () => {
    const response = await doFetch('/api/cyber/kev', { cache: 'default' });
    const payload = await response.json().catch(() => null);
    // 'partial' (priority subset and/or stale cache) is a usable, honest
    // payload — rejecting it hid the catalog exactly when it was partial.
    if (!response.ok || !payload || (payload.status !== 'ok' && payload.status !== 'partial') || !Array.isArray(payload.vulnerabilities)) {
      throw new Error('CISA_KEV_UNAVAILABLE');
    }
    cachedPayload = payload;
    cachedAtMs = typeof nowMs === 'number' ? nowMs : Date.now();
    return payload;
  })();
  if (!force) inFlight = request;
  try {
    return await request;
  } finally {
    if (inFlight === request) inFlight = null;
  }
}

export function resetCisaKevClientCacheForTests() {
  cachedPayload = null;
  cachedAtMs = 0;
  inFlight = null;
}
