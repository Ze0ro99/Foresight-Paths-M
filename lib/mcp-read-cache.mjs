// Bounded in-isolate cache for read-only public MCP datasets.
//
// Purpose: keep repeated public reads off Supabase / the app snapshot (and off
// the owner's 4 GB device, which should never serve this traffic) without
// pretending the result is live telemetry. Every result carries its cache
// status and age so callers can judge freshness honestly.
//
// Guarantees:
// - Concurrent misses for the same key coalesce into one upstream load.
// - A failed refresh may serve the previous value only inside the bounded
//   stale-if-error window, and is labelled `stale`.
// - Failures are never cached; a later call retries upstream.
// - Memory is bounded by maxEntries with least-recently-used eviction
//   (never a clear-all, which would stampede upstream on the next burst).
// - This is per-isolate memory only: no persistence, no shared state, and
//   only public read-only payloads may be stored here.

export function createMcpReadCache({
  freshMs = 60_000,
  staleIfErrorMs = 300_000,
  maxEntries = 200,
} = {}) {
  const entries = new Map(); // key -> { at, value }
  const inFlight = new Map(); // key -> Promise<result>

  function describe(entry, status, now) {
    return {
      value: entry.value,
      cache: {
        status,
        stale: status === 'stale',
        ageSeconds: Math.max(0, Math.floor((now - entry.at) / 1000)),
        fetchedAtUtc: new Date(entry.at).toISOString(),
        freshForSeconds: Math.floor(freshMs / 1000),
      },
    };
  }

  function remember(key, entry) {
    entries.delete(key);
    entries.set(key, entry);
    while (entries.size > maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  async function load(key, loader, now) {
    try {
      const value = await loader();
      const entry = { at: now(), value };
      remember(key, entry);
      return describe(entry, 'miss', entry.at);
    } catch (error) {
      const previous = entries.get(key);
      const failedAt = now();
      if (previous && failedAt - previous.at <= staleIfErrorMs) {
        // Touch for LRU ordering without refreshing the fetch timestamp:
        // the age reported to callers must keep growing honestly.
        entries.delete(key);
        entries.set(key, previous);
        return describe(previous, 'stale', failedAt);
      }
      if (previous) entries.delete(key);
      throw error;
    } finally {
      inFlight.delete(key);
    }
  }

  return {
    async get(key, loader, now = Date.now) {
      const current = entries.get(key);
      const at = now();
      if (current && at - current.at < freshMs && at >= current.at) {
        entries.delete(key);
        entries.set(key, current);
        return describe(current, 'hit', at);
      }
      const pending = inFlight.get(key);
      if (pending) return pending;
      const promise = load(key, loader, now);
      inFlight.set(key, promise);
      return promise;
    },
    size() {
      return entries.size;
    },
  };
}
