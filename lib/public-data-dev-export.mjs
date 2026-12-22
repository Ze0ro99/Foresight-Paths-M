export const APPROVED_DEV_PROJECT_REF = 'mlrbbnjoczpfmbgewgrm';
export const MAX_DEV_EXPORT_ROWS = 25_000;
export const DEV_EXPORT_PAGE_SIZE = 500;

const DATASETS = Object.freeze({
  source_registry: {
    table: 'source_registry',
    select: [
      'id','source_key','display_name','source_type','endpoint_host',
      'attribution_url','enabled','coverage_note','last_checked_at',
      'last_success_at','last_error_at','last_error_code','metadata',
      'created_at','updated_at',
    ].join(','),
    filter: '&enabled=eq.true',
    order: 'id.asc',
  },
  news_items: {
    table: 'news_items',
    select: [
      'id','source_id','external_id','category','title','summary',
      'canonical_url','source_domain','language_code','source_country',
      'published_at','observed_at','fetched_at','content_hash',
      'evidence_class','metadata',
    ].join(','),
    filter: '',
    order: 'id.asc',
  },
  hazard_events: {
    table: 'hazard_events',
    select: [
      'id','source_id','external_id','hazard_type','title','description',
      'severity_label','magnitude','latitude','longitude','location_label',
      'occurred_at','observed_at','source_url','status','properties',
    ].join(','),
    filter: '',
    order: 'id.asc',
  },
});

function isPrivilegedKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') return true;
    } catch {
      // A malformed token is rejected by the provider; it is not treated as privileged here.
    }
  }
  return false;
}

export function validateDevExportCredentials({ projectRef, supabaseUrl, publishableKey }) {
  if (projectRef !== APPROVED_DEV_PROJECT_REF) {
    throw new Error('PUBLIC_DEV_EXPORT_WRONG_PROJECT');
  }
  let url;
  try { url = new URL(supabaseUrl); } catch { throw new Error('PUBLIC_DEV_EXPORT_INVALID_URL'); }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== projectRef + '.supabase.co' ||
    url.username ||
    url.password ||
    url.search
  ) {
    throw new Error('PUBLIC_DEV_EXPORT_WRONG_HOST');
  }
  if (
    typeof publishableKey !== 'string' ||
    publishableKey.length < 20 ||
    publishableKey.length > 4096 ||
    isPrivilegedKey(publishableKey)
  ) {
    throw new Error('PUBLIC_DEV_EXPORT_PUBLIC_KEY_REQUIRED');
  }
  return { baseUrl: url.origin };
}

async function fetchPage({ baseUrl, publishableKey, table, select, filter, order, offset, pageSize, fetchImpl }) {
  const url = new URL('/rest/v1/' + table, baseUrl);
  url.searchParams.set('select', select);
  url.searchParams.set('order', order);
  url.searchParams.set('limit', String(pageSize));
  url.searchParams.set('offset', String(offset));
  if (filter) {
    for (const [key, value] of new URLSearchParams(filter)) url.searchParams.set(key, value);
  }
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      apikey: publishableKey,
      Authorization: 'Bearer ' + publishableKey,
      Accept: 'application/json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error('PUBLIC_DEV_EXPORT_RLS_DENIED:' + table);
  }
  if (!response.ok) throw new Error('PUBLIC_DEV_EXPORT_HTTP_' + response.status + ':' + table);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('PUBLIC_DEV_EXPORT_INVALID_RESPONSE:' + table);
  return rows;
}

export async function fetchPublicDevSnapshot({
  projectRef,
  supabaseUrl,
  publishableKey,
  fetchImpl = fetch,
  pageSize = DEV_EXPORT_PAGE_SIZE,
  maxRows = MAX_DEV_EXPORT_ROWS,
}) {
  const credentials = validateDevExportCredentials({ projectRef, supabaseUrl, publishableKey });
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > DEV_EXPORT_PAGE_SIZE) {
    throw new Error('PUBLIC_DEV_EXPORT_PAGE_SIZE_INVALID');
  }
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_DEV_EXPORT_ROWS) {
    throw new Error('PUBLIC_DEV_EXPORT_ROW_LIMIT_INVALID');
  }

  const snapshot = {
    source_registry: [],
    news_items: [],
    hazard_events: [],
    cisa_kev_items: [],
  };
  let totalRows = 0;

  for (const [dataset, spec] of Object.entries(DATASETS)) {
    let offset = 0;
    while (true) {
      const rows = await fetchPage({
        ...credentials,
        publishableKey,
        ...spec,
        offset,
        pageSize,
        fetchImpl,
      });
      if (totalRows + rows.length > maxRows) {
        throw new Error('PUBLIC_DEV_EXPORT_ROW_LIMIT_EXCEEDED');
      }
      snapshot[dataset].push(...rows);
      totalRows += rows.length;
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
  }

  return {
    snapshot,
    report: {
      projectRef,
      datasets: {
        source_registry: snapshot.source_registry.length,
        news_items: snapshot.news_items.length,
        hazard_events: snapshot.hazard_events.length,
        cisa_kev_items: 0,
      },
      totalRows,
      cisaKev: 'omitted: the Dev RLS policy does not grant anon SELECT on cisa_kev_items',
      writesPerformed: false,
      roleUsed: 'publishable_or_anon_only',
    },
  };
}
