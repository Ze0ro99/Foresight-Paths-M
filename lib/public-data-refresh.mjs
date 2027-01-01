import {
  mapPublicCisaKevItem,
  mapPublicHazardEvent,
  mapPublicNewsItem,
  mapPublicSourceRegistryRow,
} from './public-data-contract.mjs';
import { fetchCisaKevCatalog } from './public-data-dev-export.mjs';
import { normalizeRssArticles } from '../supabase/functions/news-refresh/workbench.mjs';
import {
  normalizeUsgsFeatures,
  normalizeEonetEvents,
  toUsgsHazardPersistenceRows,
  toEonetHazardPersistenceRows,
} from '../supabase/functions/hazard-refresh/global-sense-normalization.mjs';

const NEWS_SOURCE = Object.freeze({
  id: 'd3b18f06-5935-495a-9c3b-b5b15471427f',
  source_key: 'bbc-news-rss',
  display_name: 'Multi-publisher RSS fallback',
  source_type: 'news',
  endpoint_host: 'multiple-public-rss',
  attribution_url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  coverage_note: 'Bounded multi-publisher RSS discovery. Publisher attribution and publication timestamps are preserved; publisher count is not proof of independent corroboration.',
  metadata: {
    provider: 'Multi-publisher RSS',
    timestamp_kind: 'publisher_publication',
    classification: 'title_keyword_rules',
  },
});
const USGS_SOURCE = Object.freeze({
  id: '27350428-36b0-4d31-b5c4-82a8b99316a4',
  source_key: 'usgs-earthquakes',
  display_name: 'USGS Earthquake Hazards',
  source_type: 'hazard',
  endpoint_host: 'earthquake.usgs.gov',
  attribution_url: 'https://earthquake.usgs.gov/',
  coverage_note: 'USGS earthquake feed. Coverage depends on seismic reporting and feed availability.',
  metadata: { provider: 'USGS', feed: '4.5_week.geojson' },
});
const EONET_SOURCE = Object.freeze({
  id: 'a78fd0d0-4ac2-4e96-aba9-f08bb5beac7f',
  source_key: 'nasa-eonet',
  display_name: 'NASA EONET',
  source_type: 'hazard',
  endpoint_host: 'eonet.gsfc.nasa.gov',
  attribution_url: 'https://eonet.gsfc.nasa.gov/',
  coverage_note: 'NASA EONET curated open Earth-observation events. Not every local hazard is represented; only events with valid dated coordinates are published.',
  metadata: { provider: 'NASA EONET', feed: 'open events' },
});
const CISA_SOURCE = Object.freeze({
  id: 'cisa-kev-public',
  source_key: 'cisa-kev',
  display_name: 'CISA Known Exploited Vulnerabilities Catalog',
  source_type: 'government_catalog',
  endpoint_host: 'raw.githubusercontent.com',
  attribution_url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  coverage_note: 'CISA Known Exploited Vulnerabilities catalog; JSON mirror maintained by cisagov/kev-data (CC0 data license).',
  metadata: { provider: 'CISA KEV', repository: 'cisagov/kev-data' },
});

