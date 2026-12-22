import assert from 'node:assert/strict';
import test from 'node:test';
import { handlePublicDataRequest } from '../lib/public-data-http.mjs';

function database(rows = []) {
  let query = null;
  return {
    get query() { return query; },
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              query = { sql, values };
              return { results: rows };
            },
          };
        },
      };
    },
  };
}

test('public HTTP handler serves a bounded read from the D1 binding', async () => {
  const db = database([{ id: 'n1', title: 'Public headline' }]);
  const response = await handlePublicDataRequest(
    new Request('https://worker.example/api/public-data?dataset=news&limit=3'),
    db,
  );
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.status, 'ok');
  assert.equal(payload.dataset, 'news');
  assert.equal(payload.count, 1);
  assert.equal(payload.data[0].id, 'n1');
  assert.match(db.query.sql, /FROM public_news_items/);
  assert.deepEqual(db.query.values, [3]);
  assert.match(response.headers.get('cache-control'), /s-maxage=30/);
});

test('public HTTP handler reports empty cache without confusing it with unavailable', async () => {
  const response = await handlePublicDataRequest(
    new Request('https://worker.example/api/public-data?dataset=hazards&limit=2'),
    database([]),
  );
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.status, 'empty');
  assert.equal(payload.count, 0);
  assert.deepEqual(payload.data, []);
});

test('public HTTP handler does not accept writes or unknown/private datasets', async () => {
  const db = database([]);
  const method = await handlePublicDataRequest(
    new Request('https://worker.example/api/public-data', { method: 'POST' }),
    db,
  );
  assert.equal(method.status, 405);
  const privateData = await handlePublicDataRequest(
    new Request('https://worker.example/api/public-data?dataset=payments'),
    db,
  );
  assert.equal(privateData.status, 400);
  const payload = await privateData.json();
  assert.equal(payload.code, 'PUBLIC_READ_UNKNOWN_DATASET');
  assert.equal(db.query, null);
});

test('public HTTP handler returns a safe unavailable response when D1 is absent', async () => {
  const response = await handlePublicDataRequest(
    new Request('https://worker.example/api/public-data'),
    undefined,
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: 'unavailable',
    code: 'PUBLIC_READ_BINDING_UNAVAILABLE',
  });
});
