import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { readPublicDataset } from '@/lib/public-cache-reader.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_RESPONSE_BYTES = 256 * 1024;
const CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=60';

function response(payload: unknown, status: number, cacheable = false) {
  return NextResponse.json(payload, {
    status,
    headers: cacheable
      ? {
          'Cache-Control': CACHE_CONTROL,
          'Vercel-CDN-Cache-Control': CACHE_CONTROL,
        }
      : { 'Cache-Control': 'no-store' },
  });
}

async function resolveWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('PUBLIC_READ_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

function errorCode(error: unknown) {
  if (error instanceof Error && /^PUBLIC_READ_[A-Z0-9_]+$/.test(error.message)) {
    return error.message;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return 'PUBLIC_READ_TIMEOUT';
  }
  return 'PUBLIC_READ_UNAVAILABLE';
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const dataset = url.searchParams.get('dataset') ?? 'news';
  const rawLimit = url.searchParams.get('limit') ?? '8';
  const since = url.searchParams.get('since') ?? undefined;

  try {
    const result = await resolveWithin((async () => {
      const context = await getCloudflareContext({ async: true });
      const runtimeEnv = context.env as unknown as Record<string, unknown>;
      const binding = runtimeEnv.PUBLIC_DB as { prepare?: (sql: string) => unknown } | undefined;
      if (!binding || typeof binding.prepare !== 'function') {
        throw new Error('PUBLIC_READ_BINDING_UNAVAILABLE');
      }
      return readPublicDataset(binding as never, dataset, {
        limit: rawLimit,
        since,
      });
    })(), 2500);

    const payload = {
      status: result.rowCount > 0 ? 'ok' : 'empty',
      dataset: result.dataset,
      count: result.rowCount,
      limit: result.limit,
      since: result.since,
      data: result.rows,
      fetchedAtUtc: new Date().toISOString(),
    };
    const bodyBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
    if (bodyBytes > MAX_RESPONSE_BYTES) {
      return response({
        status: 'unavailable',
        code: 'PUBLIC_READ_RESPONSE_TOO_LARGE',
        dataset,
      }, 413);
    }

    return response(payload, 200, true);
  } catch (error) {
    return response({ status: 'unavailable', code: errorCode(error) }, 503);
  }
}
