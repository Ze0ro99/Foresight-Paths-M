import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizePublicDataUpstreamClientError } from '../lib/public-data-proxy-errors.mjs';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('public data proxy preserves only allowlisted validation errors as HTTP 400', () => {
  for (const code of [
    'PUBLIC_READ_UNKNOWN_DATASET',
    'PUBLIC_READ_INVALID_LIMIT',
    'PUBLIC_READ_INVALID_SINCE',
  ]) {
    assert.deepEqual(
      normalizePublicDataUpstreamClientError(400, { status: 'unavailable', code }, 'sources'),
      { status: 400, body: { status: 'unavailable', code, dataset: 'sources' } },
    );
  }
});

test('public data proxy rejects non-client, mismatched, or extended upstream error payloads', () => {
  assert.equal(normalizePublicDataUpstreamClientError(503, {
    status: 'unavailable', code: 'PUBLIC_READ_INVALID_LIMIT',
  }, 'sources'), null);
  assert.equal(normalizePublicDataUpstreamClientError(400, {
    status: 'unavailable', code: 'PUBLIC_READ_UPSTREAM_UNAVAILABLE',
  }, 'sources'), null);
  assert.equal(normalizePublicDataUpstreamClientError(400, {
    status: 'unavailable', code: 'PUBLIC_READ_INVALID_LIMIT', dataset: 'news',
  }, 'sources'), null);
  assert.equal(normalizePublicDataUpstreamClientError(400, {
    status: 'unavailable', code: 'PUBLIC_READ_INVALID_LIMIT', detail: 'private D1 error',
  }, 'sources'), null);
  assert.equal(normalizePublicDataUpstreamClientError(400, {
    status: 'ok', code: 'PUBLIC_READ_INVALID_LIMIT',
  }, 'sources'), null);
  assert.equal(normalizePublicDataUpstreamClientError(400, {
    status: 'unavailable', code: 'PUBLIC_READ_INVALID_LIMIT',
  }, ''), null);
});

test('public data Next.js proxy bounds and rebuilds upstream HTTP 400 responses', async () => {
  const route = await read('../app/api/public-data/route.ts');
  assert.match(route, /MAX_CLIENT_ERROR_BYTES = 8 \* 1024/);
  assert.match(route, /if \(upstream\.status === 400\)/);
  assert.match(route, /normalizePublicDataUpstreamClientError\(/);
  assert.match(route, /status: clientError\.status/);
  assert.match(route, /return unavailable\(upstream\.status === 413 \? 413 : 503\)/);
});
