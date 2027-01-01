/**
 * Decision logic for deferring below-the-fold home panels (phase 26g).
 *
 * The home page used to mount every panel at once: all of their JS was in
 * the first-load bundle and every panel fetched and started its polling
 * timers on page load, even panels far below the map that a visitor on a
 * 4 GB laptop or a phone may never scroll to. Panels now mount when they
 * approach the viewport, when a deep link names them, or immediately when
 * the browser cannot observe intersections (never hide content).
 */
export const DEFERRED_MOUNT_ROOT_MARGIN = '600px 0px';

/** Minimum gap before a visibility-return may trigger another refresh. */
export const VISIBILITY_REFRESH_MIN_GAP_MS = 60_000;

export function shouldMountDeferredPanel({ hash = '', id = '', intersecting = false, hasObserver = true } = {}) {
  if (!hasObserver) return true;
  if (intersecting) return true;
  if (id && hash === `#${id}`) return true;
  return false;
}

/**
 * A tab that flips hidden→visible repeatedly (alt-tab, phone app switch)
 * must not refetch feeds that were refreshed seconds ago; the regular
 * interval still governs freshness. Manual refresh stays unguarded.
 */
export function shouldRefreshOnVisibilityReturn(lastRefreshAtMs, nowMs, minGapMs = VISIBILITY_REFRESH_MIN_GAP_MS) {
  if (!Number.isFinite(lastRefreshAtMs) || lastRefreshAtMs <= 0) return true;
  if (!Number.isFinite(nowMs)) return true;
  return nowMs - lastRefreshAtMs >= minGapMs;
}
