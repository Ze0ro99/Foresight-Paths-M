import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUILD_SHA_ENV_KEYS,
  getBuildFingerprint,
  resolveBuildSha,
} from '../lib/build-fingerprint.mjs';
import { fetchBoundedJsonWithRetry } from '../lib/global-sense-fetch.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const FULL_SHA = 'd7752d1beb71fb96761413e9c70907f20fe84e79fb37604e5a47fdf475984714';

// --- Build fingerprint -----------------------------------------------------

test('phase27a fingerprint: priority order is Vercel, Workers CI, GitHub, BUILD_SHA', () => {
  assert.deepEqual(BUILD_SHA_ENV_KEYS, [
    'VERCEL_GIT_COMMIT_SHA',
    'WORKERS_CI_COMMIT_SHA',
    'GITHUB_SHA',
    'BUILD_SHA',
  ]);
  const env = {
    BUILD_SHA: 'a'.repeat(40),
    GITHUB_SHA: 'b'.repeat(40),
    WORKERS_CI_COMMIT_SHA: 'c'.repeat(40),
    VERCEL_GIT_COMMIT_SHA: FULL_SHA,
  };
  assert.equal(resolveBuildSha(env), 'd7752d1beb71');
  delete env.VERCEL_GIT_COMMIT_SHA;
  assert.equal(resolveBuildSha(env), 'c'.repeat(12));
  delete env.WORKERS_CI_COMMIT_SHA;
  assert.equal(resolveBuildSha(env), 'b'.repeat(12));
  delete env.GITHUB_SHA;
  assert.equal(resolveBuildSha(env), 'a'.repeat(12));
});

test('phase27a fingerprint: validates hex, trims, lowercases, shortens to 12', () => {
  assert.equal(resolveBuildSha({ BUILD_SHA: '  ' + FULL_SHA.toUpperCase() + ' ' }), 'd7752d1beb71');
  assert.equal(resolveBuildSha({ BUILD_SHA: 'abc1234' }), 'abc1234');
  assert.deepEqual(getBuildFingerprint({ GITHUB_SHA: FULL_SHA }), { sha: 'd7752d1beb71' });
});

test('phase27a fingerprint: missing or malformed values are honest unknown, never guessed', () => {
  assert.equal(resolveBuildSha({}), 'unknown');
  assert.equal(resolveBuildSha(), 'unknown');
  assert.equal(resolveBuildSha(null), 'unknown');
  assert.equal(resolveBuildSha({ BUILD_SHA: 'not-a-sha!' }), 'unknown');
  assert.equal(resolveBuildSha({ BUILD_SHA: 'abc12' }), 'unknown', 'too short');
  assert.equal(resolveBuildSha({ BUILD_SHA: 'g'.repeat(40) }), 'unknown', 'non-hex');
  assert.equal(resolveBuildSha({ BUILD_SHA: 123456789012 }), 'unknown', 'non-string');
  // A malformed higher-priority value falls through to a valid lower one.
  assert.equal(
    resolveBuildSha({ VERCEL_GIT_COMMIT_SHA: 'junk', BUILD_SHA: FULL_SHA }),
    'd7752d1beb71',
  );
});

