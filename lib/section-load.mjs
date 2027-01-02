/**
 * Fault-isolated section loading for portal panels.
 *
 * Panels used to load independent sections with one Promise.all inside
 * a single catch (or throw on the first section error before applying
 * any state). One failing section therefore discarded every healthy
 * section that had already loaded, and transient failures were
 * reported as definitive states ("not configured", "store not
 * deployed") even though the real state was simply unknown.
 *
 * settleSections runs each named loader independently and never
 * rejects: callers apply each available section, keep the last known
 * state of failed sections (never clear it), leave availability flags
 * at their previous/unknown value on failure, and surface one honest
 * partial-load notice naming that some sections could not be loaded.
 */

/**
 * @param {Record<string, () => Promise<unknown> | unknown>} loaders
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{results: Record<string, {available: boolean, data: unknown}>, failed: string[]}>}
 */
export async function settleSections(loaders, options = {}) {
  const names = Object.keys(loaders ?? {});
  const timeoutMs = Number.isFinite(options?.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : null;
  const runLoader = async (name) => {
    const pending = loaders[name]();
    if (!timeoutMs) return pending;
    // A hung section must not hang the whole panel: after the budget
    // it counts as failed (partial), the rest still apply. The late
    // result is ignored, never applied out of order.
    let timer;
    try {
      return await Promise.race([
        pending,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('SECTION_LOAD_TIMEOUT')),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  const settled = await Promise.allSettled(names.map(runLoader));
  const results = {};
  const failed = [];
  names.forEach((name, index) => {
    const outcome = settled[index];
    if (outcome.status === 'fulfilled') {
      results[name] = { available: true, data: outcome.value };
    } else {
      results[name] = { available: false, data: null };
      failed.push(name);
    }
  });
  return { results, failed };
}
