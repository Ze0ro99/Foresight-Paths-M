import { createHash } from 'node:crypto';
import {
  mapPublicCisaKevItem,
  mapPublicHazardEvent,
  mapPublicNewsItem,
  mapPublicSourceRegistryRow,
  validatePublicBatch,
} from './public-data-contract.mjs';
import { buildPublicDataDryRun } from './public-data-dry-run.mjs';

export const PREVIEW_PUBLIC_DB = Object.freeze({
  binding: 'PUBLIC_DB_PREVIEW',
  name: 'foresight-public-cache-preview',
  id: '9a3d97e9-91ef-44f5-b0ac-17104f184727',
});
export const PREVIEW_PRIVATE_DB = Object.freeze({
  binding: 'DB_PREVIEW',
  name: 'foresight-paths-d1-preview',
  id: '893fbc23-93d0-4342-838b-b9c7480fe8cc',
});
export const MAX_PREVIEW_IMPORT_ROWS = 25_000;
export const MAX_PREVIEW_SQL_STATEMENTS = 100;
export const MAX_PREVIEW_SQL_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_PREVIEW_SQL_STATEMENT_BYTES = 90_000;

const DATASET_DEFINITIONS = Object.freeze({
  source_registry: {
    table: 'public_source_registry',
    conflict: ['source_key'],
    columns: [
      'source_key', 'source_id', 'display_name', 'source_type', 'endpoint_host',
      'attribution_url', 'enabled', 'coverage_note', 'last_checked_at',
      'last_success_at', 'last_error_at', 'last_error_code', 'metadata_json',
      'created_at', 'updated_at', 'provenance_sha256', 'freshness_state', 'imported_at',
    ],
    numeric: new Set(['enabled']),
    json: new Set(['metadata_json']),
  },
  news_items: {
    table: 'public_news_items',
    conflict: ['source_key', 'external_id'],
    columns: [
      'id', 'source_id', 'source_key', 'external_id', 'category', 'title',
      'summary', 'canonical_url', 'source_domain', 'language_code', 'source_country',
      'published_at', 'observed_at', 'fetched_at', 'content_hash', 'evidence_class',
      'metadata_json', 'provenance_sha256', 'freshness_state', 'imported_at',
    ],
    numeric: new Set(),
    json: new Set(['metadata_json']),
  },
  hazard_events: {
    table: 'public_hazard_events',
    conflict: ['source_key', 'external_id'],
    columns: [
      'id', 'source_id', 'source_key', 'external_id', 'hazard_type', 'title',
      'description', 'severity_label', 'magnitude', 'latitude', 'longitude',
      'location_label', 'occurred_at', 'observed_at', 'source_url', 'status',
      'properties_json', 'provenance_sha256', 'freshness_state', 'imported_at',
    ],
    numeric: new Set(['magnitude', 'latitude', 'longitude']),
    json: new Set(['properties_json']),
  },
  cisa_kev_items: {
    table: 'public_cisa_kev_items',
    conflict: ['cve_id'],
    columns: [
      'cve_id', 'source_key', 'vendor_project', 'product', 'vulnerability_name',
      'date_added', 'short_description', 'required_action', 'due_date',
      'known_ransomware_campaign_use', 'forensic_triage', 'cwes_json',
      'catalog_version', 'catalog_date_released', 'source_url', 'observed_at',
      'updated_at', 'provenance_sha256', 'freshness_state', 'imported_at',
    ],
    numeric: new Set(),
    json: new Set(['cwes_json']),
  },
});

const DATASET_ORDER = ['source_registry', 'news_items', 'hazard_events', 'cisa_kev_items'];
const MAX_ROWS_PER_SQL_FILE = MAX_PREVIEW_SQL_STATEMENTS - 1;

function hashText(value) {
  return createHash('sha256').update(value).digest('hex');
}

function hashRows(rows) {
  return hashText(rows.map(row => row.provenance_sha256).sort().join('\n'));
}

function errorCode(error) {
  const message = error instanceof Error ? error.message : '';
  const prefix = message.split(':', 1)[0];
  return /^[A-Z0-9_]{3,80}$/.test(prefix) ? prefix : 'PUBLIC_DATA_PREVIEW_IMPORT_REJECTED';
}

