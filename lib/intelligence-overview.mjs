/**
 * Shaping helpers for /api/intelligence/overview.
 *
 * Buried-signal audit (live 2027-01-01): the hazards window was the six
 * newest hazard_events rows, which were three earthquakes duplicated
 * across USGS + GDACS — half the window was the same incidents twice,
 * burying every other hazard type. Sources carried last_success_at with
 * no age, so a source silent for hours read identically to a fresh one
 * under a top-level "connected". These helpers dedupe same-incident
 * hazard rows and annotate source age; they invent nothing.
 */

function parseMs(value) {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Same-incident key for hazard rows: type + occurrence minute + coarse
 * coordinates. USGS and GDACS rows for one quake share the origin second
 * and near-identical epicentre (verified live: identical occurred_at,
 * titles differ), while distinct events minutes or degrees apart keep
 * separate keys. Rows without usable time/coords are never merged.
 */
export function hazardIncidentKey(row) {
  if (!row || typeof row !== 'object') return null;
  const occurredMs = parseMs(row.occurred_at);
  const lat = Number(row.latitude);
  const lng = Number(row.longitude);
  if (occurredMs === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const minute = Math.floor(occurredMs / 60000);
  return [String(row.hazard_type ?? 'hazard'), minute, lat.toFixed(1), lng.toFixed(1)].join('|');
}

/** Dedupe same-incident hazards (newest copy wins), then cap. */
export function dedupeHazardRows(rows, limit = 6) {
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(50, limit)) : 6;
  const seen = new Set();
  const kept = [];
  const sorted = [...(Array.isArray(rows) ? rows : [])].sort((a, b) =>
    (parseMs(b?.occurred_at) ?? 0) - (parseMs(a?.occurred_at) ?? 0));
  for (const row of sorted) {
    const key = hazardIncidentKey(row);
    if (key !== null) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    kept.push(row);
    if (kept.length >= safeLimit) break;
  }
  return kept;
}

/**
 * Annotate registry sources with age since last success. A source whose
 * last success is older than the bound (or missing, or followed by a
 * newer error) is labelled stale — the overview must not present it as
 * equally live under "connected". The bound is generous (sources refresh
 * on different schedules; CNEOS/WHO are slow) and only catches silence.
 */
export const INTELLIGENCE_SOURCE_STALE_AFTER_SECONDS = 6 * 60 * 60;

export function annotateSourceFreshness(sources, nowMs = Date.now()) {
  return (Array.isArray(sources) ? sources : []).map((source) => {
    if (!source || typeof source !== 'object') return source;
    const successMs = parseMs(source.last_success_at);
    const errorMs = parseMs(source.last_error_at);
    const ageSeconds = successMs === null
      ? null
      : Math.max(0, Math.floor((nowMs - successMs) / 1000));
    const stale = successMs === null
      || successMs > nowMs + 5 * 60 * 1000
      || ageSeconds > INTELLIGENCE_SOURCE_STALE_AFTER_SECONDS
      || (errorMs !== null && errorMs > successMs);
    return { ...source, lastSuccessAgeSeconds: ageSeconds, stale };
  });
}

/**
 * Cache policy: a partial or empty overview must not be pinned at the CDN
 * as a false zero / false "connected" for every visitor. Only a complete
 * connected snapshot earns the shared cache.
 */
export function intelligenceOverviewCacheControl({ status, unavailableCount } = {}) {
  return status === 'connected' && (!Number.isFinite(unavailableCount) || unavailableCount === 0)
    ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=120'
    : 'no-store';
}
