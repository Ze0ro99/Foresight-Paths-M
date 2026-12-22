import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapPublicCisaKevItem,
  mapPublicHazardEvent,
  mapPublicNewsItem,
  mapPublicSourceRegistryRow,
  validatePublicBatch,
  MAX_PUBLIC_BATCH_ROWS,
} from '../lib/public-data-contract.mjs';

const NOW = Date.parse('2026-12-22T16:00:00.000Z');

const source = {
  id: '2c9b2f6e-17b3-49a5-8890-f5d1c4d2f720',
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

test('source registry mapping preserves attribution and computes deterministic provenance', async () => {
  const mapped = await mapPublicSourceRegistryRow(source, { nowMs: NOW });
  const repeat = await mapPublicSourceRegistryRow({ ...source, metadata: { format: 'rss', provider: 'BBC' } }, { nowMs: NOW });
  assert.equal(mapped.source_id, source.id);
  assert.equal(mapped.source_key, source.source_key);
  assert.equal(mapped.attribution_url, source.attribution_url);
  assert.equal(mapped.enabled, 1);
  assert.equal(mapped.last_success_at, source.last_success_at);
  assert.equal(mapped.freshness_state, 'fresh');
  assert.match(mapped.provenance_sha256, /^[0-9a-f]{64}$/);
  assert.equal(mapped.provenance_sha256, repeat.provenance_sha256);
});

test('news mapping preserves provider identity, language, publication and fetch timestamps', async () => {
  const row = {
    id: 'c5f0a170-095e-4f67-b8a0-18a7b5a04b6d',
    source_id: source.id,
    external_id: 'bbc:article:123',
    category: 'world',
    title: 'Public headline',
    summary: 'Public description',
    canonical_url: 'https://www.bbc.co.uk/news/articles/123',
    source_domain: 'bbc.co.uk',
    language_code: 'en',
    source_country: 'GB',
    published_at: null,
    observed_at: '2026-12-22T15:50:00.000Z',
    fetched_at: '2026-12-22T15:51:00.000Z',
    content_hash: 'sha256:content',
    evidence_class: 'public_rss',
    metadata: { feed: 'world' },
  };
  const mapped = await mapPublicNewsItem(row, source.source_key, { nowMs: NOW });
  assert.equal(mapped.id, row.id);
  assert.equal(mapped.source_id, source.id);
  assert.equal(mapped.source_key, source.source_key);
  assert.equal(mapped.published_at, null, 'unknown publisher time is retained rather than fabricated');
  assert.equal(mapped.fetched_at, row.fetched_at);
  assert.equal(mapped.source_domain, 'bbc.co.uk');
  assert.equal(mapped.freshness_state, 'fresh');
});

test('hazard mapping preserves severity, magnitude, coordinates, location and source properties', async () => {
  const row = {
    id: 'fecc29ce-c48c-45d6-97ae-971f42575e5b',
    source_id: source.id,
    external_id: 'usgs:earthquake:abc',
    hazard_type: 'earthquake',
    title: 'Magnitude event',
    description: 'Public event description',
    severity_label: 'moderate',
    magnitude: 4.7,
    latitude: 31.95,
    longitude: 35.91,
    location_label: 'Dead Sea region',
    occurred_at: '2026-12-22T14:00:00.000Z',
    observed_at: '2026-12-22T15:00:00.000Z',
    source_url: 'https://earthquake.usgs.gov/example',
    status: 'active',
    properties: { provider: 'USGS', event_type: 'earthquake' },
  };
  const mapped = await mapPublicHazardEvent(row, source.source_key, { nowMs: NOW });
  assert.equal(mapped.magnitude, 4.7);
  assert.equal(mapped.latitude, 31.95);
  assert.equal(mapped.longitude, 35.91);
  assert.equal(mapped.location_label, row.location_label);
  assert.deepEqual(JSON.parse(mapped.properties_json), row.properties);
  await assert.rejects(mapPublicHazardEvent({ ...row, latitude: 180 }, source.source_key, { nowMs: NOW }), /PUBLIC_DATA_INVALID_FIELD:latitude/);
});

test('CISA KEV mapping retains triage, CWEs and catalog provenance', async () => {
  const row = {
    cve_id: 'CVE-2026-12345',
    vendor_project: 'Example vendor',
    product: 'Example product',
    vulnerability_name: 'Example vulnerability',
    date_added: '2026-12-01',
    short_description: 'Public vulnerability detail',
    required_action: 'Apply the vendor patch',
    due_date: '2026-12-30',
    known_ransomware_campaign_use: 'Unknown',
    forensic_triage: 'Review exposed systems',
    cwes: ['CWE-79', 'CWE-89'],
    catalog_version: '2026.12',
    catalog_date_released: '2026-12-21T00:00:00.000Z',
    source_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
    observed_at: '2026-12-22T15:00:00.000Z',
    updated_at: '2026-12-22T15:00:00.000Z',
  };
  const mapped = await mapPublicCisaKevItem(row, 'cisa-kev', { nowMs: NOW });
  assert.equal(mapped.forensic_triage, row.forensic_triage);
  assert.deepEqual(JSON.parse(mapped.cwes_json), row.cwes);
  assert.equal(mapped.catalog_version, row.catalog_version);
  assert.equal(mapped.source_key, 'cisa-kev');
});

test('private identity, wallet and payment data is rejected even when nested in metadata', async () => {
  await assert.rejects(
    mapPublicNewsItem({
      id: 'x', source_id: source.id, external_id: 'x', category: 'world', title: 'Public',
      canonical_url: 'https://example.org/story', source_domain: 'example.org',
      observed_at: '2026-12-22T15:00:00Z', fetched_at: '2026-12-22T15:00:00Z',
      evidence_class: 'rss', metadata: { nested: { pioneerUid: 'private-uid' } },
    }, source.source_key, { nowMs: NOW }),
    /PUBLIC_DATA_PRIVATE_FIELD_REJECTED/
  );
  await assert.rejects(
    mapPublicSourceRegistryRow({ ...source, metadata: { api_key: 'never-copy' } }, { nowMs: NOW }),
    /PUBLIC_DATA_PRIVATE_FIELD_REJECTED/
  );
});

test('URLs with credentials or non-HTTPS schemes are rejected', async () => {
  await assert.rejects(
    mapPublicNewsItem({
      id: 'x', source_id: source.id, external_id: 'x', category: 'world', title: 'Public',
      canonical_url: 'http://example.org/story', source_domain: 'example.org',
      observed_at: '2026-12-22T15:00:00Z', fetched_at: '2026-12-22T15:00:00Z',
      evidence_class: 'rss', metadata: {},
    }, source.source_key, { nowMs: NOW }),
    /PUBLIC_DATA_UNSAFE_URL|PUBLIC_DATA_UNSAFE_EMBEDDED_URL/
  );
  await assert.rejects(
    mapPublicSourceRegistryRow({ ...source, attribution_url: 'https://example.org/?access_token=secret' }, { nowMs: NOW }),
    /PUBLIC_DATA_URL_CONTAINS_CREDENTIAL/
  );
});

test('batch contract caps rows, record bytes and aggregate bytes before D1 writes', () => {
  assert.equal(MAX_PUBLIC_BATCH_ROWS, 100);
  assert.deepEqual(validatePublicBatch([{ id: 'a' }, { id: 'b' }]), { rowCount: 2, byteCount: 20 });
  assert.throws(() => validatePublicBatch(Array.from({ length: 101 }, (_, id) => ({ id }))), /PUBLIC_DATA_BATCH_ROW_LIMIT_EXCEEDED/);
  assert.throws(() => validatePublicBatch([{ text: 'x'.repeat(129 * 1024) }]), /PUBLIC_DATA_STRING_TOO_LARGE|PUBLIC_DATA_RECORD_TOO_LARGE/);
  assert.throws(
    () => validatePublicBatch(Array.from({ length: 9 }, (_, id) => ({ id, text: 'x'.repeat(120 * 1024) }))),
    /PUBLIC_DATA_BATCH_BYTE_LIMIT_EXCEEDED/
  );
});

test('public contract rejects private field-name variants', async () => {
  const row = {
    id: 'x', source_id: source.id, external_id: 'x', category: 'world', title: 'Public',
    canonical_url: 'https://example.org/story', source_domain: 'example.org',
    observed_at: '2026-12-22T15:00:00Z', fetched_at: '2026-12-22T15:00:00Z',
    evidence_class: 'rss', metadata: { contact_email: 'private@example.org' },
  };
  await assert.rejects(
    mapPublicNewsItem(row, source.source_key, { nowMs: NOW }),
    /PUBLIC_DATA_PRIVATE_FIELD_REJECTED/
  );
  await assert.rejects(
    mapPublicSourceRegistryRow({ ...source, metadata: { secret_key: 'never-copy' } }, { nowMs: NOW }),
    /PUBLIC_DATA_PRIVATE_FIELD_REJECTED/
  );
});

test('news and hazard provenance hashes are stable for reordered metadata', async () => {
  const news = {
    id: 'x', source_id: source.id, external_id: 'x', category: 'world', title: 'Public',
    canonical_url: 'https://example.org/story', source_domain: 'example.org',
    observed_at: '2026-12-22T15:00:00Z', fetched_at: '2026-12-22T15:00:00Z',
    evidence_class: 'rss', metadata: { provider: 'BBC', feed: 'world' },
  };
  const newsReordered = { ...news, metadata: { feed: 'world', provider: 'BBC' } };
  const firstNews = await mapPublicNewsItem(news, source.source_key, { nowMs: NOW });
  const secondNews = await mapPublicNewsItem(newsReordered, source.source_key, { nowMs: NOW });
  assert.equal(firstNews.provenance_sha256, secondNews.provenance_sha256);
  assert.equal(firstNews.metadata_json, secondNews.metadata_json);

  const hazard = {
    id: 'h', source_id: source.id, external_id: 'h', hazard_type: 'earthquake',
    title: 'Public event', observed_at: '2026-12-22T15:00:00Z',
    source_url: 'https://example.org/event', status: 'active',
    properties: { provider: 'USGS', magnitude_type: 'mb' },
  };
  const hazardReordered = { ...hazard, properties: { magnitude_type: 'mb', provider: 'USGS' } };
  const firstHazard = await mapPublicHazardEvent(hazard, source.source_key, { nowMs: NOW });
  const secondHazard = await mapPublicHazardEvent(hazardReordered, source.source_key, { nowMs: NOW });
  assert.equal(firstHazard.provenance_sha256, secondHazard.provenance_sha256);
  assert.equal(firstHazard.properties_json, secondHazard.properties_json);
});

test('batch limits cannot be raised and batch rows must be plain objects', () => {
  assert.throws(
    () => validatePublicBatch([{ id: 'x' }], { maxBytes: 2 * 1024 * 1024 }),
    /PUBLIC_DATA_BATCH_BYTE_LIMIT_INVALID/
  );
  assert.throws(() => validatePublicBatch([null]), /PUBLIC_DATA_BATCH_ROW_INVALID/);
  assert.throws(() => validatePublicBatch(['not-an-object']), /PUBLIC_DATA_BATCH_ROW_INVALID/);
});

test('CISA KEV mapping rejects malformed CVE identifiers', async () => {
  await assert.rejects(
    mapPublicCisaKevItem({
      cve_id: 'not-a-cve',
      vendor_project: 'Example vendor',
      product: 'Example product',
      vulnerability_name: 'Example vulnerability',
      date_added: '2026-12-01',
      short_description: 'Public vulnerability detail',
      required_action: 'Apply the vendor patch',
      due_date: '2026-12-30',
      known_ransomware_campaign_use: 'Unknown',
      forensic_triage: null,
      cwes: [],
      catalog_version: '2026.12',
      catalog_date_released: '2026-12-21T00:00:00.000Z',
      source_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
      observed_at: '2026-12-22T15:00:00.000Z',
      updated_at: '2026-12-22T15:00:00.000Z',
    }, 'cisa-kev', { nowMs: NOW }),
    /PUBLIC_DATA_INVALID_FIELD:cve_id/
  );
});

test('CISA mapper enforces catalog CVE and CWE identifier patterns', async () => {
  const validRow = {
    cve_id: 'CVE-2026-12345',
    vendor_project: 'Example vendor',
    product: 'Example product',
    vulnerability_name: 'Example vulnerability',
    date_added: '2026-12-01',
    short_description: 'Public vulnerability detail',
    required_action: 'Apply the vendor patch',
    due_date: '2026-12-30',
    known_ransomware_campaign_use: 'Unknown',
    forensic_triage: null,
    cwes: ['CWE-79'],
    catalog_version: '2026.12',
    catalog_date_released: '2026-12-21T00:00:00.000Z',
    source_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
    observed_at: '2026-12-22T15:00:00.000Z',
    updated_at: '2026-12-21T00:00:00.000Z',
  };
  await assert.rejects(
    mapPublicCisaKevItem({ ...validRow, cve_id: 'CVE-2026-' + '1'.repeat(20) }, 'cisa-kev', { nowMs: NOW }),
    /PUBLIC_DATA_INVALID_FIELD:cve_id/
  );
  await assert.rejects(
    mapPublicCisaKevItem({ ...validRow, cwes: ['not-a-cwe'] }, 'cisa-kev', { nowMs: NOW }),
    /PUBLIC_DATA_INVALID_FIELD:cwes/
  );
});

test('hazard freshness reflects the source observation time', async () => {
  const base = {
    id: 'hazard-freshness',
    source_id: source.id,
    external_id: 'hazard:1',
    hazard_type: 'earthquake',
    title: 'Public hazard event',
    source_url: 'https://example.org/hazard/1',
    status: 'active',
    observed_at: '2026-12-22T15:00:00.000Z',
  };
  const fresh = await mapPublicHazardEvent(base, source.source_key, { nowMs: NOW });
  const stale = await mapPublicHazardEvent({
    ...base,
    observed_at: '2026-12-01T00:00:00.000Z',
  }, source.source_key, { nowMs: NOW });
  assert.equal(fresh.freshness_state, 'fresh');
  assert.equal(stale.freshness_state, 'stale');
});

test('CISA freshness reflects the catalog release date, not merely the recent fetch time', async () => {
  const mapped = await mapPublicCisaKevItem({
    cve_id: 'CVE-2026-12345',
    vendor_project: 'Example vendor',
    product: 'Example product',
    vulnerability_name: 'Example vulnerability',
    date_added: '2026-10-01',
    short_description: 'Public vulnerability detail',
    required_action: 'Apply the vendor patch',
    due_date: '2026-12-30',
    known_ransomware_campaign_use: 'Unknown',
    forensic_triage: null,
    cwes: ['CWE-79'],
    catalog_version: '2026.10',
    catalog_date_released: '2026-10-01T00:00:00.000Z',
    source_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
    observed_at: '2026-12-22T15:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
  }, 'cisa-kev', { nowMs: NOW });
  assert.equal(mapped.freshness_state, 'stale');
});

test('nested metadata cannot carry credential-bearing or insecure URLs', async () => {
  await assert.rejects(
    mapPublicSourceRegistryRow({
      ...source,
      metadata: { endpoint: 'https://feeds.example.org/rss?access_token=secret' },
    }, { nowMs: NOW }),
    /PUBLIC_DATA_URL_CONTAINS_CREDENTIAL/
  );
  await assert.rejects(
    mapPublicSourceRegistryRow({
      ...source,
      metadata: { endpoint: 'http://feeds.example.org/rss' },
    }, { nowMs: NOW }),
    /PUBLIC_DATA_UNSAFE_EMBEDDED_URL/
  );
});
