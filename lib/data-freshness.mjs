// Honest data-freshness helpers shared by live indicators (map HUD, Pi
// Mainnet observatory). A pulsing "live" indicator must only animate while
// the underlying snapshot is actually recent; stale or missing data renders
// a static indicator plus a truthful age label instead of implying liveness.

export const FRESH_WINDOW_MS = 15 * 60 * 1000;
export const STALE_WINDOW_MS = 60 * 60 * 1000;

/**
 * @param {string | null | undefined} iso snapshot timestamp
 * @param {number} nowMs current time in epoch milliseconds
 * @returns {{ state: 'fresh' | 'aging' | 'stale' | 'unknown', ageMs: number | null }}
 */
export function freshnessState(iso, nowMs = Date.now()) {
  const parsed = typeof iso === 'string' ? Date.parse(iso) : NaN;
  if (!Number.isFinite(parsed) || !Number.isFinite(nowMs)) {
    return { state: 'unknown', ageMs: null };
  }
  // Clock skew can put a snapshot slightly in the future; clamp to zero age
  // rather than reporting a negative age.
  const ageMs = Math.max(0, nowMs - parsed);
  if (ageMs <= FRESH_WINDOW_MS) return { state: 'fresh', ageMs };
  if (ageMs <= STALE_WINDOW_MS) return { state: 'aging', ageMs };
  return { state: 'stale', ageMs };
}

/**
 * Short relative-age label, e.g. "just now" / "قبل 5 د" / "2h ago".
 * Returns null when the timestamp is unknown so callers can show an
 * explicit "not available" label instead of a fabricated age.
 * @param {string | null | undefined} iso
 * @param {boolean} ar
 * @param {number} nowMs
 * @returns {string | null}
 */
export function formatAgeLabel(iso, ar, nowMs = Date.now()) {
  const { ageMs } = freshnessState(iso, nowMs);
  if (ageMs === null) return null;
  const seconds = Math.floor(ageMs / 1000);
  if (seconds < 45) return ar ? 'الآن' : 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return ar ? `قبل ${minutes} د` : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return ar ? `قبل ${hours} س` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return ar ? `قبل ${days} يوم` : `${days}d ago`;
}