const RSS_FEEDS = Object.freeze([
  { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', name: 'BBC News — World' },
  { url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', name: 'BBC News — Technology' },
  { url: 'https://www.aljazeera.com/xml/rss/all.xml', name: 'Al Jazeera — World' },
  { url: 'https://rss.dw.com/rdf/rss-en-all', name: 'DW — English' },
  { url: 'https://www.theguardian.com/world/rss', name: 'The Guardian — World' },
  { url: 'https://feeds.npr.org/1001/rss.xml', name: 'NPR — News' },
]);
const USGS_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson';
const EONET_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?limit=50&status=open';
// A 429 is a source-local rate-limit signal. Back off one scheduled cycle
// without changing the last successful observation or blocking other feeds.
const EONET_429_BACKOFF_MS = 60 * 60 * 1000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_NEWS_ROWS = 100;
const MAX_D1_BATCH_ROWS = 49;

const DATASETS = Object.freeze({
  source_registry: {
    table: 'public_source_registry',
    columns: [
      'source_key','source_id','display_name','source_type','endpoint_host',
      'attribution_url','enabled','coverage_note','last_checked_at',
      'last_success_at','last_error_at','last_error_code','metadata_json',
      'created_at','updated_at','provenance_sha256','freshness_state','imported_at',
    ],
    conflict: ['source_key'],
  },
  news_items: {
    table: 'public_news_items',
    columns: [
      'id','source_id','source_key','external_id','category','title','summary',
      'canonical_url','source_domain','language_code','source_country','published_at',
      'observed_at','fetched_at','content_hash','evidence_class','metadata_json',
      'provenance_sha256','freshness_state','imported_at',
    ],
    conflict: ['source_key','external_id'],
  },
  hazard_events: {
    table: 'public_hazard_events',
    columns: [
      'id','source_id','source_key','external_id','hazard_type','title','description',
      'severity_label','magnitude','latitude','longitude','location_label','occurred_at',
      'observed_at','source_url','status','properties_json','provenance_sha256',
      'freshness_state','imported_at',
    ],
    conflict: ['source_key','external_id'],
  },
  cisa_kev_items: {
    table: 'public_cisa_kev_items',
    columns: [
      'cve_id','source_key','vendor_project','product','vulnerability_name','date_added',
      'short_description','required_action','due_date','known_ransomware_campaign_use',
      'forensic_triage','cwes_json','catalog_version','catalog_date_released','source_url',
      'observed_at','updated_at','provenance_sha256','freshness_state','imported_at',
    ],
    conflict: ['cve_id'],
  },
});

function parseMetadata(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function safeCode(error, fallback) {
  const message = error instanceof Error ? error.message : '';
  return /^[A-Z0-9_:-]{1,80}$/.test(message) ? message : fallback;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function stableId(prefix, value) {
  return prefix + '-' + (await sha256(value)).slice(0, 40);
}

async function readTextBounded(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    try { await response.body?.cancel(); } catch {}
    throw new Error('PUBLIC_REFRESH_RESPONSE_TOO_LARGE');
  }
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new Error('PUBLIC_REFRESH_RESPONSE_TOO_LARGE');
  }
  return text;
}

async function fetchText(fetchImpl, url, accept, timeoutMs, maxBytes) {
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: accept },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error('PUBLIC_REFRESH_HTTP_' + response.status);
  return await readTextBounded(response, maxBytes);
}

async function fetchJson(fetchImpl, url, accept, timeoutMs, maxBytes) {
  const raw = await fetchText(fetchImpl, url, accept, timeoutMs, maxBytes);
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('PUBLIC_REFRESH_INVALID_JSON');
  }
}

async function fetchRssArticles(fetchImpl, nowMs) {
  const results = await Promise.allSettled(RSS_FEEDS.map(async feed => {
    const xml = await fetchText(
      fetchImpl,
      feed.url,
      'application/rss+xml, application/xml, text/xml;q=0.9',
      6000,
      1_000_000,
    );
    return normalizeRssArticles(xml, nowMs, feed.name, null)
      .filter(article => {
        try { return new URL(article.url).protocol === 'https:'; } catch { return false; }
      });
  }));
  const successfulFeeds = results.filter(result => result.status === 'fulfilled').length;
  if (successfulFeeds === 0) {
    const rejected = results.find(result => result.status === 'rejected');
    throw rejected?.reason instanceof Error
      ? new Error('RSS_ALL_FEEDS_UNAVAILABLE')
      : new Error('RSS_ALL_FEEDS_UNAVAILABLE');
  }
  const unique = new Map();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const article of result.value) {
      const previous = unique.get(article.url);
      if (!previous || Date.parse(article.publishedAt) > Date.parse(previous.publishedAt)) {
        unique.set(article.url, article);
      }
    }
  }
  const articles = [...unique.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, MAX_NEWS_ROWS);
  return {
    articles,
    successfulFeeds,
    attemptedFeeds: RSS_FEEDS.length,
    partial: successfulFeeds !== RSS_FEEDS.length,
  };
}

function existingSourceMap(rows) {
  return new Map((Array.isArray(rows) ? rows : []).map(row => [row.source_key, row]));
}

