const MAX_PUBLIC_READ_LIMIT = 8;

const DATASETS = Object.freeze({
  news: {
    table: 'public_news_items',
    filterColumn: 'observed_at',
    columns: [
      'id','source_id','source_key','external_id','category','title','summary',
      'canonical_url','source_domain','language_code','source_country',
      'published_at','observed_at','fetched_at','content_hash','evidence_class',
      'provenance_sha256','freshness_state',
    ],
    orderBy: 'observed_at DESC, id DESC',
  },
  hazards: {
    table: 'public_hazard_events',
    filterColumn: 'observed_at',
    columns: [
      'id','source_id','source_key','external_id','hazard_type','title',
      'description','severity_label','magnitude','latitude','longitude',
      'location_label','occurred_at','observed_at','source_url','status',
      'provenance_sha256','freshness_state',
    ],
    orderBy: 'observed_at DESC, id DESC',
  },
  kev: {
    table: 'public_cisa_kev_items',
    filterColumn: 'observed_at',
    columns: [
      'cve_id','source_key','vendor_project','product','vulnerability_name',
      'date_added','short_description','required_action','due_date',
      'known_ransomware_campaign_use','forensic_triage','cwes_json',
      'catalog_version','catalog_date_released','source_url','observed_at',
      'updated_at','provenance_sha256','freshness_state',
    ],
    orderBy: 'observed_at DESC, cve_id DESC',
  },
  sources: {
    table: 'public_source_registry',
    filterColumn: null,
    columns: [
      'source_key','source_id','display_name','source_type','endpoint_host',
      'attribution_url','enabled','coverage_note','last_checked_at',
      'last_success_at','last_error_at','last_error_code',
      'freshness_state','provenance_sha256',
    ],
    orderBy: 'display_name ASC, source_key ASC',
  },
});

function validateSince(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 40) {
    throw new Error('PUBLIC_READ_INVALID_SINCE');
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp > Date.now() + 5 * 60_000) {
    throw new Error('PUBLIC_READ_INVALID_SINCE');
  }
  return new Date(timestamp).toISOString();
}

function validateLimit(value) {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^[1-8]$/.test(value)
      ? Number(value)
      : NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_PUBLIC_READ_LIMIT) {
    throw new Error('PUBLIC_READ_INVALID_LIMIT');
  }
  return parsed;
}

export function getPublicDatasetNames() {
  return Object.keys(DATASETS);
}

export async function readPublicDataset(database, dataset, options = {}) {
  if (!database || typeof database.prepare !== 'function') {
    throw new Error('PUBLIC_READ_BINDING_UNAVAILABLE');
  }
  if (typeof dataset !== 'string' || !Object.hasOwn(DATASETS, dataset)) {
    throw new Error('PUBLIC_READ_UNKNOWN_DATASET');
  }

  const spec = DATASETS[dataset];
  const limit = validateLimit(options.limit ?? 8);
  const since = dataset === 'sources' ? null : validateSince(options.since);
  const columns = spec.columns.join(', ');
  const filters = [];
  const bindings = [];

  if (since && spec.filterColumn) {
    filters.push(spec.filterColumn + ' >= ?');
    bindings.push(since);
  }
  bindings.push(limit);

  const sql = [
    'SELECT ' + columns,
    'FROM ' + spec.table,
    filters.length ? 'WHERE ' + filters.join(' AND ') : '',
    'ORDER BY ' + spec.orderBy,
    'LIMIT ?',
  ].filter(Boolean).join(' ');

  const result = await database.prepare(sql).bind(...bindings).all();
  if (!result || !Array.isArray(result.results)) {
    throw new Error('PUBLIC_READ_INVALID_D1_RESULT');
  }

  return {
    dataset,
    rows: result.results,
    rowCount: result.results.length,
    limit,
    since,
  };
}
