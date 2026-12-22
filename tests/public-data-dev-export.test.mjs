import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPROVED_DEV_PROJECT_REF,
  fetchPublicDevSnapshot,
  validateDevExportCredentials,
} from '../lib/public-data-dev-export.mjs';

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

test('export reads only explicitly allowlisted public tables and leaves CISA out under anon RLS', async () => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), init });
    const table = new URL(url).pathname.split('/').pop();
    const rows = {
      source_registry: [{ id: 'source-1', source_key: 'bbc-news-rss', enabled: true }],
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
    pageSize: 10,
  });
  assert.equal(result.report.totalRows, 3);
  assert.equal(result.report.cisaKev, 'omitted: the Dev RLS policy does not grant anon SELECT on cisa_kev_items');
  assert.deepEqual(result.snapshot.cisa_kev_items, []);
  assert.deepEqual(requests.map(x => new URL(x.url).pathname.split('/').pop()), [
    'source_registry','news_items','hazard_events',
  ]);
  assert.ok(requests.every(x => x.init.headers.Authorization.startsWith('Bearer sb_publishable_')));
  assert.ok(requests.every(x => x.init.headers.Authorization !== 'Bearer service_role'));
  assert.match(requests[0].url, /enabled=eq\\.true/);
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
    fetchPublicDevSnapshot({ ...credentials, fetchImpl }),
    /PUBLIC_DEV_EXPORT_RLS_DENIED:news_items/
  );
});
