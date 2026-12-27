export const REQUIRED_PUBLIC_CACHE_TABLES = Object.freeze([
  'public_source_registry',
  'public_news_items',
  'public_hazard_events',
  'public_cisa_kev_items',
  'public_data_import_runs',
]);

/**
 * A deployment can have a PUBLIC_DB binding before its application schema is
 * initialized. Check the complete public-only table set before a scheduled
 * refresh is allowed to write. Any missing table, malformed result or D1
 * exception is treated as not ready (fail closed).
 */
export async function isPublicCacheSchemaReady(database) {
  if (!database || typeof database.prepare !== 'function') return false;

  try {
    const placeholders = REQUIRED_PUBLIC_CACHE_TABLES.map(() => '?').join(', ');
    const query = "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (" +
      placeholders + ')';
    const result = await database
      .prepare(query)
      .bind(...REQUIRED_PUBLIC_CACHE_TABLES)
      .all();
    if (!result || !Array.isArray(result.results)) return false;

    const present = new Set(
      result.results
        .filter(row => row && typeof row === 'object' && typeof row.name === 'string')
        .map(row => row.name),
    );
    return REQUIRED_PUBLIC_CACHE_TABLES.every(name => present.has(name));
  } catch {
    return false;
  }
}
