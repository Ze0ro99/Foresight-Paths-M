import { NextRequest, NextResponse } from 'next/server';

const KINDS = new Set(['smart_contract_agent', 'smart_contract', 'ai_agent']);
const SELECT = 'id,catalog_key,catalog_kind,ordinal,category,title,description,use_cases,estimated_compute_units,compute_tier,pricing_status,price_pfos,testnet_enabled,mainnet_enabled';
// The seeded public catalogue is immutable draft content. Longer shared-cache
// windows reduce Supabase load during incidents while keeping the UI responsive.
const CATALOG_CACHE_SECONDS = 600;
const CATALOG_STALE_SECONDS = 3600;
const CATALOG_KIND_CAPACITY = 10_000;
const CATALOG_TOTAL_CAPACITY = 30_000;
const UPSTREAM_TIMEOUT_MS = 3500;

// These definitions deliberately mirror the deterministic, public-draft seed
// migration. A local fallback is browse-only: it has no database UUID and
// cannot be saved/imported until the live catalogue service is available.
const CATALOG_KINDS = [
  { kind: 'ai_agent', kindOrder: 3, displayName: 'AI Research Agent' },
  { kind: 'smart_contract', kindOrder: 2, displayName: 'Soroban Contract Blueprint' },
  { kind: 'smart_contract_agent', kindOrder: 1, displayName: 'Smart Contract Agent' },
] as const;

const CATALOG_CATEGORIES = [
  { category: 'analysis', categoryNo: 2, useCases: ['Compare source-attributed records', 'Explain assumptions', 'Produce evidence summaries'] },
  { category: 'conditional_logic', categoryNo: 3, useCases: ['Draft condition trees', 'Evaluate sample inputs', 'Generate dry-run explanations'] },
  { category: 'geospatial', categoryNo: 8, useCases: ['Validate geographic inputs', 'Summarize public map signals', 'Flag missing coordinates'] },
  { category: 'governance', categoryNo: 5, useCases: ['Summarize proposals', 'Compare voting rules', 'Prepare governance review notes'] },
  { category: 'liquidity', categoryNo: 9, useCases: ['Model pool parameters', 'Run local arithmetic checks', 'Explain risk assumptions'] },
  { category: 'monitoring', categoryNo: 1, useCases: ['Monitor approved public feeds', 'Summarize changes', 'Raise review-only alerts'] },
  { category: 'rental', categoryNo: 6, useCases: ['Model rental entitlements', 'Check licence parameters', 'Prepare rental test fixtures'] },
  { category: 'rewards', categoryNo: 10, useCases: ['Model reward allocation', 'Check policy constraints', 'Prepare audit summaries'] },
  { category: 'risk', categoryNo: 7, useCases: ['Classify risk signals', 'Explain confidence limits', 'Prepare mitigation checklists'] },
  { category: 'settlement', categoryNo: 4, useCases: ['Model ledger scenarios', 'Check arithmetic invariants', 'Prepare settlement test cases'] },
] as const;

function titleCaseCategory(category: string) {
  return category.replace(/(^|_)([a-z])/g, (_, separator: string, letter: string) =>
    (separator ? ' ' : '') + letter.toUpperCase(),
  );
}

