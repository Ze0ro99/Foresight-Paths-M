export const REQUIRED_PUBLIC_CACHE_TABLES = Object.freeze([
  'public_source_registry',
  'public_news_items',
  'public_hazard_events',
  'public_cisa_kev_items',
  'public_data_import_runs',
]);

export const REQUIRED_PUBLIC_CACHE_INDEXES = Object.freeze([
  'public_news_published_idx',
  'public_news_category_published_idx',
  'public_news_source_observed_idx',
  'public_hazard_observed_idx',
  'public_hazard_type_severity_idx',
  'public_hazard_geo_idx',
  'public_cisa_due_date_idx',
  'public_cisa_observed_idx',
  'public_import_runs_dataset_time_idx',
]);

/**
 * A deployment can have a PUBLIC_DB binding before its application schema is
 * initialized. Check the complete public-only table and index set before a
 * scheduled refresh is allowed to write. Any missing object, malformed result
 * or D1 exception is treated as not ready (fail closed).
 */
export async function isPublicCacheSchemaReady(database) {
  if (!database || typeof database.prepare !== 'function') return false;

  try {
    const requiredNames = [
      ...REQUIRED_PUBLIC_CACHE_TABLES,
      ...REQUIRED_PUBLIC_CACHE_INDEXES,
    ];
    const placeholders = requiredNames.map(() => '?').join(', ');
    const query = "SELECT type, name FROM sqlite_master WHERE " +
      "((type = 'table' AND name IN (" +
      REQUIRED_PUBLIC_CACHE_TABLES.map(() => '?').join(', ') +
      ")) OR (type = 'index' AND name IN (" +
      REQUIRED_PUBLIC_CACHE_INDEXES.map(() => '?').join(', ') + ")))";
    const result = await database
      .prepare(query)
      .bind(...requiredNames)
      .all();
    if (!result || !Array.isArray(result.results)) return false;

    const presentTables = new Set(
      result.results
        .filter(row => row && row.type === 'table' && typeof row.name === 'string')
        .map(row => row.name),
    );
    const presentIndexes = new Set(
      result.results
        .filter(row => row && row.type === 'index' && typeof row.name === 'string')
        .map(row => row.name),
    );
    return REQUIRED_PUBLIC_CACHE_TABLES.every(name => presentTables.has(name)) &&
      REQUIRED_PUBLIC_CACHE_INDEXES.every(name => presentIndexes.has(name));
  } catch {
    return false;
  }
}
