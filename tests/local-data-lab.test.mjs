import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LOCAL_DATA_FILE_BYTES,
  MAX_LOCAL_DATA_PREVIEW_ROWS,
  MAX_LOCAL_DATA_ROWS,
  buildLocalDataSelectSql,
  findPrivateLocalDataColumns,
  getLocalDataFormat,
  localDataPreviewColumns,
  normalizeLocalDataColumnName,
  validateLocalDataFile,
} from '../lib/local-data-lab.mjs';

test('accepts only CSV, JSON and Parquet local files', () => {
  assert.equal(getLocalDataFormat('PUBLIC.CSV'), 'csv');
  assert.equal(getLocalDataFormat('feed.json'), 'json');
  assert.equal(getLocalDataFormat('archive.parquet'), 'parquet');
  assert.equal(getLocalDataFormat('archive.xlsx'), null);
  assert.equal(getLocalDataFormat('no-extension'), null);
});

test('enforces an explicit local file size budget', () => {
  assert.deepEqual(validateLocalDataFile({ name: 'events.csv', size: 8 }), {
    ok: true, format: 'csv', size: 8,
  });
  assert.equal(validateLocalDataFile({ name: 'events.csv', size: 0 }).code, 'empty_file');
  assert.equal(validateLocalDataFile({ name: 'events.csv', size: MAX_LOCAL_DATA_FILE_BYTES + 1 }).code, 'file_too_large');
  assert.equal(validateLocalDataFile({ name: 'events.csv', size: -1 }).code, 'invalid_size');
  assert.equal(validateLocalDataFile({ name: 'events.xlsx', size: 10 }).code, 'unsupported_format');
  assert.equal(MAX_LOCAL_DATA_ROWS, 500_000);
  assert.equal(MAX_LOCAL_DATA_PREVIEW_ROWS, 50);
});

test('normalizes public column headers without losing their meaning', () => {
  assert.equal(normalizeLocalDataColumnName('publishedAtUtc'), 'publishedatutc');
  assert.equal(normalizeLocalDataColumnName('source_name'), 'sourcename');
});

test('rejects identity, wallet, payment, secret and contact columns', () => {
  assert.deepEqual(
    findPrivateLocalDataColumns([
      'pioneer_uid', 'walletAddress', 'payment_intent_id', 'email_address',
      'api_key', 'sessionToken', 'phoneNumber', 'incident_title',
    ]),
    ['pioneer_uid', 'walletAddress', 'payment_intent_id', 'email_address', 'api_key', 'sessionToken', 'phoneNumber'],
  );
});

test('allows ordinary public event and source columns', () => {
  assert.deepEqual(findPrivateLocalDataColumns([
    'event_id', 'published_at', 'source', 'magnitude', 'latitude', 'longitude', 'category',
  ]), []);
});

test('builds read-only SQL only for the three allowlisted formats', () => {
  assert.match(buildLocalDataSelectSql('csv'), /^SELECT \* FROM read_csv_auto\('foresight_local_data\.csv'/);
  assert.match(buildLocalDataSelectSql('json'), /read_json_auto\('foresight_local_data\.json'\)/);
  assert.match(buildLocalDataSelectSql('parquet'), /read_parquet\('foresight_local_data\.parquet'\)/);
  assert.throws(() => buildLocalDataSelectSql('csv; DROP TABLE local_data'), TypeError);
});

test('caps the number of columns shown in the browser preview', () => {
  assert.deepEqual(localDataPreviewColumns(['a', 'b', 'c'], 2), ['a', 'b']);
  assert.equal(localDataPreviewColumns(Array.from({ length: 25 }, (_, i) => String(i))).length, 12);
});
