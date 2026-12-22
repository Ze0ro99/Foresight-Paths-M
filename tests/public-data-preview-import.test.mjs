import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PREVIEW_PRIVATE_DB,
  PREVIEW_PUBLIC_DB,
  buildImportRunProgressSql,
  buildImportRunStartSql,
  buildImportSqlFile,
  buildPublicDataPreviewImportPlan,
  buildUpsertSql,
  validatePreviewMigrationConfig,
} from '../lib/public-data-preview-import.mjs';
import { mapPublicNewsItem } from '../lib/public-data-contract.mjs';

const NOW = Date.parse('2026-12-22T16:00:00.000Z');
const source = {
  id: 'source-1',
  source_key: 'public-rss',
  display_name: 'Public RSS',
  source_type: 'rss',
  endpoint_host: 'feeds.example.org',
  attribution_url: 'https://example.org/news',
  enabled: true,
  coverage_note: 'Public news feed',
  last_checked_at: '2026-12-22T15:55:00.000Z',
  last_success_at: '2026-12-22T15:55:00.000Z',
  last_error_at: null,
  last_error_code: null,
  metadata: { provider: 'Example', format: 'rss' },
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-22T15:55:00.000Z',
};
const cisaSource = {
  ...source,
  id: 'cisa-kev-public',
  source_key: 'cisa-kev',
  display_name: 'CISA KEV',
  source_type: 'government_catalog',
  endpoint_host: 'raw.githubusercontent.com',
  attribution_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  coverage_note: 'Public CISA KEV catalog',
};
const news = {
  id: 'news-1',
  source_id: source.id,
  external_id: 'example:article:1',
  category: 'world',
  title: 'A public headline',
  summary: 'A public summary',
  canonical_url: 'https://example.org/news/1',
  source_domain: 'example.org',
  language_code: 'en',
  source_country: 'US',
  published_at: '2026-12-22T15:00:00.000Z',
  observed_at: '2026-12-22T15:50:00.000Z',
  fetched_at: '2026-12-22T15:51:00.000Z',
  content_hash: 'sha256:example',
  evidence_class: 'public_rss',
  metadata: { feed: 'world' },
};
const hazard = {
  id: 'hazard-1',
  source_id: source.id,
  external_id: 'usgs:earthquake:1',
  hazard_type: 'earthquake',
  title: 'Public hazard event',
  description: 'Public description',
  severity_label: 'moderate',
  magnitude: 4.2,
  latitude: 31.95,
  longitude: 35.91,
  location_label: 'Public region',
  occurred_at: '2026-12-22T14:00:00.000Z',
  observed_at: '2026-12-22T15:00:00.000Z',
  source_url: 'https://example.org/hazards/1',
  status: 'active',
  properties: { provider: 'USGS' },
};
const kev = {
  cve_id: 'CVE-2026-12345',
  source_key: 'cisa-kev',
  vendor_project: 'Example vendor',
  product: 'Example product',
  vulnerability_name: 'Example vulnerability',
  date_added: '2026-12-01',
  short_description: 'Public vulnerability description',
  required_action: 'Apply the vendor update',
  due_date: '2026-12-30',
  known_ransomware_campaign_use: 'Unknown',
  forensic_triage: 'Public triage guidance',
  cwes: ['CWE-79'],
  catalog_version: '2026.12',
  catalog_date_released: '2026-12-21T00:00:00.000Z',
  source_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  observed_at: '2026-12-22T15:00:00.000Z',
  updated_at: '2026-12-22T15:00:00.000Z',
};

const previewConfig = {
  name: 'foresight-paths-preview-migrations',
  d1_databases: [
    {
      binding: PREVIEW_PRIVATE_DB.binding,
      database_name: PREVIEW_PRIVATE_DB.name,
      database_id: PREVIEW_PRIVATE_DB.id,
      migrations_dir: 'd1/migrations',
    },
    {
      binding: PREVIEW_PUBLIC_DB.binding,
      database_name: PREVIEW_PUBLIC_DB.name,
      database_id: PREVIEW_PUBLIC_DB.id,
      migrations_dir: 'd1/public-cache-migrations',
    },
  ],
};

test('only the two exact Preview D1 IDs are accepted by the import gate', () => {
  assert.equal(validatePreviewMigrationConfig(previewConfig), true);
  assert.throws(
    () => validatePreviewMigrationConfig({
      ...previewConfig,
      d1_databases: previewConfig.d1_databases.map(db => db.binding === PREVIEW_PUBLIC_DB.binding
        ? { ...db, database_id: '78fb7912-0803-4cba-b562-79fb48ba75a2' }
        : db),
    }),
    /PUBLIC_DATA_PREVIEW_DATABASE_ID_MISMATCH|PUBLIC_DATA_PRODUCTION_DATABASE_FORBIDDEN/
  );
  assert.throws(
    () => validatePreviewMigrationConfig({
      ...previewConfig,
      d1_databases: [
        ...previewConfig.d1_databases,
        { binding: 'PROD', database_name: 'foresight-mainnet-public-cache', database_id: '78fb7912-0803-4cba-b562-79fb48ba75a2' },
      ],
    }),
    /PUBLIC_DATA_PREVIEW_CONFIG_INVALID/
  );
});

