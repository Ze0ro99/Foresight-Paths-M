export const ABU_SAIDEN_RATE_LIMITS = Object.freeze({
  perMinute: 3,
  perDay: 10,
});

// Reserve conservatively against Cloudflare's account-wide 10,000-Neuron free allocation.
// Foresight caps its own daily allocation at 7,000 Neurons and leaves 3,000 for other account workloads.
export const ABU_SAIDEN_AI_BUDGET = Object.freeze({
  dailyNeurons: 7_000,
  reservePerRequest: 50,
});

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function safeCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function evaluateAbuSaidenQuota(previous, nowMs, limits = ABU_SAIDEN_RATE_LIMITS) {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new TypeError('A non-negative integer timestamp is required.');
  }
  if (!limits || !Number.isSafeInteger(limits.perMinute) || limits.perMinute < 1
    || !Number.isSafeInteger(limits.perDay) || limits.perDay < 1) {
    throw new TypeError('Valid per-minute and per-day limits are required.');
  }

  const minuteWindow = Math.floor(nowMs / MINUTE_MS);
  const dayWindow = Math.floor(nowMs / DAY_MS);
  const minuteCount = previous && previous.minuteWindow === minuteWindow
    ? safeCount(previous.minuteCount)
    : 0;
  const dayCount = previous && previous.dayWindow === dayWindow
    ? safeCount(previous.dayCount)
    : 0;

  if (dayCount >= limits.perDay) {
    return {
      allowed: false,
      reason: 'daily_limit',
      retryAfterSeconds: Math.max(1, Math.ceil((((dayWindow + 1) * DAY_MS) - nowMs) / 1000)),
    };
  }

  if (minuteCount >= limits.perMinute) {
    return {
      allowed: false,
      reason: 'minute_limit',
      retryAfterSeconds: Math.max(1, Math.ceil((((minuteWindow + 1) * MINUTE_MS) - nowMs) / 1000)),
    };
  }

  const next = {
    minuteWindow,
    minuteCount: minuteCount + 1,
    dayWindow,
    dayCount: dayCount + 1,
    updatedAtMs: nowMs,
  };

  return {
    allowed: true,
    minuteRemaining: limits.perMinute - next.minuteCount,
    dailyRemaining: limits.perDay - next.dayCount,
    next,
  };
}