function makeSourceRaw(definition, previous, now, result) {
  const oldMetadata = parseMetadata(previous?.metadata_json);
  const metadata = { ...oldMetadata, ...(definition.metadata || {}), ...(result.metadata || {}) };
  if (result.clearRateLimitCooldown) delete metadata.rate_limit_cooldown_until;
  return {
    id: definition.id,
    source_key: definition.source_key,
    display_name: definition.display_name,
    source_type: definition.source_type,
    endpoint_host: definition.endpoint_host,
    attribution_url: definition.attribution_url,
    enabled: true,
    coverage_note: definition.coverage_note,
    last_checked_at: now,
    last_success_at: result.success ? now : (previous?.last_success_at || null),
    last_error_at: result.preservePreviousError
      ? (previous?.last_error_at || null)
      : result.errorCode ? now : null,
    last_error_code: result.preservePreviousError
      ? (previous?.last_error_code || null)
      : result.errorCode || null,
    metadata,
    created_at: previous?.created_at || now,
    updated_at: now,
  };
}

async function mapSource(definition, previous, now, result) {
  const raw = makeSourceRaw(definition, previous, now, result);
  const mapped = await mapPublicSourceRegistryRow(raw, { nowMs: Date.parse(now) });
  return { ...mapped, imported_at: now };
}

async function mapNewsRows(articles, now) {
  const rows = [];
  for (const article of articles) {
    const externalId = article.url;
    const raw = {
      id: await stableId('news', externalId),
      source_id: NEWS_SOURCE.id,
      external_id: externalId,
      category: article.category || 'other',
      title: article.title,
      summary: article.summary || null,
      canonical_url: article.url,
      source_domain: article.sourceDomain,
      language_code: article.language || 'en',
      source_country: article.sourceCountry || null,
      published_at: article.publishedAt,
      observed_at: article.observedAt,
      fetched_at: now,
      content_hash: null,
      evidence_class: 'unverified',
      metadata: {
        provider: 'Multi-publisher RSS',
        source_name: article.source || 'Publisher RSS',
        timestamp_kind: 'publisher_publication',
        classification: 'title_keyword_rules',
      },
    };
    const mapped = await mapPublicNewsItem(raw, NEWS_SOURCE.source_key, { nowMs: Date.parse(now) });
    rows.push({ ...mapped, imported_at: now });
  }
  return rows;
}

async function mapHazardRows(source, persistenceRows, now) {
  const rows = [];
  for (const row of persistenceRows) {
    if (!row || typeof row !== 'object') continue;
    const sourceId = source.id;
    const raw = {
      id: await stableId('hazard', source.source_key + ':' + row.external_id),
      source_id: sourceId,
      external_id: row.external_id,
      hazard_type: row.hazard_type || 'other',
      title: row.title,
      description: row.description || null,
      severity_label: row.severity_label || null,
      magnitude: row.magnitude ?? null,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      location_label: row.location_label || null,
      occurred_at: row.occurred_at || null,
      observed_at: now,
      source_url: row.source_url,
      status: row.status || 'active',
      properties: row.properties || {},
    };
    const mapped = await mapPublicHazardEvent(raw, source.source_key, { nowMs: Date.parse(now) });
    rows.push({ ...mapped, imported_at: now });
  }
  return rows;
}

async function mapKevRows(vulnerabilities, now) {
  const rows = [];
  for (const item of vulnerabilities) {
    const mapped = await mapPublicCisaKevItem(item, CISA_SOURCE.source_key, { nowMs: Date.parse(now) });
    rows.push({ ...mapped, imported_at: now });
  }
  return rows;
}

async function prepareNews(fetchImpl, nowMs, now) {
  try {
    const result = await fetchRssArticles(fetchImpl, nowMs);
    return {
      source: NEWS_SOURCE,
      sourceResult: {
        success: true,
        errorCode: result.partial ? 'RSS_PARTIAL_FEEDS' : null,
        metadata: {
          successful_feeds: result.successfulFeeds,
          attempted_feeds: result.attemptedFeeds,
          last_batch_articles: result.articles.length,
        },
      },
      rows: await mapNewsRows(result.articles, now),
      status: result.partial ? 'partial' : 'healthy',
    };
  } catch (error) {
    return {
      source: NEWS_SOURCE,
      sourceResult: { success: false, errorCode: safeCode(error, 'RSS_REFRESH_FAILED') },
      rows: [],
      status: 'unavailable',
    };
  }
}

