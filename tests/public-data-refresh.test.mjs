import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicCacheRefreshPlan,
  applyPublicCacheRefreshPlan,
} from '../lib/public-data-refresh.mjs';

const NOW = Date.parse('2026-12-26T11:30:00.000Z');

const rssXml = (publishedAt) => [
  '<rss><channel><item>',
  '<title>Global science and earthquake monitoring update</title>',
  '<link>https://news.example.test/story-1</link>',
  '<description>Publisher-reported update.</description>',
  '<pubDate>' + new Date(publishedAt).toUTCString() + '</pubDate>',
  '</item></channel></rss>',
].join('');

function fixtures() {
  const cisa = {
    catalogVersion: '2026.12.26',
    dateReleased: '2026-12-26T10:00:00.000Z',
    count: 1,
    vulnerabilities: [{
      cveID: 'CVE-2026-98765',
      vendorProject: 'Example Vendor',
      product: 'Example Product',
      vulnerabilityName: 'Example Input Validation Vulnerability',
      dateAdded: '2026-12-26',
      shortDescription: 'A test catalog record for validating the public refresh pipeline.',
      requiredAction: 'Apply the vendor security update.',
      dueDate: '2027-01-02',
      knownRansomwareCampaignUse: 'Unknown',
      forensicTriage: 'No',
      cwes: ['CWE-79'],
    }],
  };
  const usgs = {
    type: 'FeatureCollection',
    features: [{
      id: 'usgs-test-1',
      properties: {
        time: NOW - 60 * 60 * 1000,
        mag: 5.4,
        place: 'Test earthquake region',
        title: 'M 5.4 earthquake, test region',
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/usgs-test-1',
      },
      geometry: { type: 'Point', coordinates: [-100, 35, 10] },
    }],
  };
  const eonet = {
    events: [{
      id: 'EONET_TEST_1',
      title: 'Test wildfire event',
      link: 'https://eonet.gsfc.nasa.gov/event-detail/EONET_TEST_1',
      categories: [{ title: 'Wildfires' }],
      geometry: [{
        date: new Date(NOW - 2 * 60 * 60 * 1000).toISOString(),
        type: 'Point',
        coordinates: [40, -20],
      }],
    }],
  };
  return { cisa, usgs, eonet };
}

function fakeFetch({ failedFeedUrl = null, onEonetRequest = null } = {}) {
  const { cisa, usgs, eonet } = fixtures();
  return async (input) => {
    const url = String(input);
    if (url.includes('known_exploited_vulnerabilities.json')) {
      return new Response(JSON.stringify(cisa), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('earthquake.usgs.gov')) {
      return new Response(JSON.stringify(usgs), {
        status: 200,
        headers: { 'content-type': 'application/geo+json' },
      });
    }
    if (url.includes('eonet.gsfc.nasa.gov')) {
      onEonetRequest?.();
      return new Response(JSON.stringify(eonet), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('feeds.') || url.includes('aljazeera.com') || url.includes('rss.dw.com') ||
        url.includes('theguardian.com')) {
      if (failedFeedUrl && url === failedFeedUrl) {
        return new Response('upstream unavailable', { status: 503 });
      }
      return new Response(rssXml(NOW - 30 * 60 * 1000), {
        status: 200,
        headers: { 'content-type': 'application/rss+xml' },
      });
    }
    throw new Error('UNEXPECTED_TEST_URL');
  };
}

test('builds a fresh, allowlisted public-cache plan from RSS, USGS, EONET and CISA', async () => {
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch(),
    nowMs: NOW,
  });

  assert.equal(plan.sourceRows.length, 4);
  assert.equal(plan.datasets.news_items.length, 1);
  assert.equal(plan.datasets.hazard_events.length, 2);
  assert.equal(plan.datasets.cisa_kev_items.length, 1);

  const allRows = [
    ...plan.sourceRows,
    ...plan.datasets.news_items,
    ...plan.datasets.hazard_events,
    ...plan.datasets.cisa_kev_items,
  ];
  for (const row of allRows) {
    assert.match(row.provenance_sha256, /^[0-9a-f]{64}$/);
    assert.equal(row.freshness_state, 'fresh');
  }
  for (const row of plan.datasets.news_items) {
    assert.match(row.canonical_url, /^https:\/\//);
    assert.equal(row.source_key, 'bbc-news-rss');
  }
  for (const row of plan.datasets.hazard_events) {
    assert.match(row.source_url, /^https:\/\//);
    assert.ok(['usgs-earthquakes', 'nasa-eonet'].includes(row.source_key));
  }
  for (const row of plan.datasets.cisa_kev_items) {
    assert.equal(row.source_key, 'cisa-kev');
    assert.equal(row.cve_id, 'CVE-2026-98765');
  }
  assert.deepEqual(
    Object.keys(plan.sourceStatuses).sort(),
    ['bbc-news-rss', 'cisa-kev', 'nasa-eonet', 'usgs-earthquakes'].sort(),
  );
});

test('keeps successful feeds when one RSS provider fails and records partial source status', async () => {
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch({ failedFeedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml' }),
    nowMs: NOW,
  });
  const news = plan.sourceStatuses['bbc-news-rss'];
  assert.equal(news.status, 'partial');
  assert.equal(news.rowCount, 1);
  const source = plan.sourceRows.find(row => row.source_key === 'bbc-news-rss');
  assert.equal(source.last_error_code, 'RSS_PARTIAL_FEEDS');
  assert.equal(source.freshness_state, 'fresh');
});

test('backs off NASA EONET for one hour after HTTP 429 without changing last-success or last-error timestamps', async () => {
  const previousErrorAt = new Date(NOW - 30 * 60 * 1000).toISOString();
  const previousSuccessAt = new Date(NOW - 2 * 60 * 60 * 1000).toISOString();
  let eonetRequests = 0;
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch({ onEonetRequest: () => { eonetRequests += 1; } }),
    nowMs: NOW,
    existingSources: [{
      source_key: 'nasa-eonet',
      source_id: 'a78fd0d0-4ac2-4e96-aba9-f08bb5beac7f',
      created_at: '2026-12-24T00:00:00.000Z',
      last_success_at: previousSuccessAt,
      last_error_at: previousErrorAt,
      last_error_code: 'PUBLIC_REFRESH_HTTP_429',
      metadata_json: '{}',
    }],
  });

  assert.equal(eonetRequests, 0);
  assert.equal(plan.sourceStatuses['nasa-eonet'].status, 'cooldown');
  assert.equal(plan.datasets.hazard_events.length, 1);
  const source = plan.sourceRows.find(row => row.source_key === 'nasa-eonet');
  assert.equal(source.last_success_at, previousSuccessAt);
  assert.equal(source.last_error_at, previousErrorAt);
  assert.equal(source.last_error_code, 'PUBLIC_REFRESH_HTTP_429');
  assert.equal(
    JSON.parse(source.metadata_json).rate_limit_cooldown_until,
    new Date(NOW + 30 * 60 * 1000).toISOString(),
  );
});

