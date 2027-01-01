// Local alert center logic: pure, dependency-free, no server push.
// Alerts fire only while the app is open in the browser; there is no
// Web Push/VAPID backend and copy must never claim otherwise.

export const ALERT_PREFS_KEY = 'foresight.alertCenter.prefs.v1';
export const ALERT_SEEN_KEY = 'foresight.alertCenter.seen.v1';
export const ALERT_PRIMED_KEY = 'foresight.alertCenter.primed.v1';
export const ALERT_POLL_MS = 5 * 60 * 1000;
export const ALERT_SEEN_LIMIT = 500;
/** A signal older than this is history, not a new alert. */
export const ALERT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ALERT_FUTURE_SKEW_MS = 5 * 60 * 1000;

export const DEFAULT_ALERT_PREFS = Object.freeze({
  enabled: false,
  minSeverity: 5,
});

/**
 * @param {unknown} raw
 * @returns {{enabled:boolean,minSeverity:number}}
 */
export function normalizeAlertPrefs(raw) {
  const prefs = raw && typeof raw === 'object' ? raw : {};
  const minSeverity = Number(prefs.minSeverity);
  return {
    enabled: prefs.enabled === true,
    minSeverity:
      Number.isFinite(minSeverity) && minSeverity >= 0 && minSeverity <= 10
        ? minSeverity
        : DEFAULT_ALERT_PREFS.minSeverity,
  };
}

function signalOccurredMs(signal) {
  const raw = signal?.occurredAtIso ?? signal?.publishedAtIso ?? signal?.occurredAt;
  const ms = typeof raw === 'string' ? Date.parse(raw) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Pick signals that are new (unseen id) and at/above the severity floor.
 *
 * Priming is an explicit persisted flag, not "seen is empty": a first poll
 * returning an empty/degraded snapshot used to leave seen empty, so the
 * next poll primed again and silently buried the first genuine new event.
 * Callers pass `primed` from storage and persist `nextPrimed`. For legacy
 * callers that omit it, a non-empty seen set implies already primed.
 *
 * Duplicate ids in one batch alert once. A signal whose occurrence time is
 * older than ALERT_MAX_AGE_MS (or implausibly future) never alerts as
 * "new" when it re-enters the snapshot. Seen ids for signals still present
 * are retained ahead of absent ones, so cap eviction cannot re-alert an
 * event that is still in the snapshot.
 *
 * @param {Array<{id:string,magnitudeOrSeverity:number,title:string,locationName?:string,occurredAtIso?:string,publishedAtIso?:string}>} signals
 * @param {Iterable<string>} seenIds
 * @param {{enabled:boolean,minSeverity:number}} prefs
 * @param {{primed?:boolean, nowMs?:number}} [options]
 * @returns {{alerts:Array<{id:string,magnitudeOrSeverity:number,title:string,locationName?:string}>, nextSeen:string[], primed:boolean, nextPrimed:boolean}}
 */
export function selectNewAlerts(signals, seenIds, prefs, options = {}) {
  const seen = new Set(seenIds ?? []);
  const nowMs = Number.isFinite(options?.nowMs) ? options.nowMs : Date.now();
  const alreadyPrimed = typeof options?.primed === 'boolean' ? options.primed : seen.size > 0;
  const list = [];
  const batchIds = new Set();
  for (const signal of Array.isArray(signals) ? signals : []) {
    if (!signal || typeof signal.id !== 'string' || batchIds.has(signal.id)) continue;
    batchIds.add(signal.id);
    list.push(signal);
  }
  const primed = !alreadyPrimed;
  const alerts =
    primed || !prefs?.enabled
      ? []
      : list.filter((s) => {
          if (seen.has(s.id)) return false;
          if (!Number.isFinite(s.magnitudeOrSeverity) || s.magnitudeOrSeverity < prefs.minSeverity) return false;
          const occurredMs = signalOccurredMs(s);
          if (occurredMs !== null
            && (occurredMs < nowMs - ALERT_MAX_AGE_MS || occurredMs > nowMs + ALERT_FUTURE_SKEW_MS)) return false;
          return true;
        });
  for (const s of list) seen.add(s.id);
  // Keep ids still present in this snapshot first; evict absent ids oldest
  // first so a still-present signal can never re-alert after cap eviction.
  const present = list.map((s) => s.id);
  const absent = [...seen].filter((id) => !batchIds.has(id));
  const nextSeen = [...absent.slice(-Math.max(0, ALERT_SEEN_LIMIT - present.length)), ...present]
    .slice(-ALERT_SEEN_LIMIT);
  return { alerts, nextSeen, primed, nextPrimed: true };
}