function withImportTimestamp(row, importedAt) {
  return { ...row, imported_at: importedAt };
}

function assertMappedRow(dataset, row) {
  const definition = DATASET_DEFINITIONS[dataset];
  if (!definition || !row || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_ROW_INVALID');
  }
  const keys = Object.keys(row);
  if (
    keys.length !== definition.columns.length ||
    keys.some(key => !definition.columns.includes(key))
  ) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_COLUMN_MISMATCH');
  }
  for (const column of definition.columns) {
    const value = row[column];
    if (value === null) continue;
    if (definition.numeric.has(column)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_NUMERIC_FIELD_INVALID:' + column);
      }
      if (column === 'enabled' && value !== 0 && value !== 1) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_ENABLED_INVALID');
      }
      if (column === 'latitude' && (value < -90 || value > 90)) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_LATITUDE_INVALID');
      }
      if (column === 'longitude' && (value < -180 || value > 180)) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_LONGITUDE_INVALID');
      }
      continue;
    }
    if (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value, 'utf8') > 128 * 1024) {
      throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_TEXT_FIELD_INVALID:' + column);
    }
    if (definition.json.has(column)) {
      let parsed;
      try { parsed = JSON.parse(value); } catch {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_JSON_FIELD_INVALID:' + column);
      }
      if (column === 'cwes_json' && !Array.isArray(parsed)) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_CWES_INVALID');
      }
      if (column !== 'cwes_json' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_JSON_OBJECT_INVALID:' + column);
      }
    }
  }
  if (!/^[0-9a-f]{64}$/.test(row.provenance_sha256)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_PROVENANCE_INVALID');
  }
  if (!['fresh', 'stale', 'unknown'].includes(row.freshness_state)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_FRESHNESS_INVALID');
  }
}

function splitRows(rows) {
  const chunks = [];
  let current = [];
  for (const row of rows) {
    const candidate = [...current, row];
    try {
      validatePublicBatch(candidate, { maxRows: MAX_ROWS_PER_SQL_FILE });
      current = candidate;
    } catch (error) {
      const code = errorCode(error);
      if (
        current.length === 0 ||
        (code !== 'PUBLIC_DATA_BATCH_ROW_LIMIT_EXCEEDED' && code !== 'PUBLIC_DATA_BATCH_BYTE_LIMIT_EXCEEDED')
      ) {
        throw error;
      }
      chunks.push(current);
      current = [row];
      validatePublicBatch(current, { maxRows: MAX_ROWS_PER_SQL_FILE });
    }
  }
  if (current.length) chunks.push(current);
  return chunks;
}

function sqlLiteral(value) {
  if (value === null) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_NUMBER_NOT_FINITE');
    return String(value);
  }
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_VALUE_INVALID');
  }
  return "'" + value.replace(/'/g, "''") + "'";
}

export function validatePreviewMigrationConfig(config) {
  if (
    !config ||
    typeof config !== 'object' ||
    config.name !== 'foresight-paths-preview-migrations' ||
    !Array.isArray(config.d1_databases) ||
    config.d1_databases.length !== 2
  ) {
    throw new Error('PUBLIC_DATA_PREVIEW_CONFIG_INVALID');
  }
  const byBinding = new Map(config.d1_databases.map(database => [database?.binding, database]));
  const publicDb = byBinding.get(PREVIEW_PUBLIC_DB.binding);
  const privateDb = byBinding.get(PREVIEW_PRIVATE_DB.binding);
  if (
    !publicDb ||
    publicDb.database_name !== PREVIEW_PUBLIC_DB.name ||
    publicDb.database_id !== PREVIEW_PUBLIC_DB.id ||
    publicDb.migrations_dir !== 'd1/public-cache-migrations' ||
    !privateDb ||
    privateDb.database_name !== PREVIEW_PRIVATE_DB.name ||
    privateDb.database_id !== PREVIEW_PRIVATE_DB.id ||
    privateDb.migrations_dir !== 'd1/migrations'
  ) {
    throw new Error('PUBLIC_DATA_PREVIEW_DATABASE_ID_MISMATCH');
  }
  const serialized = JSON.stringify(config);
  if (
    serialized.includes('a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900') ||
    serialized.includes('78fb7912-0803-4cba-b562-79fb48ba75a2')
  ) {
    throw new Error('PUBLIC_DATA_PRODUCTION_DATABASE_FORBIDDEN');
  }
  return true;
}