async function prepareUsgs(fetchImpl, nowMs, now) {
  try {
    const payload = await fetchJson(fetchImpl, USGS_URL, 'application/geo+json, application/json', 8000, 2_000_000);
    if (!Array.isArray(payload?.features)) throw new Error('USGS_INVALID_FEATURE_COLLECTION');
    const features = normalizeUsgsFeatures(payload.features, nowMs, 24);
    const signals = features.map(feature => ({
      id: 'usgs-' + String(feature.id),
      source: 'USGS_Seismic',
      category: 'seismic',
      title: feature.title || 'Earthquake',
      locationName: feature.place,
      lat: feature.lat,
      lng: feature.lng,
      magnitudeOrSeverity: Number(feature.magnitude.toFixed(1)),
      severityLabel: 'M' + Number(feature.magnitude.toFixed(1)),
      publishedAtIso: feature.observedAt,
      url: feature.url,
    }));
    const persistence = toUsgsHazardPersistenceRows(signals, now);
    return {
      source: USGS_SOURCE,
      sourceResult: { success: true, metadata: { last_batch_events: persistence.length } },
      rows: await mapHazardRows(USGS_SOURCE, persistence, now),
      status: 'healthy',
    };
  } catch (error) {
    return {
      source: USGS_SOURCE,
      sourceResult: { success: false, errorCode: safeCode(error, 'USGS_REFRESH_FAILED') },
      rows: [],
      status: 'unavailable',
    };
  }
}

async function prepareEonet(fetchImpl, nowMs, now, previous) {
  const previousErrorAtMs = typeof previous?.last_error_at === 'string'
    ? Date.parse(previous.last_error_at)
    : Number.NaN;
  const isRecentRateLimit = previous?.last_error_code === 'PUBLIC_REFRESH_HTTP_429' &&
    Number.isFinite(previousErrorAtMs) &&
    nowMs >= previousErrorAtMs &&
    nowMs - previousErrorAtMs < EONET_429_BACKOFF_MS;
  if (isRecentRateLimit) {
    return {
      source: EONET_SOURCE,
      sourceResult: {
        success: false,
        errorCode: 'PUBLIC_REFRESH_HTTP_429',
        preservePreviousError: true,
        metadata: {
          rate_limit_cooldown_until: new Date(previousErrorAtMs + EONET_429_BACKOFF_MS).toISOString(),
        },
      },
      rows: [],
      status: 'cooldown',
    };
  }

  try {
    const payload = await fetchJson(fetchImpl, EONET_URL, 'application/json', 8000, 2_000_000);
    const events = normalizeEonetEvents(payload?.events, nowMs, 20);
    const signals = events.map(event => ({
      id: 'eonet-' + String(event.id),
      source: 'NASA_EONET',
      category: 'natural_hazard',
      title: event.title,
      locationName: String(event.categoryTitle || 'Natural hazard') + ' event geometry',
      lat: event.lat,
      lng: event.lng,
      magnitudeOrSeverity: 0,
      severityLabel: 'Unrated (NASA EONET)',
      publishedAtIso: event.observedAt,
      url: event.url,
    }));
    const persistence = toEonetHazardPersistenceRows(signals, now);
    return {
      source: EONET_SOURCE,
      sourceResult: {
        success: true,
        clearRateLimitCooldown: true,
        metadata: { last_batch_events: persistence.length },
      },
      rows: await mapHazardRows(EONET_SOURCE, persistence, now),
      status: 'healthy',
    };
  } catch (error) {
    return {
      source: EONET_SOURCE,
      sourceResult: {
        success: false,
        clearRateLimitCooldown: true,
        errorCode: safeCode(error, 'EONET_REFRESH_FAILED'),
      },
      rows: [],
      status: 'unavailable',
    };
  }
}

async function prepareKev(fetchImpl, nowMs, now, previous, existingKevCount) {
  try {
    const catalog = await fetchCisaKevCatalog({ fetchImpl, nowMs });
    const previousMetadata = parseMetadata(previous?.metadata_json);
    const sameVersion = previousMetadata.catalog_version === catalog.report.catalogVersion;
    const sameCount = Number(existingKevCount) === catalog.report.catalogCount;
    const unchanged = sameVersion && sameCount;
    return {
      source: CISA_SOURCE,
      sourceResult: {
        success: true,
        metadata: {
          ...catalog.source.metadata,
          catalog_version: catalog.report.catalogVersion,
          catalog_date_released: catalog.report.dateReleased,
          catalog_count: catalog.report.catalogCount,
          validated_count: catalog.report.fetchedCount,
        },
      },
      rows: unchanged ? [] : await mapKevRows(catalog.vulnerabilities, now),
      status: unchanged ? 'unchanged' : 'healthy',
      catalogVersion: catalog.report.catalogVersion,
      catalogCount: catalog.report.catalogCount,
    };
  } catch (error) {
    return {
      source: CISA_SOURCE,
      sourceResult: { success: false, errorCode: safeCode(error, 'CISA_REFRESH_FAILED') },
      rows: [],
      status: 'unavailable',
    };
  }
}

