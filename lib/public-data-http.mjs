import { readPublicDataset } from './public-cache-reader.mjs';

const MAX_RESPONSE_BYTES = 256 * 1024;
const CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=60';

function jsonResponse(payload, status, cacheable = false) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheable ? CACHE_CONTROL : 'no-store',
    },
  });
}

function safeErrorCode(error) {
  if (error instanceof Error && /^PUBLIC_READ_[A-Z0-9_]+$/.test(error.message)) {
    return error.message;
  }
  return 'PUBLIC_READ_UNAVAILABLE';
}

export async function handlePublicDataRequest(request, database) {
  if (request.method !== 'GET') {
    return jsonResponse({ status: 'method_not_allowed' }, 405);
  }

  const url = new URL(request.url);
  const dataset = url.searchParams.get('dataset') ?? 'news';
  const limit = url.searchParams.get('limit') ?? '8';
  const since = url.searchParams.get('since') ?? undefined;

  try {
    const result = await readPublicDataset(database, dataset, { limit, since });
    const payload = {
      status: result.rowCount > 0 ? 'ok' : 'empty',
      dataset: result.dataset,
      count: result.rowCount,
      limit: result.limit,
      since: result.since,
      data: result.rows,
      fetchedAtUtc: new Date().toISOString(),
    };
    const body = JSON.stringify(payload);
    if (new TextEncoder().encode(body).byteLength > MAX_RESPONSE_BYTES) {
      return jsonResponse({
        status: 'unavailable',
        code: 'PUBLIC_READ_RESPONSE_TOO_LARGE',
        dataset,
      }, 413);
    }
    return jsonResponse(payload, 200, true);
  } catch (error) {
    const code = safeErrorCode(error);
    // Client errors are limited to explicit allowlist/query validation failures.
    // Missing tables, database outages and invalid D1 results are server availability
    // failures so a not-yet-migrated Production PUBLIC_DB never looks like bad input.
    const clientErrorCodes = new Set([
      'PUBLIC_READ_UNKNOWN_DATASET',
      'PUBLIC_READ_INVALID_LIMIT',
      'PUBLIC_READ_INVALID_SINCE',
    ]);
    const status = clientErrorCodes.has(code) ? 400 : 503;
    return jsonResponse({ status: 'unavailable', code }, status);
  }
}