export async function buildPublicDataPreviewImportPlan(snapshot, { nowMs = Date.now() } = {}) {
  const dryRun = await buildPublicDataDryRun(snapshot, { nowMs });
  if (dryRun.privacyKeyScanPassed !== true || dryRun.summary.rejectedRows !== 0) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_DRY_RUN_NOT_CLEAN');
  }
  if (
    dryRun.summary.inputRows > MAX_PREVIEW_IMPORT_ROWS ||
    dryRun.summary.acceptedRows !== dryRun.summary.inputRows
  ) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_ROW_LIMIT_OR_REJECTION');
  }

  const importedAt = new Date(nowMs).toISOString();
  const sourceRows = [];
  const sourceKeyById = new Map();
  const sourceKeys = new Set();
  for (const source of snapshot.source_registry ?? []) {
    const mapped = withImportTimestamp(
      await mapPublicSourceRegistryRow(source, { nowMs }),
      importedAt,
    );
    if (sourceKeys.has(mapped.source_key) || sourceKeyById.has(mapped.source_id)) {
      throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_DUPLICATE_SOURCE');
    }
    sourceRows.push(mapped);
    sourceKeyById.set(mapped.source_id, mapped.source_key);
    sourceKeys.add(mapped.source_key);
  }

  const newsRows = [];
  for (const row of snapshot.news_items ?? []) {
    const sourceKey = sourceKeyById.get(String(row?.source_id ?? ''));
    if (!sourceKey) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SOURCE_REFERENCE_MISSING');
    newsRows.push(withImportTimestamp(await mapPublicNewsItem(row, sourceKey, { nowMs }), importedAt));
  }

  const hazardRows = [];
  for (const row of snapshot.hazard_events ?? []) {
    const sourceKey = sourceKeyById.get(String(row?.source_id ?? ''));
    if (!sourceKey) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SOURCE_REFERENCE_MISSING');
    hazardRows.push(withImportTimestamp(await mapPublicHazardEvent(row, sourceKey, { nowMs }), importedAt));
  }

  const kevRows = [];
  for (const row of snapshot.cisa_kev_items ?? []) {
    const byId = sourceKeyById.get(String(row?.source_id ?? ''));
    const byKey = typeof row?.source_key === 'string' && sourceKeys.has(row.source_key)
      ? row.source_key
      : null;
    const sourceKey = byId ?? byKey ?? (sourceKeys.has('cisa-kev') ? 'cisa-kev' : null);
    if (!sourceKey) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SOURCE_REFERENCE_MISSING');
    kevRows.push(withImportTimestamp(await mapPublicCisaKevItem(row, sourceKey, { nowMs }), importedAt));
  }

  const rowsByDataset = {
    source_registry: sourceRows,
    news_items: newsRows,
    hazard_events: hazardRows,
    cisa_kev_items: kevRows,
  };
  for (const dataset of DATASET_ORDER) {
    const rows = rowsByDataset[dataset];
    if (rows.length !== dryRun.datasets[dataset].acceptedRows) {
      throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_DRY_RUN_COUNT_MISMATCH:' + dataset);
    }
    for (const row of rows) {
      assertMappedRow(dataset, row);
      // D1 enforces a 100,000-byte maximum for each SQL statement.
      // Reject oversized rows during planning, before the first remote write.
      buildUpsertSql(dataset, row);
    }
    validatePublicBatch(rows.length <= 100 ? rows : rows.slice(0, 100));
  }

  const datasets = {};
  for (const dataset of DATASET_ORDER) {
    const rows = rowsByDataset[dataset];
    const chunks = splitRows(rows);
    datasets[dataset] = {
      rows,
      chunks,
      rowCount: rows.length,
      batchCount: chunks.length,
      sourceSnapshotSha256: hashRows(rows),
      freshness: rows.reduce((counts, row) => {
        counts[row.freshness_state] += 1;
        return counts;
      }, { fresh: 0, stale: 0, unknown: 0 }),
    };
  }

  return {
    mode: 'preview_only_idempotent_import',
    writesPerformed: false,
    privacyKeyScanPassed: true,
    totalRows: DATASET_ORDER.reduce((sum, name) => sum + datasets[name].rowCount, 0),
    datasets,
  };
}