export async function buildPublicCacheRefreshPlan({
  fetchImpl = fetch,
  nowMs = Date.now(),
  existingSources = [],
  existingKevCount = 0,
} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required');
  if (!Number.isFinite(nowMs)) throw new TypeError('A valid observation clock is required');
  const now = new Date(nowMs).toISOString();
  const previous = existingSourceMap(existingSources);

  const [news, usgs, eonet, kev] = await Promise.all([
    prepareNews(fetchImpl, nowMs, now),
    prepareUsgs(fetchImpl, nowMs, now),
    prepareEonet(fetchImpl, nowMs, now, previous.get(EONET_SOURCE.source_key)),
    prepareKev(fetchImpl, nowMs, now, previous.get(CISA_SOURCE.source_key), existingKevCount),
  ]);

  const prepared = [news, usgs, eonet, kev];
  const sourceRows = [];
  for (const item of prepared) {
    const old = previous.get(item.source.source_key);
    const result = item.sourceResult;
    const mapped = await mapSource(item.source, old, now, result);
    sourceRows.push(mapped);
  }

  return {
    createdAt: now,
    sourceRows,
    datasets: {
      news_items: news.rows,
      hazard_events: [...usgs.rows, ...eonet.rows],
      cisa_kev_items: kev.rows,
    },
    sourceStatuses: {
      [NEWS_SOURCE.source_key]: { status: news.status, rowCount: news.rows.length },
      [USGS_SOURCE.source_key]: { status: usgs.status, rowCount: usgs.rows.length },
      [EONET_SOURCE.source_key]: { status: eonet.status, rowCount: eonet.rows.length },
      [CISA_SOURCE.source_key]: { status: kev.status, rowCount: kev.rows.length, catalogVersion: kev.catalogVersion || null },
    },
  };
}

function buildUpsertStatement(database, dataset, row) {
  const definition = DATASETS[dataset];
  const values = definition.columns.map(column => row[column] ?? null);
  const placeholders = definition.columns.map(() => '?').join(', ');
  const conflict = definition.conflict.join(', ');
  const updates = definition.columns
    .filter(column => !definition.conflict.includes(column))
    .map(column => column + ' = excluded.' + column)
    .join(', ');
  const sql = 'INSERT INTO ' + definition.table + ' (' + definition.columns.join(', ') + ') VALUES (' +
    placeholders + ') ON CONFLICT (' + conflict + ') DO UPDATE SET ' + updates;
  return database.prepare(sql).bind(...values);
}

async function checkBatchResult(results) {
  if (!Array.isArray(results) || results.some(result => result?.success === false)) {
    throw new Error('PUBLIC_REFRESH_D1_BATCH_FAILED');
  }
}

