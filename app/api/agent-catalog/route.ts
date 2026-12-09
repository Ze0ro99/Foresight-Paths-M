import { NextRequest, NextResponse } from 'next/server';

const KINDS = new Set(['smart_contract_agent', 'smart_contract', 'ai_agent']);
const SELECT = 'id,catalog_key,catalog_kind,ordinal,category,title,description,use_cases,estimated_compute_units,compute_tier,pricing_status,price_pfos,testnet_enabled,mainnet_enabled';
const CATALOG_CACHE_SECONDS = 60;
const CATALOG_STALE_SECONDS = 300;

export async function GET(request: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || key.length < 20) {
    return NextResponse.json({ ok: false, error: 'The catalogue data service is not configured.' }, { status: 503 });
  }

  const params = request.nextUrl.searchParams;
  const kind = params.get('kind') || '';
  const query = (params.get('q') || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
  const limit = Math.min(50, Math.max(1, Number.parseInt(params.get('limit') || '20', 10) || 20));
  const offset = Math.min(30000, Math.max(0, Number.parseInt(params.get('offset') || '0', 10) || 0));
  if (kind && !KINDS.has(kind)) return NextResponse.json({ ok: false, error: 'Invalid catalogue kind.' }, { status: 400 });

  const url = new URL('/rest/v1/agent_catalog_templates', base);
  url.searchParams.set('select', SELECT);
  url.searchParams.set('catalog_status', 'eq.available_draft');
  url.searchParams.set('order', 'estimated_compute_units.asc,ordinal.asc');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  if (kind) url.searchParams.set('catalog_kind', 'eq.' + kind);
  if (query) url.searchParams.set('title', 'ilike.*' + query.replace(/[,*()]/g, ' ') + '*');

  try {
    const response = await fetch(url, {
      headers: {
        apikey: key,
        Accept: 'application/json',
        Prefer: 'count=exact',
      },
      // Catalogue templates are public, immutable draft blueprints. Cache each
      // bounded query independently so repeated page loads do not re-scan the
      // 30k-row source table. The cache key includes the full PostgREST URL.
      next: { revalidate: CATALOG_CACHE_SECONDS, tags: ['agent-catalog'] },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return NextResponse.json({ ok: false, error: 'The catalogue could not be loaded.' }, { status: 503 });
    const rows = await response.json();
    if (!Array.isArray(rows)) return NextResponse.json({ ok: false, error: 'The catalogue returned an invalid response.' }, { status: 502 });
    const contentRange = response.headers.get('content-range') || '';
    const total = Number(contentRange.split('/')[1]);
    const cacheControl = `public, max-age=0, s-maxage=${CATALOG_CACHE_SECONDS}, stale-while-revalidate=${CATALOG_STALE_SECONDS}`;
    return NextResponse.json({
      ok: true,
      items: rows,
      total: Number.isFinite(total) ? total : null,
      limit,
      offset,
      nextOffset: rows.length === limit ? offset + limit : null,
      execution: { testnet: false, mainnet: false, mode: 'draft_only' },
    }, { headers: {
      'Cache-Control': cacheControl,
      'Vercel-CDN-Cache-Control': `public, s-maxage=${CATALOG_CACHE_SECONDS}, stale-while-revalidate=${CATALOG_STALE_SECONDS}`,
    } });
  } catch {
    return NextResponse.json({ ok: false, error: 'The catalogue service timed out.' }, { status: 504 });
  }
}