export function buildUpsertSql(dataset, row) {
  const definition = DATASET_DEFINITIONS[dataset];
  if (!definition) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_DATASET_FORBIDDEN');
  assertMappedRow(dataset, row);
  const columns = definition.columns;
  const values = columns.map(column => sqlLiteral(row[column])).join(', ');
  const target = definition.conflict.join(', ');
  const updateColumns = columns.filter(column => !definition.conflict.includes(column));
  const updates = updateColumns.map(column => column + ' = excluded.' + column).join(', ');
  const sql = 'INSERT INTO ' + definition.table +
    ' (' + columns.join(', ') + ') VALUES (' + values + ')' +
    ' ON CONFLICT (' + target + ') DO UPDATE SET ' + updates + ';';
  if (Buffer.byteLength(sql, 'utf8') > MAX_PREVIEW_SQL_STATEMENT_BYTES) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_STATEMENT_TOO_LARGE');
  }
  return sql;
}

export function buildImportRunStartSql({ runId, dataset, sourceSnapshotSha256, requestedRows, startedAt }) {
  if (!DATASET_DEFINITIONS[dataset] || !/^[a-z0-9_:-]{1,120}$/.test(runId)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_RUN_ID_INVALID');
  }
  if (!/^[0-9a-f]{64}$/.test(sourceSnapshotSha256)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_RUN_HASH_INVALID');
  }
  if (!Number.isInteger(requestedRows) || requestedRows < 0 || requestedRows > MAX_PREVIEW_IMPORT_ROWS) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_RUN_COUNT_INVALID');
  }
  return [
    'INSERT INTO public_data_import_runs ' +
      '(run_id, dataset_key, source_snapshot_sha256, requested_rows, written_rows, skipped_rows, status, error_code, started_at, completed_at) VALUES (' +
      [runId, dataset, sourceSnapshotSha256, requestedRows, 0, 0, 'started', null, startedAt, null]
        .map(sqlLiteral).join(', ') +
      ') ON CONFLICT (run_id) DO UPDATE SET ' +
      'dataset_key = excluded.dataset_key, source_snapshot_sha256 = excluded.source_snapshot_sha256, ' +
      'requested_rows = excluded.requested_rows, written_rows = 0, skipped_rows = 0, ' +
      "status = 'started', error_code = NULL, started_at = excluded.started_at, completed_at = NULL;",
  ].join('\n');
}

export function buildImportRunProgressSql({ runId, writtenRows, completed, completedAt }) {
  if (!/^[a-z0-9_:-]{1,120}$/.test(runId)) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_RUN_ID_INVALID');
  }
  if (!Number.isInteger(writtenRows) || writtenRows < 0 || writtenRows > MAX_PREVIEW_IMPORT_ROWS) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_RUN_COUNT_INVALID');
  }
  return 'UPDATE public_data_import_runs SET written_rows = ' + writtenRows +
    ", skipped_rows = 0, status = '" + (completed ? 'completed' : 'partial') +
    "', error_code = NULL, completed_at = " + sqlLiteral(completed ? completedAt : null) +
    ' WHERE run_id = ' + sqlLiteral(runId) + ';';
}

export function buildImportSqlFile({ dataset, rows, runId, writtenRows, completed, completedAt }) {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS_PER_SQL_FILE) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_STATEMENT_LIMIT');
  }
  const statements = rows.map(row => buildUpsertSql(dataset, row));
  statements.push(buildImportRunProgressSql({ runId, writtenRows, completed, completedAt }));
  const sql = statements.join('\n') + '\n';
  const byteCount = Buffer.byteLength(sql, 'utf8');
  if (byteCount > MAX_PREVIEW_SQL_FILE_BYTES) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_FILE_TOO_LARGE');
  }
  return { sql, statementCount: statements.length, byteCount };
}

export function getPreviewImportDatasets() {
  return [...DATASET_ORDER];
}