function buildLocalSeedPreview(kind: string, query: string, limit: number, offset: number) {
  const wantedKinds = CATALOG_KINDS.filter((entry) => !kind || entry.kind === kind);
  const normalizedQuery = query.replace(/[,*()]/g, ' ').trim().toLocaleLowerCase();
  const items: Array<Record<string, unknown>> = [];
  let matched = 0;

  for (const entry of wantedKinds) {
    for (const category of CATALOG_CATEGORIES) {
      const categoryLabel = titleCaseCategory(category.category);
      for (let ordinal = category.categoryNo; ordinal <= 10_000; ordinal += 10) {
        const title = `${entry.displayName} · ${categoryLabel} · ${String(ordinal).padStart(5, '0')}`;
        if (normalizedQuery && !title.toLocaleLowerCase().includes(normalizedQuery)) continue;

        if (matched >= offset && items.length < limit) {
          const computeUnits = 1 + ((ordinal * 7 + category.categoryNo * 3 + entry.kindOrder) % 40);
          const description = entry.kind === 'smart_contract'
            ? `A Soroban-oriented source blueprint for ${category.category.replace(/_/g, ' ')}. It is a draft for local review and compilation; it is not deployed and cannot move Pi or other assets.`
            : entry.kind === 'smart_contract_agent'
              ? `A defensive, policy-bounded assistant for ${category.category.replace(/_/g, ' ')} contract workflows. It prepares checks and review artifacts only; it cannot sign, submit, settle, or invoke privileged actions.`
              : `A read-only AI research assistant for ${category.category.replace(/_/g, ' ')} workflows. It summarizes permitted public data, cites evidence, identifies uncertainty, and never performs external actions.`;

          items.push({
            id: null,
            catalog_key: `${entry.kind}-${String(ordinal).padStart(5, '0')}`,
            catalog_kind: entry.kind,
            ordinal,
            category: category.category,
            title,
            description,
            use_cases: [...category.useCases],
            estimated_compute_units: computeUnits,
            compute_tier: computeUnits <= 8 ? 'basic' : computeUnits <= 18 ? 'standard' : computeUnits <= 30 ? 'advanced' : 'intensive',
            pricing_status: 'awaiting_owner_approval',
            price_pfos: null,
            testnet_enabled: false,
            mainnet_enabled: false,
          });
        }
        matched += 1;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    items,
    total: matched,
    totalKind: normalizedQuery
      ? 'local_generated_preview_filtered_count'
      : kind
        ? 'local_generated_preview_kind_capacity'
        : 'local_generated_preview_total_capacity',
    hasMore: offset + items.length < matched,
    limit,
    offset,
    nextOffset: offset + items.length < matched ? offset + items.length : null,
    source: 'local_seed_preview',
    writeAvailable: false,
    message: 'The live catalogue is temporarily unavailable. You can browse these generated blueprints in read-only mode; saving and importing will resume when the live catalogue service is restored.',
    execution: { testnet: false, mainnet: false, mode: 'draft_only' },
  }, { headers: {
    'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600',
    'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=600',
  } });
}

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
  url.searchParams.set('order', 'catalog_kind.asc,category.asc,ordinal.asc');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  if (kind) url.searchParams.set('catalog_kind', 'eq.' + kind);
  if (query) url.searchParams.set('title', 'ilike.*' + query.replace(/[,*()]/g, ' ') + '*');

  try {
    const response = await fetch(url, {
      headers: { apikey: key, Accept: 'application/json' },
      // Avoid Prefer: count=exact; it forces a full matching-row count on
      // each cache miss. Extended cache windows reduce load during DB pressure.
      next: { revalidate: CATALOG_CACHE_SECONDS, tags: ['agent-catalog'] },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) {
      if (response.status === 429 || response.status >= 500) {
        return buildLocalSeedPreview(kind, query, limit, offset);
      }
      return NextResponse.json({ ok: false, error: 'The catalogue could not be loaded.' }, { status: 503 });
    }

    const rows = await response.json();
    if (!Array.isArray(rows)) return NextResponse.json({ ok: false, error: 'The catalogue returned an invalid response.' }, { status: 502 });

    const total = query ? null : kind ? CATALOG_KIND_CAPACITY : CATALOG_TOTAL_CAPACITY;
    const hasMore = rows.length === limit && (total === null || offset + rows.length < total);
    const cacheControl = `public, max-age=0, s-maxage=${CATALOG_CACHE_SECONDS}, stale-while-revalidate=${CATALOG_STALE_SECONDS}`;
    return NextResponse.json({
      ok: true,
      items: rows,
      total,
      totalKind: total === null ? 'unknown_for_search' : 'seed_capacity',
      hasMore,
      limit,
      offset,
      nextOffset: hasMore ? offset + rows.length : null,
      source: 'supabase',
      writeAvailable: true,
      execution: { testnet: false, mainnet: false, mode: 'draft_only' },
    }, { headers: {
      'Cache-Control': cacheControl,
      'Vercel-CDN-Cache-Control': `public, s-maxage=${CATALOG_CACHE_SECONDS}, stale-while-revalidate=${CATALOG_STALE_SECONDS}`,
    } });
  } catch {
    // The generated seed metadata is deterministic and never includes an
    // invented database UUID. It keeps browsing available but all write paths
    // stay disabled until a live Supabase catalogue response is restored.
    return buildLocalSeedPreview(kind, query, limit, offset);
  }
}