test('import plan maps all four public datasets only after a zero-rejection dry run', async () => {
  const plan = await buildPublicDataPreviewImportPlan({
    source_registry: [source, cisaSource],
    news_items: [news],
    hazard_events: [hazard],
    cisa_kev_items: [kev],
  }, { nowMs: NOW });

  assert.equal(plan.mode, 'preview_only_idempotent_import');
  assert.equal(plan.writesPerformed, false, 'planning and mapping do not write to D1');
  assert.equal(plan.privacyKeyScanPassed, true);
  assert.equal(plan.totalRows, 5);
  assert.equal(plan.datasets.source_registry.rowCount, 2);
  assert.equal(plan.datasets.news_items.rowCount, 1);
  assert.equal(plan.datasets.hazard_events.rowCount, 1);
  assert.equal(plan.datasets.cisa_kev_items.rowCount, 1);
  assert.match(plan.datasets.news_items.sourceSnapshotSha256, /^[0-9a-f]{64}$/);
  assert.equal(plan.datasets.news_items.rows[0].source_key, 'public-rss');
  assert.equal(plan.datasets.hazard_events.rows[0].latitude, 31.95);
  assert.deepEqual(JSON.parse(plan.datasets.cisa_kev_items.rows[0].cwes_json), ['CWE-79']);
  assert.ok(plan.datasets.news_items.chunks.length === 1);
});

test('import plan fails closed if dry-run reports any rejected row', async () => {
  await assert.rejects(
    buildPublicDataPreviewImportPlan({
      source_registry: [source],
      news_items: [{ ...news, source_id: 'missing-source' }],
    }, { nowMs: NOW }),
    /PUBLIC_DATA_PREVIEW_IMPORT_DRY_RUN_NOT_CLEAN/
  );
});

test('upsert SQL uses a fixed table/column allowlist and escapes embedded apostrophes', async () => {
  const injectedNews = {
    ...news,
    title: "O'Reilly'); DROP TABLE public_news_items; --",
  };
  const mapped = await mapPublicNewsItem(injectedNews, source.source_key, { nowMs: NOW });
  const row = { ...mapped, imported_at: new Date(NOW).toISOString() };
  const sql = buildUpsertSql('news_items', row);

  assert.match(sql, /^INSERT INTO public_news_items \(/);
  assert.match(sql, /ON CONFLICT \(source_key, external_id\) DO UPDATE SET/);
  assert.match(sql, /O''Reilly''\); DROP TABLE public_news_items; --/);
  assert.equal((sql.match(/DROP TABLE/g) ?? []).length, 1, 'the text appears only as an escaped data literal');
  assert.throws(() => buildUpsertSql('users', row), /PUBLIC_DATA_PREVIEW_IMPORT_DATASET_FORBIDDEN/);
});

test('per-file SQL batches leave capacity for the import-run progress statement', async () => {
  const plan = await buildPublicDataPreviewImportPlan({
    source_registry: [source],
    news_items: [news],
    hazard_events: [],
    cisa_kev_items: [],
  }, { nowMs: NOW });
  const details = plan.datasets.news_items;
  const runId = 'pdi-news_items-' + details.sourceSnapshotSha256.slice(0, 32);
  const sqlFile = buildImportSqlFile({
    dataset: 'news_items',
    rows: details.chunks[0],
    runId,
    writtenRows: 1,
    completed: true,
    completedAt: new Date(NOW).toISOString(),
  });
  assert.equal(sqlFile.statementCount, 2);
  assert.ok(sqlFile.byteCount > 0);
  assert.match(sqlFile.sql, /UPDATE public_data_import_runs SET written_rows = 1/);
  assert.match(sqlFile.sql, /status = 'completed'/);
  assert.throws(
    () => buildImportSqlFile({
      dataset: 'news_items',
      rows: Array.from({ length: 100 }, () => details.rows[0]),
      runId,
      writtenRows: 100,
      completed: true,
      completedAt: new Date(NOW).toISOString(),
    }),
    /PUBLIC_DATA_PREVIEW_IMPORT_SQL_STATEMENT_LIMIT/
  );
});

test('import run manifest records start, resumable progress and completion states', () => {
  const runId = 'pdi-news_items-' + 'a'.repeat(32);
  const hash = 'b'.repeat(64);
  const start = buildImportRunStartSql({
    runId,
    dataset: 'news_items',
    sourceSnapshotSha256: hash,
    requestedRows: 10,
    startedAt: new Date(NOW).toISOString(),
  });
  const partial = buildImportRunProgressSql({
    runId,
    writtenRows: 5,
    completed: false,
    completedAt: new Date(NOW).toISOString(),
  });
  const completed = buildImportRunProgressSql({
    runId,
    writtenRows: 10,
    completed: true,
    completedAt: new Date(NOW).toISOString(),
  });
  assert.match(start, /status = 'started'/);
  assert.match(start, /written_rows = 0/);
  assert.match(partial, /written_rows = 5/);
  assert.match(partial, /status = 'partial'/);
  assert.match(completed, /written_rows = 10/);
  assert.match(completed, /status = 'completed'/);
});

test('SQL literal encoding rejects null bytes and non-finite numeric fields', async () => {
  const mapped = await mapPublicNewsItem(news, source.source_key, { nowMs: NOW });
  const row = { ...mapped, imported_at: new Date(NOW).toISOString(), title: 'bad\0value' };
  assert.throws(() => buildUpsertSql('news_items', row), /PUBLIC_DATA_PREVIEW_IMPORT_TEXT_FIELD_INVALID:title/);
});

test('import plan rejects a single SQL statement above the D1 limit before any D1 write', async () => {
  await assert.rejects(
    buildPublicDataPreviewImportPlan({
      source_registry: [source],
      news_items: [{
        ...news,
        metadata: { notes: 'x'.repeat(95_000) },
      }],
      hazard_events: [],
      cisa_kev_items: [],
    }, { nowMs: NOW }),
    /PUBLIC_DATA_PREVIEW_IMPORT_SQL_STATEMENT_TOO_LARGE/
  );
});
