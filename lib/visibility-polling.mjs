/**
 * Visibility/connection-aware polling for client panels.
 *
 * Why: plain setInterval keeps firing in hidden tabs and while offline.
 * Some panels guarded the fetch itself, but then a returning user waited
 * up to a full interval for fresh data, offline retries burned the free
 * request budget, and slow responses could overlap the next tick.
 *
 * Contract:
 * - While the document is visible and online the cadence is exactly
 *   `intervalMs` (measured from attempt start, so a slow fetch does not
 *   stretch the period; a fetch longer than the interval is followed by
 *   a short floor gap instead of back-to-back requests).
 * - When a tick comes due while hidden or offline, no request is made
 *   and no timer is kept alive. On visibility return / reconnect the
 *   task runs immediately, but only if it is actually due — a brief
 *   tab switch does not refetch.
 * - Runs never overlap: wake/trigger during a flight coalesce into the
 *   schedule the flight sets when it completes.
 * - A task signals failure by returning `false` or throwing. The first
 *   retry waits one normal interval; further consecutive failures back
 *   off exponentially (2x, 4x, ...) with jitter, capped by
 *   `maxBackoffMs`. Success resets the backoff. This bounds request
 *   volume against a failing free-tier endpoint without weakening the
 *   healthy live cadence.
 * - `pauseWhenOffline: false` is for purely local clocks/animations
 *   that must keep ticking on screen while offline; they still pause
 *   while hidden.
 * - `stop()` clears the timer and removes listeners. A flight already
 *   in progress cannot be cancelled here; it simply never reschedules.
 */

const MAX_BACKOFF_CEILING_MS = 15 * 60 * 1000;
const OVERLONG_FLIGHT_FLOOR_MS = 1000;

export function defaultMaxBackoffMs(intervalMs) {
  return Math.max(intervalMs, Math.min(intervalMs * 4, MAX_BACKOFF_CEILING_MS));
}

export function pollingBackoffDelayMs(intervalMs, consecutiveFailures, options = {}) {
  const maxBackoffMs = options.maxBackoffMs ?? defaultMaxBackoffMs(intervalMs);
  const jitterRatio = options.jitterRatio ?? 0.2;
  const random = options.random ?? Math.random;
  if (consecutiveFailures <= 0) return intervalMs;
  const exponential = intervalMs * 2 ** (consecutiveFailures - 1);
  const capped = Math.min(exponential, maxBackoffMs);
  if (capped <= intervalMs || jitterRatio <= 0) return capped;
  const jitterFactor = 1 + (random() * 2 - 1) * jitterRatio;
  return Math.round(capped * jitterFactor);
}

export function browserPollingEnv() {
  return {
    isVisible: () =>
      typeof document === 'undefined' || document.visibilityState === 'visible',
    isOnline: () =>
      typeof navigator === 'undefined' || navigator.onLine !== false,
    addWakeListener: (onWake) => {
      if (typeof document === 'undefined' || typeof window === 'undefined') {
        return () => {};
      }
      document.addEventListener('visibilitychange', onWake);
      window.addEventListener('online', onWake);
      return () => {
        document.removeEventListener('visibilitychange', onWake);
        window.removeEventListener('online', onWake);
      };
    },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    now: () => Date.now(),
    random: () => Math.random(),
  };
}

export function createVisibilityPoller(options) {
  const {
    task,
    intervalMs,
    runImmediately = true,
    pauseWhenOffline = true,
    maxBackoffMs,
    jitterRatio = 0.2,
    env = browserPollingEnv(),
  } = options;
  if (typeof task !== 'function') throw new TypeError('polling task must be a function');
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new TypeError('intervalMs must be a positive number');
  }

  let started = false;
  let stopped = false;
  let inFlight = false;
  let failures = 0;
  let pendingDue = false;
  let lastAttemptAt = null;
  let nextDueAt = null;
  let timerId = null;
  let unsubscribeWake = null;

  const eligible = () =>
    env.isVisible() && (!pauseWhenOffline || env.isOnline());
  const isDue = () =>
    pendingDue || nextDueAt === null || env.now() >= nextDueAt;

  function clearTimer() {
    if (timerId !== null) {
      env.clearTimeout(timerId);
      timerId = null;
    }
  }

  function schedule(delayMs) {
    clearTimer();
    timerId = env.setTimeout(onTimer, Math.max(0, delayMs));
  }

  function onTimer() {
    timerId = null;
    if (stopped || inFlight) return;
    if (!eligible()) {
      // Pause fully: no timer churn in a hidden/offline tab. The wake
      // listener (visibilitychange / online) drives the catch-up run.
      pendingDue = true;
      return;
    }
    void run();
  }

  function onWake() {
    if (stopped || inFlight || !eligible()) return;
    if (isDue()) {
      void run();
    } else if (timerId === null && nextDueAt !== null) {
      schedule(nextDueAt - env.now());
    }
  }

  async function run() {
    if (stopped || inFlight) return false;
    if (!eligible()) {
      pendingDue = true;
      return false;
    }
    clearTimer();
    inFlight = true;
    pendingDue = false;
    lastAttemptAt = env.now();
    let success = true;
    try {
      success = (await task()) !== false;
    } catch {
      success = false;
    }
    inFlight = false;
    if (stopped) return true;
    failures = success ? 0 : failures + 1;
    const delayMs = pollingBackoffDelayMs(intervalMs, failures, {
      maxBackoffMs,
      jitterRatio,
      random: env.random,
    });
    nextDueAt = lastAttemptAt + delayMs;
    if (!eligible()) {
      // Went hidden/offline mid-flight: stay paused; onWake compares
      // against nextDueAt so a quick return does not refetch early.
      return true;
    }
    const remainingMs = nextDueAt - env.now();
    schedule(
      remainingMs > 0
        ? remainingMs
        : Math.min(OVERLONG_FLIGHT_FLOOR_MS, intervalMs),
    );
    return true;
  }

  return {
    start() {
      if (started || stopped) return;
      started = true;
      unsubscribeWake = env.addWakeListener(onWake);
      if (runImmediately) {
        if (eligible()) {
          void run();
        } else {
          pendingDue = true;
          nextDueAt = env.now();
        }
      } else {
        nextDueAt = env.now() + intervalMs;
        schedule(intervalMs);
      }
    },
    stop() {
      stopped = true;
      clearTimer();
      if (unsubscribeWake) {
        unsubscribeWake();
        unsubscribeWake = null;
      }
    },
    /** Manual refresh; with onlyIfDue it never fetches ahead of schedule. */
    trigger({ onlyIfDue = false } = {}) {
      if (stopped || inFlight) return false;
      if (onlyIfDue && !isDue()) return false;
      if (!eligible()) {
        pendingDue = true;
        return false;
      }
      void run();
      return true;
    },
    getState() {
      return {
        started,
        stopped,
        inFlight,
        failures,
        pendingDue,
        lastAttemptAt,
        nextDueAt,
        hasTimer: timerId !== null,
      };
    },
  };
}
