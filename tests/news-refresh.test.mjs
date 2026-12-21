import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  GDELT_BROAD_QUERY,
  GDELT_REFRESH_INTERVAL_SECONDS,
  GDELT_PRIMARY_TIMEOUT_MS,
  classifyGdeltArticle,
  classifyGdeltUpstreamError,
  normalizeGdeltArticles,
  toGdeltPersistenceRows,
} from '../supabase/functions/news-refresh/workbench.mjs';

const now = '2026-11-25T18:00:00.000Z';

test('GDELT refresh is rate-limited to four minutes, above the provider minimum', () => {
  assert.equal(GDELT_REFRESH_INTERVAL_SECONDS, 240);
  assert.ok(GDELT_REFRESH_INTERVAL_SECONDS >= 5);
  assert.equal(GDELT_PRIMARY_TIMEOUT_MS, 30_000);
  assert.ok(GDELT_BROAD_QUERY.startsWith('('));
  assert.match(GDELT_BROAD_QUERY, /"data breach"/);
  assert.match(GDELT_BROAD_QUERY, /earthquake/);
  assert.ok((GDELT_BROAD_QUERY.match(/ OR /g) || []).length <= 20);
});

test('classifies cyber, conflict, health, energy, economy, disaster, and science reports', () => {
  assert.equal(classifyGdeltArticle('New ransomware attack exploits CVE-2026-1234'), 'cyber');
  assert.equal(classifyGdeltArticle('Ceasefire announced after military conflict'), 'conflict');
  assert.equal(classifyGdeltArticle('Public health outbreak investigation begins'), 'health');
  assert.equal(classifyGdeltArticle('Oil and gas pipeline supply disruption'), 'energy');
  assert.equal(classifyGdeltArticle('Gold prices fall as inflation data shifts'), 'economy');
  assert.equal(classifyGdeltArticle('Strong earthquake reported near the coast'), 'disasters');
  assert.equal(classifyGdeltArticle('Astronomers publish asteroid observation'), 'science');
});

test('normalizes only attributed, timestamped HTTP(S) reports and removes duplicates', () => {
  const rows = normalizeGdeltArticles([
    {
      title: 'Bank cybersecurity breach report',
      url: 'https://news.example.org/security?id=1',
      seendate: '20261125T170000Z',
      domain: 'ignored.example',
      language: 'English',
      sourcecountry: 'US',
    },
    {
      title: 'Duplicate URL with another title',
      url: 'https://news.example.org/security?id=1',
      seendate: '20261125T160000Z',
    },
    {
      title: 'Unsafe protocol',
      url: 'javascript:alert(1)',
      seendate: '20261125T170000Z',
    },
    {
      title: 'Credential URL',
      url: 'https://reader:password@news.example.org/story',
      seendate: '20261125T170000Z',
    },
    {
      title: 'Future-dated report',
      url: 'https://news.example.org/future',
      seendate: '20261125T190000Z',
    },
    {
      title: 'Stale report',
      url: 'https://news.example.org/stale',
      seendate: '20261101T170000Z',
    },
    {
      title: 'Missing timestamp',
      url: 'https://news.example.org/no-time',
    },
  ], now);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].category, 'cyber');
  assert.equal(rows[0].sourceDomain, 'news.example.org');
  assert.equal(rows[0].observedAt, '2026-11-25T17:00:00.000Z');
  assert.equal(rows[0].source, 'GDELT DOC 2.0');
});

test('persistence rows keep GDELT feed-observation time distinct from publisher time', () => {
  const [row] = toGdeltPersistenceRows(normalizeGdeltArticles([{
    title: 'Wildfire incident update',
    url: 'https://news.example.org/fire',
    seendate: '20261125T170000Z',
  }], now));

  assert.equal(row.category, 'disasters');
  assert.equal(row.published_at, null);
  assert.equal(row.observed_at, '2026-11-25T17:00:00.000Z');
  assert.equal(row.evidence_class, 'unverified');
  assert.equal(row.metadata.timestamp_kind, 'feed_observation');
  assert.equal(row.external_id, row.canonical_url);
});

test('upstream failures are reduced to stable non-sensitive codes', () => {
  assert.equal(classifyGdeltUpstreamError(429, 'text/plain', 'Too many requests'), 'GDELT_RATE_LIMITED');
  assert.equal(classifyGdeltUpstreamError(400, 'text/plain', 'Invalid query syntax'), 'GDELT_QUERY_REJECTED');
  assert.equal(classifyGdeltUpstreamError(200, 'text/html', '<html>blocked</html>'), 'GDELT_UPSTREAM_HTML');
  assert.equal(classifyGdeltUpstreamError(503, 'application/json', '{}'), 'GDELT_UPSTREAM_HTTP_ERROR');
});


test('GDELT errors use publisher RSS instead of issuing a second DOC request', async () => {
  const source = await readFile(new URL('../supabase/functions/news-refresh/index.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('const primary = await fetchGdeltArticles('));
  assert.ok(!source.includes('secondary = await fetchGdeltArticles('));
  assert.match(source, /GDELT asks clients to keep at least five seconds between requests/);
});

test('supplemental official feeds run only after the primary refresh cadence is claimed', async () => {
  const source = await readFile(new URL('../supabase/functions/news-refresh/index.ts', import.meta.url), 'utf8');
  const gate = source.indexOf('const claimed = await adminRpc<boolean>(base, credential, "claim_source_refresh"');
  const rejectedGate = source.indexOf('GDELT_REFRESH_GUARD_UNAVAILABLE');
  const supplemental = source.indexOf('await refreshSupplementalOfficialSources(base, credential);');
  const primary = source.indexOf('const primary = await fetchGdeltArticles(');

  assert.ok(gate >= 0, 'the primary cadence lock must exist');
  assert.ok(rejectedGate > gate, 'the unavailable lock path must remain explicit');
  assert.ok(supplemental > rejectedGate, 'supplemental feeds must not run before a successful lock');
  assert.ok(primary > supplemental, 'the gated supplemental refresh should precede the primary upstream fetch');
  assert.equal((source.match(/await refreshSupplementalOfficialSources\\(base, credential\\);/g) || []).length, 1);
});
