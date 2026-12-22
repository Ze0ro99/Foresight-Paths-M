import { createHash } from 'node:crypto';
import {
  MAX_PUBLIC_BATCH_BYTES,
  MAX_PUBLIC_BATCH_ROWS,
  mapPublicCisaKevItem,
  mapPublicHazardEvent,
  mapPublicNewsItem,
  mapPublicSourceRegistryRow,
  validatePublicBatch,
} from './public-data-contract.mjs';

const DATASET_NAMES = ['source_registry', 'news_items', 'hazard_events', 'cisa_kev_items'];
const MAX_DRY_RUN_ROWS = 25_000;

function errorCode(error) {
  const message = error instanceof Error ? error.message : '';
  const prefix = message.split(':', 1)[0];
  return /^[A-Z0-9_]{3,80}$/.test(prefix) ? prefix : 'PUBLIC_DATA_ROW_REJECTED';
}

function snapshotHash(rows) {
  const hashes = rows.map(row => row.provenance_sha256).sort();
  return createHash('sha256').update(hashes.join('\n')).digest('hex');
}

function freshnessCounts(rows) {
  return rows.reduce((counts, row) => {
    const state = row.freshness_state;
    counts[state] = (counts[state] ?? 0) + 1;
    return counts;
  }, { fresh: 0, stale: 0, unknown: 0 });
}

function appendBatch(batches, row) {
  const previous = batches.at(-1);
  const candidate = previous ? [...previous.rows, row] : [row];
  try {
    const size = validatePublicBatch(candidate);
    if (previous) {
      previous.rows.push(row);
      previous.byteCount = size.byteCount;
    } else {
      batches.push({ rows: [row], byteCount: size.byteCount });
    }
    return;
  } catch (error) {
    const code = errorCode(error);
    if (!previous || (code !== 'PUBLIC_DATA_BATCH_ROW_LIMIT_EXCEEDED' && code !== 'PUBLIC_DATA_BATCH_BYTE_LIMIT_EXCEEDED')) {
      throw error;
    }
  }
  const size = validatePublicBatch([row]);
  batches.push({ rows: [row], byteCount: size.byteCount });
}

function summarizeDataset(inputRows, mappedRows, rejectedByCode, batches) {
  const rejectedRows = Object.values(rejectedByCode).reduce((sum, count) => sum + count, 0);
  return {
    inputRows,
    acceptedRows: mappedRows.length,
    rejectedRows,
    rejectedByCode,
    batchCount: batches.length,
    batches: batches.map((batch, index) => ({
      number: index + 1,
      rowCount: batch.rows.length,
      byteCount: batch.byteCount,
      sha256: createHash('sha256')
        .update(batch.rows.map(row => row.provenance_sha256).join('\n'))
        .digest('hex'),
    })),
    encodedBytes: batches.reduce((sum, batch) => sum + batch.byteCount, 0),
    freshness: freshnessCounts(mappedRows),
    provenanceSha256: snapshotHash(mappedRows),
  };
}

/**
 * Reconcile an exported public-data snapshot without writing to D1 or Supabase.
 * Only source-registry, news, hazards and CISA KEV are accepted.
 */
