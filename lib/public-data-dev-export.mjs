export const APPROVED_DEV_PROJECT_REF = 'mlrbbnjoczpfmbgewgrm';
export const MAX_DEV_EXPORT_ROWS = 25_000;
export const DEV_EXPORT_PAGE_SIZE = 500;

const CISA_KEV_JSON_URL = 'https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json';
const CISA_KEV_ATTRIBUTION_URL = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog';

export async function fetchCisaKevCatalog({ fetchImpl = fetch, nowMs = Date.now() } = {}) {
  const response = await fetchImpl(CISA_KEV_JSON_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('PUBLIC_CISA_KEV_HTTP_' + response.status);
  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > 20 * 1024 * 1024) {
    throw new Error('PUBLIC_CISA_KEV_FILE_TOO_LARGE');
  }
  let catalog;
  try { catalog = JSON.parse(raw); } catch { throw new Error('PUBLIC_CISA_KEV_INVALID_JSON'); }
  if (
    !catalog || typeof catalog !== 'object' || Array.isArray(catalog) ||
    typeof catalog.catalogVersion !== 'string' || !catalog.catalogVersion.trim() ||
    typeof catalog.dateReleased !== 'string' || !Number.isFinite(Date.parse(catalog.dateReleased)) ||
    !Number.isInteger(catalog.count) ||
    !Array.isArray(catalog.vulnerabilities) ||
    catalog.count !== catalog.vulnerabilities.length ||
    catalog.count > MAX_DEV_EXPORT_ROWS
  ) {
    throw new Error('PUBLIC_CISA_KEV_INVALID_CATALOG');
  }

  const observedAt = new Date(nowMs).toISOString();
  const updatedAt = new Date(Date.parse(catalog.dateReleased)).toISOString();
  const source = {
    id: 'cisa-kev-public',
    source_key: 'cisa-kev',
    display_name: 'CISA Known Exploited Vulnerabilities Catalog',
    source_type: 'government_catalog',
    endpoint_host: 'raw.githubusercontent.com',
    attribution_url: CISA_KEV_ATTRIBUTION_URL,
    enabled: true,
    coverage_note: 'Official CISA KEV catalog; JSON mirror maintained by cisagov/kev-data (CC0 data license).',
    last_checked_at: observedAt,
    last_success_at: observedAt,
    last_error_at: null,
    last_error_code: null,
    metadata: {
      repository: 'cisagov/kev-data',
      file: 'known_exploited_vulnerabilities.json',
      catalog_version: catalog.catalogVersion,
      catalog_date_released: updatedAt,
    },
    created_at: observedAt,
    updated_at: observedAt,
  };

  const vulnerabilities = catalog.vulnerabilities.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('PUBLIC_CISA_KEV_INVALID_ITEM');
    }
    const cwes = item.cwes === undefined ? [] : item.cwes;
    if (
      !Array.isArray(cwes) ||
      !cwes.every(cwe => typeof cwe === 'string' && /^CWE-[0-9]+$/.test(cwe))
    ) {
      throw new Error('PUBLIC_CISA_KEV_INVALID_ITEM');
    }
    return {
      cve_id: item.cveID,
      vendor_project: item.vendorProject,
      product: item.product,
      vulnerability_name: item.vulnerabilityName,
      date_added: item.dateAdded,
      short_description: item.shortDescription,
      required_action: item.requiredAction,
      due_date: item.dueDate,
      known_ransomware_campaign_use: item.knownRansomwareCampaignUse ?? null,
      forensic_triage: item.forensicTriage ?? null,
      cwes,
      catalog_version: catalog.catalogVersion,
      catalog_date_released: updatedAt,
      source_url: CISA_KEV_ATTRIBUTION_URL,
      observed_at: observedAt,
      updated_at: updatedAt,
      source_key: 'cisa-kev',
    };
  });
  return {
    source,
    vulnerabilities,
    report: {
      catalogVersion: catalog.catalogVersion,
      dateReleased: updatedAt,
      catalogCount: catalog.count,
      fetchedCount: vulnerabilities.length,
      sourceUrl: CISA_KEV_JSON_URL,
      fetchedAtUtc: observedAt,
    },
  };
}

const DATASETS = Object.freeze({
  source_registry: {
    table: 'source_registry',
    select: [
      'id','source_key','display_name','source_type','endpoint_host',
      'attribution_url','enabled','coverage_note','last_checked_at',
      'last_success_at','last_error_at','last_error_code','metadata',
      'created_at','updated_at',
    ].join(','),
    // Keep Testnet Horizon observations out of the Mainnet public source registry.
    filter: 'source_key=not.eq.pi-testnet-horizon',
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

function isPublicKey(key) {
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload?.role === 'anon';
  } catch {
    return false;
  }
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
    !isPublicKey(publishableKey)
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
  cisaFetchImpl = fetch,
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
      // Defense in depth: even if a proxy/mock/upstream ignores the PostgREST
      // filter, never copy the Testnet Horizon source into Mainnet public data.
      const exportRows = dataset === 'source_registry'
        ? rows.filter(row => row?.source_key !== 'pi-testnet-horizon')
        : rows;
      if (totalRows + exportRows.length > maxRows) {
        throw new Error('PUBLIC_DEV_EXPORT_ROW_LIMIT_EXCEEDED');
      }
      snapshot[dataset].push(...exportRows);
      totalRows += exportRows.length;
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
  }

  const cisa = await fetchCisaKevCatalog({ fetchImpl: cisaFetchImpl });
  const existingCisaSourceIndex = snapshot.source_registry.findIndex(row => row.source_key === 'cisa-kev');
  if (existingCisaSourceIndex >= 0) {
    snapshot.source_registry[existingCisaSourceIndex] = cisa.source;
  } else {
    snapshot.source_registry.push(cisa.source);
    totalRows += 1;
  }
  if (totalRows + cisa.vulnerabilities.length > maxRows) {
    throw new Error('PUBLIC_DEV_EXPORT_ROW_LIMIT_EXCEEDED');
  }
  snapshot.cisa_kev_items = cisa.vulnerabilities;
  totalRows += cisa.vulnerabilities.length;

  return {
    snapshot,
    report: {
      projectRef,
      datasets: {
        source_registry: snapshot.source_registry.length,
        news_items: snapshot.news_items.length,
        hazard_events: snapshot.hazard_events.length,
        cisa_kev_items: snapshot.cisa_kev_items.length,
      },
      totalRows,
      cisaKev: cisa.report,
      writesPerformed: false,
      roleUsed: 'publishable_or_anon_only_plus_public_cisa_catalog',
    },
  };
}
