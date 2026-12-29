import assert from 'node:assert/strict';
import test from 'node:test';
import { getPublicDatasetNames, readPublicDataset } from '../lib/public-cache-reader.mjs';

function mockDatabase(rows = []) {
  let captured = null;
  return {
    get captured() { return captured; },
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              captured = { sql, values };
              return { results: rows };
            },
          };
        },
      };
    },
  };
}

test('public reader exposes only the four approved public datasets', () => {
  assert.deepEqual(getPublicDatasetNames(), ['news', 'hazards', 'kev', 'sources']);
});

test('news query uses a fixed table/column projection, bound time filter and bounded limit', async () => {
  const database = mockDatabase([{ id: 'n1', title: 'Public headline' }]);
  const result = await readPublicDataset(database, 'news', {
    since: '2026-12-20T00:00:00Z',
    limit: 5,
  });
  assert.equal(result.rowCount, 1);
  assert.equal(result.since, '2026-12-20T00:00:00.000Z');
  assert.match(database.captured.sql, /FROM public_news_items/);
  assert.match(database.captured.sql, /observed_at >= \?/);
  assert.match(database.captured.sql, /LIMIT \?/);
  assert.deepEqual(database.captured.values, ['2026-12-20T00:00:00.000Z', 5]);
  assert.doesNotMatch(database.captured.sql, /metadata_json|payment|wallet|uid/i);
});

test('hazards, KEV and sources route to separate public tables only', async () => {
  for (const [dataset, table] of [
    ['hazards', 'public_hazard_events'],
    ['kev', 'public_cisa_kev_items'],
    ['sources', 'public_source_registry'],
  ]) {
    const database = mockDatabase([]);
    const result = await readPublicDataset(database, dataset, { limit: 2 });
    assert.equal(result.dataset, dataset);
    assert.equal(result.rowCount, 0);
    assert.match(database.captured.sql, new RegExp('FROM ' + table));
    assert.match(database.captured.sql, /LIMIT \?/);
  }
});

test('source registry exposes bounded last-error diagnostics but not internal metadata', async () => {
  const row = {
    source_key: 'nasa-eonet',
    last_success_at: '2026-12-29T12:00:00.000Z',
    last_error_at: '2026-12-29T11:30:00.000Z',
    last_error_code: 'PUBLIC_REFRESH_HTTP_429',
    freshness_state: 'fresh',
  };
  const database = mockDatabase([row]);
  const result = await readPublicDataset(database, 'sources', { limit: 4 });

  assert.deepEqual(result.rows, [row]);
  assert.match(database.captured.sql, /last_success_at, last_error_at, last_error_code/);
  assert.match(database.captured.sql, /freshness_state, provenance_sha256/);
  assert.doesNotMatch(database.captured.sql, /metadata_json|payment|wallet|uid|secret|token/i);
});

test('sources ignore time filters because source freshness has its own timestamp semantics', async () => {
  const database = mockDatabase([]);
  await readPublicDataset(database, 'sources', {
    since: '2026-12-20T00:00:00Z',
    limit: 3,
  });
  assert.doesNotMatch(database.captured.sql, /WHERE/);
  assert.deepEqual(database.captured.values, [3]);
});

test('reader rejects unknown datasets, overlarge limits and invalid timestamps before querying', async () => {
  const database = mockDatabase([]);
  await assert.rejects(readPublicDataset(database, 'payments'), /PUBLIC_READ_UNKNOWN_DATASET/);
  await assert.rejects(readPublicDataset(database, 'news', { limit: 9 }), /PUBLIC_READ_INVALID_LIMIT/);
  await assert.rejects(readPublicDataset(database, 'news', { limit: 0 }), /PUBLIC_READ_INVALID_LIMIT/);
  await assert.rejects(readPublicDataset(database, 'news', { since: 'not-a-date' }), /PUBLIC_READ_INVALID_SINCE/);
  assert.equal(database.captured, null);
});

test('reader rejects missing bindings and malformed D1 result envelopes', async () => {
  await assert.rejects(readPublicDataset(null, 'news'), /PUBLIC_READ_BINDING_UNAVAILABLE/);
  const database = {
    prepare() {
      return { bind() { return { async all() { return {}; } }; } };
    },
  };
  await assert.rejects(readPublicDataset(database, 'news'), /PUBLIC_READ_INVALID_D1_RESULT/);
});
