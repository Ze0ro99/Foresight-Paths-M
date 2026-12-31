// Local alert center logic: pure, dependency-free, no server push.
// Alerts fire only while the app is open in the browser; there is no
// Web Push/VAPID backend and copy must never claim otherwise.

export const ALERT_PREFS_KEY = 'foresight.alertCenter.prefs.v1';
export const ALERT_SEEN_KEY = 'foresight.alertCenter.seen.v1';
export const ALERT_POLL_MS = 5 * 60 * 1000;
export const ALERT_SEEN_LIMIT = 500;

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

/**
 * Pick signals that are new (unseen id) and at/above the severity floor.
 * First run (empty seen set) primes silently so enabling alerts never
 * floods the user with historical events.
 * @param {Array<{id:string,magnitudeOrSeverity:number,title:string,locationName?:string}>} signals
 * @param {Iterable<string>} seenIds
 * @param {{enabled:boolean,minSeverity:number}} prefs
 * @returns {{alerts:Array<{id:string,magnitudeOrSeverity:number,title:string,locationName?:string}>, nextSeen:string[], primed:boolean}}
 */
export function selectNewAlerts(signals, seenIds, prefs) {
  const seen = new Set(seenIds ?? []);
  const list = Array.isArray(signals) ? signals.filter((s) => s && typeof s.id === 'string') : [];
  const primed = seen.size === 0;
  const alerts =
    primed || !prefs?.enabled
      ? []
      : list.filter(
          (s) =>
            !seen.has(s.id) &&
            Number.isFinite(s.magnitudeOrSeverity) &&
            s.magnitudeOrSeverity >= prefs.minSeverity,
        );
  for (const s of list) seen.add(s.id);
  const nextSeen = Array.from(seen).slice(-ALERT_SEEN_LIMIT);
  return { alerts, nextSeen, primed };
}
