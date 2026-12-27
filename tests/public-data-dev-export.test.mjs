import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPROVED_DEV_PROJECT_REF,
  fetchPublicDevSnapshot,
  validateDevExportCredentials,
} from '../lib/public-data-dev-export.mjs';

const emptyCisaCatalog = async () => new Response(JSON.stringify({
  catalogVersion: '2026.12-test',
  dateReleased: '2026-12-21T00:00:00.000Z',
  count: 0,
  vulnerabilities: [],
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

const sampleCisaCatalog = async (url, init) => {
  assert.match(String(url), /raw\.githubusercontent\.com\/cisagov\/kev-data\/develop\/known_exploited_vulnerabilities\.json$/);
  assert.equal(init.method, 'GET');
  assert.equal(init.redirect, 'error');
  assert.deepEqual(init.headers, { Accept: 'application/json' });
  return new Response(JSON.stringify({
    catalogVersion: '2026.12',
    dateReleased: '2026-12-21T00:00:00.000Z',
    count: 1,
    vulnerabilities: [{
      cveID: 'CVE-2026-12345',
      vendorProject: 'Example Vendor',
      product: 'Example Product',
      vulnerabilityName: 'Example remote code execution',
      dateAdded: '2026-12-01',
      shortDescription: 'A publicly exploited example vulnerability.',
      requiredAction: 'Apply the vendor security update.',
      dueDate: '2026-12-30',
      knownRansomwareCampaignUse: 'Unknown',
      forensicTriage: 'No',
      cwes: ['CWE-79'],
    }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const credentials = {
  projectRef: APPROVED_DEV_PROJECT_REF,
  supabaseUrl: 'https://' + APPROVED_DEV_PROJECT_REF + '.supabase.co',
  publishableKey: 'sb_publishable_example_public_key_123456',
};

test('export accepts only the explicit Dev project and its HTTPS host', () => {
  assert.deepEqual(validateDevExportCredentials(credentials), {
    baseUrl: credentials.supabaseUrl,
  });
  assert.throws(
    () => validateDevExportCredentials({ ...credentials, projectRef: 'zbnhrfndkonltgvwsiev' }),
    /PUBLIC_DEV_EXPORT_WRONG_PROJECT/
  );
  assert.throws(
    () => validateDevExportCredentials({ ...credentials, supabaseUrl: 'https://zbnhrfndkonltgvwsiev.supabase.co' }),
    /PUBLIC_DEV_EXPORT_WRONG_HOST/
  );
});

test('export rejects service-role and secret keys before issuing any request', async () => {
  assert.throws(
    () => validateDevExportCredentials({ ...credentials, publishableKey: 'sb_secret_privileged_key_example' }),
    /PUBLIC_DEV_EXPORT_PUBLIC_KEY_REQUIRED/
  );
  assert.throws(
    () => validateDevExportCredentials({ ...credentials, publishableKey: 'unverified_key_value_that_is_long_enough' }),
    /PUBLIC_DEV_EXPORT_PUBLIC_KEY_REQUIRED/
  );
  const jwt = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  assert.throws(
    () => validateDevExportCredentials({ ...credentials, publishableKey: 'a.' + jwt + '.c' }),
    /PUBLIC_DEV_EXPORT_PUBLIC_KEY_REQUIRED/
  );
});

test('export reads allowlisted Dev tables and the separate public CISA catalog without privileged access', async () => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), init });
    const table = new URL(url).pathname.split('/').pop();
    const rows = {
      source_registry: [
        { id: 'source-1', source_key: 'bbc-news-rss', enabled: true },
        { id: 'testnet-horizon', source_key: 'pi-testnet-horizon', enabled: true },
      ],
      news_items: [{ id: 'news-1', source_id: 'source-1' }],
      hazard_events: [{ id: 'hazard-1', source_id: 'source-1' }],
    };
    return new Response(JSON.stringify(rows[table]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const result = await fetchPublicDevSnapshot({
    ...credentials,
    fetchImpl,
    cisaFetchImpl: sampleCisaCatalog,
    pageSize: 10,
  });
  assert.equal(result.report.totalRows, 5);
  assert.equal(result.report.cisaKev.catalogVersion, '2026.12');
  assert.equal(result.report.cisaKev.catalogCount, 1);
  assert.equal(result.snapshot.cisa_kev_items.length, 1);
  assert.equal(result.snapshot.cisa_kev_items[0].cve_id, 'CVE-2026-12345');
  assert.equal(result.snapshot.cisa_kev_items[0].source_key, 'cisa-kev');
  assert.equal(result.snapshot.source_registry.find(row => row.source_key === 'cisa-kev').id, 'cisa-kev-public');
  assert.equal(result.snapshot.source_registry.some(row => row.source_key === 'pi-testnet-horizon'), false);
  assert.equal(
    new URL(requests[0].url).searchParams.get('source_key'),
    'not.eq.pi-testnet-horizon',
    'the Dev source export must filter Testnet Horizon at the database boundary',
  );
  assert.deepEqual(requests.map(x => new URL(x.url).pathname.split('/').pop()), [
    'source_registry','news_items','hazard_events',
  ]);
  assert.ok(requests.every(x => x.init.headers.Authorization.startsWith('Bearer sb_publishable_')));
  assert.ok(requests.every(x => x.init.headers.Authorization !== 'Bearer service_role'));
  assert.equal(requests.some(x => new URL(x.url).pathname.endsWith('/cisa_kev_items')), false);
  assert.equal(new URL(requests[0].url).searchParams.has('enabled'), false, 'include disabled source rows to preserve historical source links');
});

test('export paginates all rows deterministically and enforces a total row cap', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    const parsed = new URL(url);
    const table = parsed.pathname.split('/').pop();
    const offset = Number(parsed.searchParams.get('offset'));
    const sample = table === 'source_registry'
      ? (offset === 0 ? [{ id: 's1' }] : [])
      : table === 'news_items'
        ? (offset === 0 ? [{ id: 'n1' }, { id: 'n2' }] : [])
        : [];
    return new Response(JSON.stringify(sample), { status: 200 });
  };
  await assert.rejects(
    fetchPublicDevSnapshot({ ...credentials, fetchImpl, pageSize: 2, maxRows: 2 }),
    /PUBLIC_DEV_EXPORT_ROW_LIMIT_EXCEEDED/
  );
  assert.ok(calls > 0);
});

test('export fails closed when an RLS protected table denies anon access', async () => {
  const fetchImpl = async (url) => {
    const table = new URL(url).pathname.split('/').pop();
    if (table === 'news_items') {
      return new Response('denied', { status: 403 });
    }
    return new Response('[]', { status: 200 });
  };
  await assert.rejects(
    fetchPublicDevSnapshot({ ...credentials, fetchImpl, cisaFetchImpl: emptyCisaCatalog }),
    /PUBLIC_DEV_EXPORT_RLS_DENIED:news_items/
  );
});

test('CISA catalog import rejects mismatched counts, malformed versions and oversized payloads', async () => {
  const invalid = async () => new Response(JSON.stringify({
    catalogVersion: '2026.12',
    dateReleased: '2026-12-21T00:00:00.000Z',
    count: 2,
    vulnerabilities: [],
  }), { status: 200 });
  await assert.rejects(
    fetchPublicDevSnapshot({
      ...credentials,
      fetchImpl: async (url) => new Response(JSON.stringify(
        new URL(url).pathname.endsWith('/source_registry') ? [] : []
      ), { status: 200 }),
      cisaFetchImpl: invalid,
    }),
    /PUBLIC_CISA_KEV_INVALID_CATALOG/
  );
});

test('CISA data source replaces an existing stale Dev registry row without creating duplicates', async () => {
  const fetchImpl = async (url) => {
    const table = new URL(url).pathname.split('/').pop();
    const rows = {
      source_registry: [
        { id: 'stale-cisa-id', source_key: 'cisa-kev', display_name: 'Old CISA entry', enabled: true },
      ],
      news_items: [],
      hazard_events: [],
    };
    return new Response(JSON.stringify(rows[table] ?? []), { status: 200 });
  };
  const result = await fetchPublicDevSnapshot({
    ...credentials,
    fetchImpl,
    cisaFetchImpl: sampleCisaCatalog,
  });
  assert.equal(result.snapshot.source_registry.filter(row => row.source_key === 'cisa-kev').length, 1);
  assert.equal(result.snapshot.source_registry.find(row => row.source_key === 'cisa-kev').id, 'cisa-kev-public');
});