test('phase27a fingerprint: injected at build time and exposed only as build.sha in health', () => {
  const nextConfig = read('../next.config.ts');
  assert.match(nextConfig, /resolveBuildSha\(process\.env\)/);
  assert.match(nextConfig, /BUILD_SHA: resolveBuildSha/);
  const health = read('../app/api/health/route.ts');
  assert.match(health, /build: getBuildFingerprint\(\{/);
  assert.match(health, /VERCEL_GIT_COMMIT_SHA: process\.env\.VERCEL_GIT_COMMIT_SHA/);
  assert.match(health, /WORKERS_CI_COMMIT_SHA: process\.env\.WORKERS_CI_COMMIT_SHA/);
  assert.match(health, /GITHUB_SHA: process\.env\.GITHUB_SHA/);
  assert.match(health, /BUILD_SHA: process\.env\.BUILD_SHA/);
});

// --- Source timeouts / retry ------------------------------------------------

test('phase27a timeouts: USGS and EONET retry once at 3.5s like the auxiliary catalogues', () => {
  const route = read('../app/api/global-sense/route.ts');
  assert.match(
    route,
    /fetchBoundedJsonWithRetry\(\s*'https:\/\/earthquake\.usgs\.gov[^)]*\{ timeoutMs: 3500, maxResponseBytes: 1000000 \}/s,
  );
  assert.match(
    route,
    /fetchBoundedJsonWithRetry\(\s*'https:\/\/eonet\.gsfc\.nasa\.gov[^)]*\{ timeoutMs: 3500, maxResponseBytes: 2000000 \}/s,
  );
  // No core feed remains on the single-attempt helper.
  assert.doesNotMatch(route, /fetchBoundedJson\(\s*'https:\/\/earthquake\.usgs\.gov/s);
  assert.doesNotMatch(route, /fetchBoundedJson\(\s*'https:\/\/eonet\.gsfc\.nasa\.gov/s);
});

test('phase27a timeouts: NOA and NOAA get 5s per attempt; route ceiling covers the retry path', () => {
  const route = read('../app/api/global-sense/route.ts');
  assert.match(route, /fetchBoundedJsonWithRetry\(noaaUrl, \{ timeoutMs: 5000, maxResponseBytes: 3000000 \}\)/);
  assert.match(route, /fetchBoundedTextWithRetry\(noaUrl, \{ timeoutMs: 5000, maxResponseBytes: 500000 \}\)/);
  // 5s + 300ms backoff + 5s retry must fit inside the route ceiling,
  // otherwise the platform kills the partial response instead of
  // returning it with explicit sourceErrors.
  assert.match(route, /export const maxDuration = 15;/);
});

test('phase27a retry: never retries HTTP 429, retries a transient 503 exactly once', async () => {
  let rateLimitedCalls = 0;
  const rateLimited = await fetchBoundedJsonWithRetry('https://earthquake.usgs.gov/feed', {
    timeoutMs: 3500,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      rateLimitedCalls += 1;
      return { ok: false, status: 429, headers: { get: () => null }, text: async () => '' };
    },
  });
  assert.equal(rateLimited.ok, false);
  assert.equal(rateLimited.reason, 'http_429');
  assert.equal(rateLimitedCalls, 1, '429 must not be retried');

  let transientCalls = 0;
  const recovered = await fetchBoundedJsonWithRetry('https://eonet.gsfc.nasa.gov/api/v3/events', {
    timeoutMs: 3500,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        return { ok: false, status: 503, headers: { get: () => null }, text: async () => '' };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({ events: [] }),
      };
    },
  });
  assert.equal(recovered.ok, true);
  assert.equal(transientCalls, 2, 'exactly one retry');
});

test('phase27a sourceErrors: USGS and EONET failures now report an explicit reason', () => {
  const route = read('../app/api/global-sense/route.ts');
  assert.match(
    route,
    /usgs: usgsAvailable \? null : usgsResult\.ok \? 'invalid_feature_collection' : usgsResult\.reason/,
  );
  assert.match(
    route,
    /nasaEonet: eonetAvailable \? null : eonetResult\.ok \? 'invalid_event_list' : eonetResult\.reason/,
  );
});

test('phase27a stale-if-error: EONET cache fallback stays labelled, bounded, read-only', () => {
  const route = read('../app/api/global-sense/route.ts');
  // Cache is read only when a core source failed live, rows keep their
  // original observedAt, status is 'cached' (never 'ok'), and the note
  // says cached data is not live telemetry.
  assert.match(route, /\(!usgsAvailable \|\| !eonetAvailable \|\| !gdacsAvailable\)/);
  assert.match(route, /row\.sourceKey === 'nasa-eonet' && !eonetAvailable/);
  assert.match(route, /nasaEonet: eonetAvailable \? 'ok' : cachedEonetCount > 0 \? 'cached' : 'unavailable'/);
  assert.match(route, /cached data is not live telemetry/);
  assert.match(route, /const CACHE_MAX_AGE_MS = 6 \* 60 \* 60 \* 1000;/);
  // No new persistence for the fallback: writes stay the existing gated
  // usgs/nasa-eonet persistHazards calls.
  assert.match(route, /persistHazards\('nasa-eonet', eonetRows\)/);
});