test('retries NASA EONET after the one-hour 429 backoff expires', async () => {
  let eonetRequests = 0;
  const previousErrorAt = new Date(NOW - 60 * 60 * 1000 - 1).toISOString();
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch({ onEonetRequest: () => { eonetRequests += 1; } }),
    nowMs: NOW,
    existingSources: [{
      source_key: 'nasa-eonet',
      source_id: 'a78fd0d0-4ac2-4e96-aba9-f08bb5beac7f',
      created_at: '2026-12-24T00:00:00.000Z',
      last_success_at: new Date(NOW - 2 * 60 * 60 * 1000).toISOString(),
      last_error_at: previousErrorAt,
      last_error_code: 'PUBLIC_REFRESH_HTTP_429',
      metadata_json: JSON.stringify({ rate_limit_cooldown_until: new Date(NOW).toISOString() }),
    }],
  });

  assert.equal(eonetRequests, 1);
  assert.equal(plan.sourceStatuses['nasa-eonet'].status, 'healthy');
  const source = plan.sourceRows.find(row => row.source_key === 'nasa-eonet');
  assert.equal(source.last_error_at, null);
  assert.equal(source.last_error_code, null);
  assert.equal(source.last_success_at, new Date(NOW).toISOString());
  assert.equal(Object.hasOwn(JSON.parse(source.metadata_json), 'rate_limit_cooldown_until'), false);
});

test('skips rewriting CISA rows when catalog version and row count already match', async () => {
  const previous = [{
    source_key: 'cisa-kev',
    source_id: 'cisa-kev-public',
    metadata_json: JSON.stringify({ catalog_version: '2026.12.26' }),
    created_at: '2026-12-25T00:00:00.000Z',
    last_success_at: '2026-12-26T10:00:00.000Z',
  }];
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch(),
    nowMs: NOW,
    existingSources: previous,
    existingKevCount: 1,
  });
  assert.equal(plan.datasets.cisa_kev_items.length, 0);
  assert.equal(plan.sourceStatuses['cisa-kev'].status, 'unchanged');
  assert.equal(plan.sourceRows.find(row => row.source_key === 'cisa-kev').last_success_at, new Date(NOW).toISOString());
});

test('writes only bounded idempotent upserts and import manifests to the supplied D1 binding', async () => {
  const plan = await buildPublicCacheRefreshPlan({
    fetchImpl: fakeFetch(),
    nowMs: NOW,
  });
  const batches = [];
  const singleWrites = [];
  const database = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async run() {
          singleWrites.push({ sql: this.sql, values: this.values });
          return { success: true };
        },
      };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true }));
    },
  };
  const result = await applyPublicCacheRefreshPlan(database, plan, {
    scheduledTime: 1798284600000,
    now: new Date(NOW).toISOString(),
  });

  assert.equal(result.status, 'completed');
  assert.equal(Object.keys(result.reports).length, 4);
  assert.ok(singleWrites.length >= 4);
  assert.ok(batches.length >= 4);
  for (const batch of batches) assert.ok(batch.length <= 50);

  const sql = [
    ...singleWrites.map(item => item.sql),
    ...batches.flat().map(item => item.sql),
  ].join('\n').toUpperCase();
  assert.match(sql, /INSERT INTO PUBLIC_SOURCE_REGISTRY/);
  assert.match(sql, /INSERT INTO PUBLIC_NEWS_ITEMS/);
  assert.match(sql, /INSERT INTO PUBLIC_HAZARD_EVENTS/);
  assert.match(sql, /INSERT INTO PUBLIC_CISA_KEV_ITEMS/);
  assert.match(sql, /ON CONFLICT/);
  assert.doesNotMatch(sql, /\bDELETE\b|\bTRUNCATE\b|\bDROP\b/);
});
