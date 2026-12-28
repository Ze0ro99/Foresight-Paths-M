/**
 * Deduplicates overlapping Pi payment callbacks without permanently locking
 * out the next SDK retry after a transient server/network error.
 *
 * Pi's SDK may invoke approval and completion callbacks again roughly every
 * ten seconds while its corresponding server-side operation is unresolved.
 *
 * @template {(...args: never[]) => Promise<unknown>} Handler
 * @param {Handler} handler
 * @returns {(...args: Parameters<Handler>) => Promise<void>}
 */
export function createRetryablePiPaymentCallback(handler) {
  if (typeof handler !== 'function') {
    throw new TypeError('A Pi payment callback handler is required.');
  }

  let inFlight = null;
  let completed = false;

  return async (...args) => {
    if (completed) return;
    if (inFlight) return inFlight;

    const attempt = Promise.resolve().then(() => handler(...args));
    inFlight = attempt;
    try {
      await attempt;
      completed = true;
    } finally {
      if (inFlight === attempt) inFlight = null;
    }
  };
}