async function writeDataset(database, dataset, rows, scheduledTime, now) {
  const hashSource = rows.map(row => row.provenance_sha256).sort().join('\n') || dataset + ':' + now;
  const snapshotHash = await sha256(hashSource);
  const runId = 'cron-' + dataset + '-' + String(scheduledTime);
  const started = database.prepare(
    'INSERT INTO public_data_import_runs (run_id,dataset_key,source_snapshot_sha256,requested_rows,written_rows,skipped_rows,status,error_code,started_at,completed_at) ' +
    "VALUES (?,?,?,?,0,0,'started',NULL,?,NULL) ON CONFLICT(run_id) DO UPDATE SET source_snapshot_sha256=excluded.source_snapshot_sha256,requested_rows=excluded.requested_rows,written_rows=0,skipped_rows=0,status='started',error_code=NULL,started_at=excluded.started_at,completed_at=NULL",
  ).bind(runId, dataset, snapshotHash, rows.length, now);
  const startResult = await started.run();
  if (startResult?.success === false) throw new Error('PUBLIC_REFRESH_MANIFEST_START_FAILED');

  let written = 0;
  try {
    for (let offset = 0; offset < rows.length; offset += MAX_D1_BATCH_ROWS) {
      const chunk = rows.slice(offset, offset + MAX_D1_BATCH_ROWS);
      written += chunk.length;
      const completed = written === rows.length;
      const statements = chunk.map(row => buildUpsertStatement(database, dataset, row));
      statements.push(database.prepare(
        'UPDATE public_data_import_runs SET written_rows=?, skipped_rows=0, status=?, error_code=NULL, completed_at=? WHERE run_id=?',
      ).bind(written, completed ? 'completed' : 'partial', completed ? now : null, runId));
      await checkBatchResult(await database.batch(statements));
    }
    if (rows.length === 0) {
      const finish = await database.prepare(
        "UPDATE public_data_import_runs SET written_rows=0, skipped_rows=0, status='completed', error_code=NULL, completed_at=? WHERE run_id=?",
      ).bind(now, runId).run();
      if (finish?.success === false) throw new Error('PUBLIC_REFRESH_MANIFEST_COMPLETE_FAILED');
    }
    return { runId, requestedRows: rows.length, writtenRows: written, status: 'completed', sourceSnapshotSha256: snapshotHash };
  } catch (error) {
    const code = safeCode(error, 'PUBLIC_REFRESH_D1_WRITE_FAILED');
    try {
      await database.prepare(
        "UPDATE public_data_import_runs SET status='failed', error_code=?, completed_at=? WHERE run_id=?",
      ).bind(code, now, runId).run();
    } catch {}
    throw error;
  }
}

export async function applyPublicCacheRefreshPlan(database, plan, {
  scheduledTime = Date.now(),
  now = new Date().toISOString(),
} = {}) {
  if (!database || typeof database.prepare !== 'function' || typeof database.batch !== 'function') {
    throw new TypeError('A D1 PUBLIC_DB binding is required');
  }
  if (!plan || !Array.isArray(plan.sourceRows) || !plan.datasets) {
    throw new TypeError('A validated public-cache refresh plan is required');
  }
  const reports = {};
  reports.source_registry = await writeDataset(database, 'source_registry', plan.sourceRows, scheduledTime, now);
  reports.news_items = await writeDataset(database, 'news_items', plan.datasets.news_items || [], scheduledTime, now);
  reports.hazard_events = await writeDataset(database, 'hazard_events', plan.datasets.hazard_events || [], scheduledTime, now);
  reports.cisa_kev_items = await writeDataset(database, 'cisa_kev_items', plan.datasets.cisa_kev_items || [], scheduledTime, now);
  return { status: 'completed', reports, sourceStatuses: plan.sourceStatuses };
}

export async function refreshPublicCache(database, {
  fetchImpl = fetch,
  scheduledTime = Date.now(),
  nowMs = Date.now(),
} = {}) {
  if (!database) {
    console.warn('[scheduled-public-cache-refresh] skipped: PUBLIC_DB binding unavailable');
    return { status: 'skipped', reason: 'PUBLIC_DB_BINDING_UNAVAILABLE' };
  }
  try {
    const existing = await database.prepare('SELECT * FROM public_source_registry').all();
    const existingSources = Array.isArray(existing?.results) ? existing.results : [];
    const kevCountRow = await database.prepare('SELECT COUNT(*) AS row_count FROM public_cisa_kev_items').first();
    const plan = await buildPublicCacheRefreshPlan({
      fetchImpl,
      nowMs,
      existingSources,
      existingKevCount: Number(kevCountRow?.row_count || 0),
    });
    const result = await applyPublicCacheRefreshPlan(database, plan, {
      scheduledTime,
      now: new Date(nowMs).toISOString(),
    });
    console.log('[scheduled-public-cache-refresh] completed', {
      status: result.status,
      sources: result.sourceStatuses,
      datasets: Object.fromEntries(Object.entries(result.reports).map(([name, report]) => [
        name, { requested: report.requestedRows, written: report.writtenRows, status: report.status },
      ])),
      scheduledTime,
    });
    return result;
  } catch (error) {
    console.error('[scheduled-public-cache-refresh] failed', {
      errorCode: safeCode(error, 'PUBLIC_REFRESH_FAILED'),
      errorName: error instanceof Error ? error.name : 'UnknownError',
      scheduledTime,
    });
    return { status: 'failed', errorCode: safeCode(error, 'PUBLIC_REFRESH_FAILED') };
  }
}
