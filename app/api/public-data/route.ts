import { NextResponse } from 'next/server';
import { normalizePublicDataUpstreamClientError } from '@/lib/public-data-proxy-errors.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PUBLIC_WORKER_ORIGIN = 'https://foresight-paths-m.kamelkadah910.workers.dev';
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_CLIENT_ERROR_BYTES = 8 * 1024;
const CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=60';

function unavailable(status = 503) {
  return NextResponse.json(
    { status: 'unavailable', code: 'PUBLIC_READ_UPSTREAM_UNAVAILABLE' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const expectedDataset = incoming.searchParams.get('dataset') ?? 'news';
  const target = new URL('/api/public-data', PUBLIC_WORKER_ORIGIN);
  for (const key of ['dataset', 'limit', 'since']) {
    const value = incoming.searchParams.get(key);
    if (value !== null) target.searchParams.set(key, value);
  }

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok) {
      if (upstream.status === 400) {
        const errorRaw = await upstream.text();
        if (new TextEncoder().encode(errorRaw).byteLength <= MAX_CLIENT_ERROR_BYTES) {
          try {
            const errorPayload: unknown = JSON.parse(errorRaw);
            const clientError = normalizePublicDataUpstreamClientError(
              upstream.status,
              errorPayload,
              expectedDataset,
            );
            if (clientError) {
              return NextResponse.json(clientError.body, {
                status: clientError.status,
                headers: { 'Cache-Control': 'no-store' },
              });
            }
          } catch {
            // An invalid upstream error body is treated as an unavailable service.
          }
        }
      }
      return unavailable(upstream.status === 413 ? 413 : 503);
    }

    const raw = await upstream.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
      return unavailable(502);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return unavailable(502);
    }
    const data = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as { data?: unknown; count?: unknown; dataset?: unknown; status?: unknown }).data
      : undefined;
    const count = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as { count?: unknown }).count
      : undefined;
    if (
      !payload || typeof payload !== 'object' || Array.isArray(payload) ||
      !['ok', 'empty'].includes(String((payload as { status?: unknown }).status)) ||
      (payload as { dataset?: unknown }).dataset !== expectedDataset ||
      !Array.isArray(data) ||
      typeof count !== 'number' || !Number.isInteger(count) || count !== data.length
    ) {
      return unavailable(502);
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': CACHE_CONTROL,
        'Vercel-CDN-Cache-Control': CACHE_CONTROL,
      },
    });
  } catch {
    return unavailable();
  }
}
