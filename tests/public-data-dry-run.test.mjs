import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPublicDataDryRun } from '../lib/public-data-dry-run.mjs';

const source = {
  id: 'source-1',
  source_key: 'bbc-news-rss',
  display_name: 'BBC News RSS',
  source_type: 'rss',
  endpoint_host: 'feeds.bbci.co.uk',
  attribution_url: 'https://www.bbc.co.uk/news',
  enabled: true,
  coverage_note: 'Public RSS coverage',
  last_checked_at: '2026-12-22T15:55:00.000Z',
  last_success_at: '2026-12-22T15:55:00.000Z',
  last_error_at: null,
  last_error_code: null,
  metadata: { provider: 'BBC', format: 'rss' },
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-22T15:55:00.000Z',
};

const news = {
  id: 'news-1',
  source_id: 'source-1',
  external_id: 'bbc:article:1',
  category: 'world',
  title: 'Public headline',
  summary: 'Public summary',
  canonical_url: 'https://www.bbc.co.uk/news/articles/1',
  source_domain: 'bbc.co.uk',
  language_code: 'en',
  source_country: 'GB',
  published_at: '2026-12-22T15:00:00.000Z',
  observed_at: '2026-12-22T15:50:00.000Z',
  fetched_at: '2026-12-22T15:51:00.000Z',
  content_hash: 'sha256:test',
  evidence_class: 'public_rss',
  metadata: { feed: 'world' },
};

test('dry run maps public rows, validates references and produces deterministic batch checksums', async () => {
  const snapshot = {
    source_registry: [source],
    news_items: [news],
    hazard_events: [],
    cisa_kev_items: [],
  };
  const first = await buildPublicDataDryRun(snapshot, { nowMs: Date.parse('2026-12-22T16:00:00Z') });
  const second = await buildPublicDataDryRun(snapshot, { nowMs: Date.parse('2026-12-22T16:00:00Z') });
  assert.equal(first.mode, 'dry_run_only');
  assert.equal(first.writesPerformed, false);
  assert.equal(first.privacyKeyScanPassed, true);
  assert.equal(first.summary.acceptedRows, 2);
  assert.equal(first.summary.rejectedRows, 0);
  assert.equal(first.datasets.news_items.acceptedRows, 1);
  assert.match(first.datasets.news_items.provenanceSha256, /^[0-9a-f]{64}$/);
  assert.equal(first.datasets.news_items.provenanceSha256, second.datasets.news_items.provenanceSha256);
  assert.equal(first.datasets.news_items.batches[0].sha256, second.datasets.news_items.batches[0].sha256);
});

test('dry run rejects records with missing source links and private nested metadata', async () => {
  const snapshot = {
    source_registry: [source],
    news_items: [
      { ...news, source_id: 'missing-source' },
      { ...news, id: 'news-2', external_id: 'bbc:article:2', metadata: { contact_email: 'private@example.org' } },
    ],
  };
  const report = await buildPublicDataDryRun(snapshot);
  assert.equal(report.datasets.news_items.acceptedRows, 0);
  assert.equal(report.datasets.news_items.rejectedRows, 2);
  assert.equal(report.datasets.news_items.rejectedByCode.PUBLIC_DATA_SOURCE_REFERENCE_MISSING, 1);
  assert.equal(report.datasets.news_items.rejectedByCode.PUBLIC_DATA_PRIVATE_FIELD_REJECTED, 1);
});

test('dry run does not merge duplicate public identifiers into a batch', async () => {
  const report = await buildPublicDataDryRun({
    source_registry: [source],
    news_items: [news, { ...news, id: 'news-duplicate' }],
  });
  assert.equal(report.datasets.news_items.acceptedRows, 1);
  assert.equal(report.datasets.news_items.rejectedByCode.PUBLIC_DATA_DUPLICATE_EXTERNAL_ID, 1);
});

test('dry run rejects unknown datasets and malformed snapshots', async () => {
  await assert.rejects(buildPublicDataDryRun(null), /PUBLIC_DATA_SNAPSHOT_INVALID/);
  await assert.rejects(buildPublicDataDryRun({ users: [] }), /PUBLIC_DATA_SNAPSHOT_UNKNOWN_DATASET/);
  await assert.rejects(buildPublicDataDryRun({ news_items: {} }), /PUBLIC_DATA_SNAPSHOT_DATASET_INVALID/);
});

test('dry run enforces a bounded total snapshot size before row mapping', async () => {
  await assert.rejects(
    buildPublicDataDryRun({ news_items: Array.from({ length: 25_001 }, () => ({})) }),
    /PUBLIC_DATA_SNAPSHOT_ROW_LIMIT_EXCEEDED/
  );
});

test('dry run rejects primary-key collisions even when external IDs differ', async () => {
  const report = await buildPublicDataDryRun({
    source_registry: [source],
    news_items: [
      news,
      { ...news, external_id: 'bbc:article:different', title: 'Different item' },
    ],
  });
  assert.equal(report.datasets.news_items.acceptedRows, 1);
  assert.equal(report.datasets.news_items.rejectedByCode.PUBLIC_DATA_DUPLICATE_EXTERNAL_ID, 1);
});

