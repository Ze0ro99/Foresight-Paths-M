import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(new URL('../d1/public-cache-migrations/0001_public_content.sql', import.meta.url), 'utf8');
const mainWorker = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const backupWorker = JSON.parse(readFileSync(new URL('../wrangler.mainnet-backup.jsonc', import.meta.url), 'utf8'));
const previewConfig = JSON.parse(readFileSync(new URL('../wrangler.public-cache-preview.jsonc', import.meta.url), 'utf8'));
const previewMigrations = JSON.parse(readFileSync(new URL('../wrangler.preview-migrations.jsonc', import.meta.url), 'utf8'));

test('public cache creates only public content and import-manifest tables', () => {
  for (const table of ['public_source_registry', 'public_news_items', 'public_hazard_events', 'public_cisa_kev_items', 'public_data_import_runs']) {
    assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + table));
  }
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS (?:pi_|user_|agent_|wallet|payment|entitlement|financial)/i);
  assert.doesNotMatch(migration, /\b(?:DROP TABLE|TRUNCATE|DELETE FROM)\b/i);
});

test('public cache preserves full Dev provenance and source-specific fields', () => {
  const requiredColumns = [
    'source_id','source_key','display_name','source_type','endpoint_host','attribution_url','coverage_note','last_checked_at','last_success_at','last_error_at','last_error_code','metadata_json',
    'canonical_url','source_domain','language_code','source_country','published_at','observed_at','fetched_at','content_hash','evidence_class',
    'hazard_type','description','severity_label','magnitude','latitude','longitude','location_label','occurred_at','source_url','status','properties_json',
    'forensic_triage','cwes_json','catalog_version','catalog_date_released','provenance_sha256','freshness_state','imported_at'
  ];
  for (const column of requiredColumns) assert.ok(migration.includes(column), 'missing public source field ' + column);
});

test('Primary and backup Workers use a dedicated public D1 database, not the private payment DB', () => {
  const mainId = 'a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900';
  const backupId = '21f95b0e-4895-482f-9977-1fb51e20ace5';
  const publicId = '78fb7912-0803-4cba-b562-79fb48ba75a2';
  const previewId = '9a3d97e9-91ef-44f5-b0ac-17104f184727';
  for (const [worker, expectedPrivateId] of [[mainWorker, mainId], [backupWorker, backupId]]) {
    const main = worker.d1_databases.find(x => x.binding === 'DB');
    const pub = worker.d1_databases.find(x => x.binding === 'PUBLIC_DB');
    assert.equal(main.database_id, expectedPrivateId);
    assert.equal(pub.database_name, 'foresight-mainnet-public-cache');
    assert.equal(pub.database_id, publicId);
    assert.equal(pub.preview_database_id, previewId);
    assert.equal(pub.migrations_dir, 'd1/public-cache-migrations');
    assert.notEqual(pub.database_id, main.database_id);
  }
  assert.equal(previewConfig.d1_databases[0].database_id, previewId);
  assert.equal(previewConfig.d1_databases[0].binding, 'PUBLIC_DB');
  assert.equal(previewConfig.d1_databases[0].migrations_dir, 'd1/public-cache-migrations');
  assert.equal(mainWorker.previews.d1_databases.find(x => x.binding === 'PUBLIC_DB').database_id, previewId);
  assert.equal(mainWorker.previews.d1_databases.find(x => x.binding === 'PUBLIC_DB').database_name, 'foresight-public-cache-preview');
  assert.equal(previewMigrations.d1_databases.find(x => x.binding === 'PUBLIC_DB_PREVIEW').database_id, previewId);
  assert.equal(previewMigrations.d1_databases.find(x => x.binding === 'PUBLIC_DB_PREVIEW').database_name, 'foresight-public-cache-preview');
  assert.equal(previewMigrations.d1_databases.some(x => x.database_id === publicId), false, 'migration config must not point at public production D1');
});
