import { normalizeNewsRefreshPayload } from './news-refresh-response.mjs';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseTime(value) {
  if (typeof value !== 'string') return NaN;
  return Date.parse(value);
}

function sourceIdentity(row, sourceById) {
  const metadata = isRecord(row?.metadata) ? row.metadata : {};
  const registry = typeof row?.source_id === 'string' ? sourceById.get(row.source_id) : null;
  return {
    metadata,
    sourceKey: typeof registry?.source_key === 'string'
      ? registry.source_key
      : typeof metadata.source_key === 'string' ? metadata.source_key : '',
  };
}

function sourceLabel(metadata, sourceKey) {
  if (typeof metadata.source_name === 'string' && metadata.source_name.trim()) {
    return metadata.source_name.trim().slice(0, 80);
  }
  if (sourceKey === 'who-disease-outbreak-news') return 'WHO Disease Outbreak News';
  if (sourceKey === 'nasa-cneos-fireballs') return 'NASA/JPL CNEOS Fireball Data API';
  if (metadata.provider === 'World Health Organization Disease Outbreak News') return 'WHO Disease Outbreak News';
  if (metadata.provider === 'NASA/JPL CNEOS Fireball Data API') return 'NASA/JPL CNEOS Fireball Data API';
  if (metadata.provider === 'BBC News RSS') return 'BBC News RSS';
  if (metadata.provider === 'GDELT DOC 2.0') return 'GDELT DOC 2.0';
  return 'Cached source feed';
}

/**
 * Build the public /api/news response from the already-ingested Supabase cache.
 * This function deliberately performs no provider requests and never invents
 * articles. The scheduled Edge Function remains the only refresh worker.
 */
export function buildCachedNewsRefreshPayload(newsRows, sourceRows = [], now = Date.now(), options = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(nowMs)) throw new TypeError('A valid observation clock is required');
  const safeNewsRows = Array.isArray(newsRows) ? newsRows : [];
  const safeSourceRows = Array.isArray(sourceRows) ? sourceRows : [];
  const sourceById = new Map(
    safeSourceRows
      .filter((row) => isRecord(row) && typeof row.id === 'string')
      .map((row) => [row.id, row]),
  );

  const articles = safeNewsRows.flatMap((row) => {
    if (!isRecord(row)) return [];
    const { metadata, sourceKey } = sourceIdentity(row, sourceById);
    if (
      typeof row.title !== 'string' ||
      typeof row.canonical_url !== 'string' ||
      typeof row.observed_at !== 'string'
    ) return [];
    return [{
      id: typeof row.external_id === 'string' ? row.external_id : row.canonical_url,
      category: row.category,
      title: row.title,
      summary: typeof row.summary === 'string' ? row.summary : null,
      url: row.canonical_url,
      publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
      observedAt: row.observed_at,
      language: typeof row.language_code === 'string' ? row.language_code : null,
      sourceCountry: typeof row.source_country === 'string' ? row.source_country : null,
      source: sourceLabel(metadata, sourceKey),
      provider: metadata.provider,
      sourceKey,
    }];
  });

  const gdelt = safeSourceRows.find((row) => isRecord(row) && row.source_key === 'gdelt-doc');
  const lastErrorAt = parseTime(gdelt?.last_error_at);
  const lastSuccessAt = parseTime(gdelt?.last_success_at);
  const gdeltHasRecentError = Number.isFinite(lastErrorAt) &&
    (!Number.isFinite(lastSuccessAt) || lastErrorAt > lastSuccessAt);
  const sourceDiagnosticsUnavailable = options?.sourceDiagnosticsUnavailable === true;
  const sourceError = sourceDiagnosticsUnavailable
    ? 'NEWS_SOURCE_STATUS_UNAVAILABLE'
    : gdeltHasRecentError &&
        typeof gdelt.last_error_code === 'string' &&
        /^[A-Za-z0-9_:-]{1,80}$/.test(gdelt.last_error_code)
      ? gdelt.last_error_code
      : null;

  const rssArticles = articles.filter((article) =>
    article.sourceKey === 'bbc-news-rss' ||
    article.provider === 'BBC News RSS' ||
    article.source.startsWith('BBC News') ||
    article.source.startsWith('Al Jazeera') ||
    article.source.startsWith('DW —') ||
    article.source.startsWith('The Guardian') ||
    article.source.startsWith('NPR —') ||
    article.source.startsWith('France 24 —')
  );
  const publisherNames = new Set(rssArticles.flatMap((article) => {
    if (article.source.startsWith('BBC News')) return ['BBC News'];
    if (article.source.startsWith('Al Jazeera')) return ['Al Jazeera'];
    if (article.source.startsWith('DW —')) return ['DW'];
    if (article.source.startsWith('The Guardian')) return ['The Guardian'];
    if (article.source.startsWith('NPR —')) return ['NPR'];
    if (article.source.startsWith('France 24 —')) return ['France 24'];
    if (article.provider === 'BBC News RSS') return ['BBC News'];
    return [];
  }));
  const fallbackProvider = gdeltHasRecentError
    ? publisherNames.size > 1
      ? 'Multi-publisher RSS'
      : publisherNames.has('BBC News') ? 'BBC News RSS' : null
    : null;

  // Cached RSS rows may coexist with a healthy GDELT refresh. Their presence
  // alone is not a current source failure. Missing source diagnostics, however,
  // must be surfaced as partial rather than falsely reporting a fully healthy
  // source state while still keeping the readable article cache available.
  const status = articles.length === 0 ? 'unavailable' : sourceError ? 'partial' : 'ok';

  return normalizeNewsRefreshPayload({
    fetchedAtUtc: new Date(nowMs).toISOString(),
    status,
    persistence: articles.length > 0 ? 'served_cache' : 'cache_empty',
    sourceError,
    sourceCauseCode: null,
    sourceHttpStatus: null,
    fallbackProvider,
    staleFallback: false,
    articles,
  }, nowMs);
}
