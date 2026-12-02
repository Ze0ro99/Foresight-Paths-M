import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNewsRefreshPayload } from '../lib/news-refresh-response.mjs';

const NOW = Date.parse('2026-12-02T12:00:00.000Z');

test('preserves BBC RSS attribution, summary, and publisher publication time', () => {
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: '2026-12-02T12:00:00.000Z',
    status: 'partial',
    persistence: 'persisted:3',
    sourceError: 'GDELT_TimeoutError',
    fallbackProvider: 'BBC News RSS',
    articles: [{
      title: 'Cyber security update',
      url: 'https://www.bbc.com/news/technology-1',
      category: 'cyber',
      source: 'BBC News — Technology',
      summary: 'Officials issued new guidance.',
      publishedAt: '2026-12-02T11:30:00.000Z',
      observedAt: '2026-12-02T12:00:00.000Z',
    }],
  }, NOW);
  assert.equal(payload.source, 'BBC News RSS');
  assert.equal(payload.fallbackProvider, 'BBC News RSS');
  assert.equal(payload.status, 'partial');
  assert.equal(payload.categoriesUnavailable.length, 0);
  assert.equal(payload.articles[0].source, 'BBC News — Technology');
  assert.equal(payload.articles[0].publishedAt, '2026-12-02T11:30:00.000Z');
  assert.equal(payload.articles[0].observedAt, '2026-12-02T12:00:00.000Z');
  assert.equal(payload.articles[0].summary, 'Officials issued new guidance.');
  assert.match(payload.note, /publication time and our observation time are shown separately/);
});

test('keeps GDELT observation-only timestamps and marks empty source coverage unavailable', () => {
  const payload = normalizeNewsRefreshPayload({
    fetchedAtUtc: '2026-12-02T12:00:00.000Z',
    status: 'unavailable',
    persistence: 'skipped_source_unavailable',
    sourceError: 'GDELT_TimeoutError',
    articles: [],
  }, NOW);
  assert.equal(payload.source, 'GDELT DOC 2.0');
  assert.equal(payload.articles.length, 0);
  assert.equal(payload.categoriesUnavailable.length, 8);
});
