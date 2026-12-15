const FRESH_MINUTES = 15;
const STALE_MINUTES = 60;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function toTimestamp(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return NaN;
  return Date.parse(value);
}

/**
 * Derive the age of the newest stored observation from its timestamp.
 * The response-generation time is deliberately not used as an observation time.
 */
/**
 * @returns {{ ageSeconds: number | null, freshness: 'fresh' | 'aging' | 'stale' | 'unavailable' }}
 */
export function getNewsObservationState(observedAtUtc, now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const observedAtMs = toTimestamp(observedAtUtc);
  if (
    !Number.isFinite(nowMs) ||
    !Number.isFinite(observedAtMs) ||
    observedAtMs > nowMs + MAX_FUTURE_SKEW_MS
  ) {
    return { ageSeconds: null, freshness: 'unavailable' };
  }

  const ageSeconds = Math.max(0, Math.floor((nowMs - observedAtMs) / 1000));
  const freshness = ageSeconds <= FRESH_MINUTES * 60
    ? 'fresh'
    : ageSeconds <= STALE_MINUTES * 60
      ? 'aging'
      : 'stale';
  return { ageSeconds, freshness };
}

/** Format the live observation age using the selected interface language. */
export function formatNewsObservationAge(ageSeconds, locale = 'en-US') {
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return null;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'long' });
  const age = Math.floor(ageSeconds);
  if (age < 60) return relative.format(-age, 'second');
  const minutes = Math.floor(age / 60);
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  return relative.format(-Math.floor(hours / 24), 'day');
}
