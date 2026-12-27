import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isPublicCacheSchemaReady,
  REQUIRED_PUBLIC_CACHE_TABLES,
  REQUIRED_PUBLIC_CACHE_INDEXES,
} from '../lib/public-cache-schema-readiness.mjs';

function mockDatabase(names, { fail = false } = {}) {
  const seen = { sql: null, bindings: null };
  return {
    seen,
    prepare(sql) {
      seen.sql = sql;
      return {
        bind(...values) {
          seen.bindings = values;
          return {
            async all() {
              if (fail) throw new Error('D1 unavailable');
              return { results: names.map(name => ({
                type: REQUIRED_PUBLIC_CACHE_TABLES.includes(name) ? 'table' : 'index',
                name,
              })) };
            },
          };
        },
      };
    },
  };
}

test('public cache schema readiness requires every public-only application table', async () => {
  const database = mockDatabase([
    ...REQUIRED_PUBLIC_CACHE_TABLES,
    ...REQUIRED_PUBLIC_CACHE_INDEXES,
  ]);
  assert.equal(await isPublicCacheSchemaReady(database), true);
  assert.match(database.seen.sql, /sqlite_master/);
  assert.deepEqual(database.seen.bindings, [
    ...REQUIRED_PUBLIC_CACHE_TABLES,
    ...REQUIRED_PUBLIC_CACHE_INDEXES,
  ]);
});

test('public cache schema readiness fails closed for an uninitialized or partial schema', async () => {
  assert.equal(await isPublicCacheSchemaReady(undefined), false);
  assert.equal(await isPublicCacheSchemaReady({}), false);

  const partialTables = mockDatabase([
    ...REQUIRED_PUBLIC_CACHE_TABLES.slice(0, -1),
    ...REQUIRED_PUBLIC_CACHE_INDEXES,
  ]);
  assert.equal(await isPublicCacheSchemaReady(partialTables), false);

  const partialIndexes = mockDatabase([
    ...REQUIRED_PUBLIC_CACHE_TABLES,
    ...REQUIRED_PUBLIC_CACHE_INDEXES.slice(0, -1),
  ]);
  assert.equal(await isPublicCacheSchemaReady(partialIndexes), false);
});

test('public cache schema readiness fails closed on D1 query errors and malformed results', async () => {
  assert.equal(
    await isPublicCacheSchemaReady(mockDatabase(REQUIRED_PUBLIC_CACHE_TABLES, { fail: true })),
    false,
  );
  const malformed = {
    prepare() {
      return { bind() { return { async all() { return { results: null }; } }; } };
    },
  };
  assert.equal(await isPublicCacheSchemaReady(malformed), false);
});

test('public cache schema check is limited to public content tables, never identity or finance', () => {
  const forbidden = /payment|wallet|entitlement|identity|subscription|ledger/i;
  assert.equal(REQUIRED_PUBLIC_CACHE_TABLES.some(name => forbidden.test(name)), false);
});