export async function buildPublicDataDryRun(snapshot, { nowMs = Date.now() } = {}) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('PUBLIC_DATA_SNAPSHOT_INVALID');
  }
  for (const key of Object.keys(snapshot)) {
    if (!DATASET_NAMES.includes(key)) throw new Error('PUBLIC_DATA_SNAPSHOT_UNKNOWN_DATASET');
  }
  for (const name of DATASET_NAMES) {
    if (snapshot[name] !== undefined && !Array.isArray(snapshot[name])) {
      throw new Error('PUBLIC_DATA_SNAPSHOT_DATASET_INVALID:' + name);
    }
  }
  const totalRows = DATASET_NAMES.reduce((sum, name) => sum + (snapshot[name]?.length ?? 0), 0);
  if (totalRows > MAX_DRY_RUN_ROWS) throw new Error('PUBLIC_DATA_SNAPSHOT_ROW_LIMIT_EXCEEDED');

  const output = {};
  const sourceRows = [];
  const sourceRejected = {};
  const sourceBatches = [];
  const sourceKeys = new Set();
  const sourceIds = new Map();

  for (const row of snapshot.source_registry ?? []) {
    try {
      const mapped = await mapPublicSourceRegistryRow(row, { nowMs });
      if (sourceKeys.has(mapped.source_key) || sourceIds.has(mapped.source_id)) {
        sourceRejected.PUBLIC_DATA_DUPLICATE_SOURCE = (sourceRejected.PUBLIC_DATA_DUPLICATE_SOURCE ?? 0) + 1;
        continue;
      }
      sourceKeys.add(mapped.source_key);
      sourceIds.set(mapped.source_id, mapped.source_key);
      sourceRows.push(mapped);
      appendBatch(sourceBatches, mapped);
    } catch (error) {
      const code = errorCode(error);
      sourceRejected[code] = (sourceRejected[code] ?? 0) + 1;
    }
  }
  output.source_registry = summarizeDataset(
    (snapshot.source_registry ?? []).length,
    sourceRows,
    sourceRejected,
    sourceBatches,
  );

  const definitions = [
    {
      name: 'news_items',
      rows: snapshot.news_items ?? [],
      mapper: mapPublicNewsItem,
      sourceKey(row) {
        return sourceIds.get(String(row?.source_id ?? '')) ?? null;
      },
      uniqueKey(row) {
        return String(row.source_id) + ':' + String(row.external_id);
      },
      primaryKey(row) {
        return String(row.id ?? '');
      },
    },
    {
      name: 'hazard_events',
      rows: snapshot.hazard_events ?? [],
      mapper: mapPublicHazardEvent,
      sourceKey(row) {
        return sourceIds.get(String(row?.source_id ?? '')) ?? null;
      },
      uniqueKey(row) {
        return String(row.source_id) + ':' + String(row.external_id);
      },
      primaryKey(row) {
        return String(row.id ?? '');
      },
    },
    {
      name: 'cisa_kev_items',
      rows: snapshot.cisa_kev_items ?? [],
      mapper: mapPublicCisaKevItem,
      sourceKey(row) {
        const byId = sourceIds.get(String(row?.source_id ?? ''));
        const byKey = typeof row?.source_key === 'string' && sourceKeys.has(row.source_key)
          ? row.source_key
          : null;
        return byId ?? byKey ?? (sourceKeys.has('cisa-kev') ? 'cisa-kev' : null);
      },
      uniqueKey(row) {
        return String(row.cve_id);
      },
      primaryKey(row) {
        return String(row.cve_id);
      },
    },
  ];

  for (const definition of definitions) {
    const mappedRows = [];
    const rejectedByCode = {};
    const batches = [];
    const unique = new Set();

    for (const row of definition.rows) {
      try {
        const sourceKey = definition.sourceKey(row);
        if (!sourceKey) throw new Error('PUBLIC_DATA_SOURCE_REFERENCE_MISSING');
        const mapped = await definition.mapper(row, sourceKey, { nowMs });
        const uniqueKey = definition.uniqueKey(row);
        const primaryKey = definition.primaryKey(row);
        if (!primaryKey) throw new Error('PUBLIC_DATA_PRIMARY_KEY_MISSING');
        if (unique.has('external:' + uniqueKey) || unique.has('primary:' + primaryKey)) {
          throw new Error('PUBLIC_DATA_DUPLICATE_EXTERNAL_ID');
        }
        unique.add('external:' + uniqueKey);
        unique.add('primary:' + primaryKey);
        appendBatch(batches, mapped);
        mappedRows.push(mapped);
      } catch (error) {
        const code = errorCode(error);
        rejectedByCode[code] = (rejectedByCode[code] ?? 0) + 1;
      }
    }

    output[definition.name] = summarizeDataset(
      definition.rows.length,
      mappedRows,
      rejectedByCode,
      batches,
    );
  }

  const summary = DATASET_NAMES.reduce((acc, name) => {
    const dataset = output[name];
    acc.inputRows += dataset.inputRows;
    acc.acceptedRows += dataset.acceptedRows;
    acc.rejectedRows += dataset.rejectedRows;
    acc.batchCount += dataset.batchCount;
    acc.encodedBytes += dataset.encodedBytes;
    return acc;
  }, { inputRows: 0, acceptedRows: 0, rejectedRows: 0, batchCount: 0, encodedBytes: 0 });

  return {
    mode: 'dry_run_only',
    writesPerformed: false,
    privacyKeyScanPassed: true,
    batchLimits: {
      maxRows: MAX_PUBLIC_BATCH_ROWS,
      maxBytes: MAX_PUBLIC_BATCH_BYTES,
    },
    summary,
    datasets: output,
  };
}
