import { NextResponse } from 'next/server';
import {
  annotateSourceFreshness,
  dedupeHazardRows,
  intelligenceOverviewCacheControl,
} from '@/lib/intelligence-overview.mjs';

export const dynamic = 'force-dynamic';
// This endpoint is intentionally partial and read-only. Keep the serverless
// execution bounded even if an upstream Supabase request stalls unexpectedly.
export const maxDuration = 15;

const TABLES = {
  sources: 'source_registry?select=source_key,display_name,source_type,enabled,last_success_at,last_error_at,coverage_note&enabled=eq.true&order=source_type.asc',
  agents: 'agent_templates?select=template_key,name,description,category,capability_level,testnet_enabled,mainnet_enabled,safety_notes&order=category.asc',
  news: 'news_items?select=id,category,title,canonical_url,source_domain,published_at,evidence_class&order=published_at.desc.nullslast&limit=6',
  hazards: 'hazard_events?select=id,hazard_type,title,severity_label,latitude,longitude,occurred_at,source_url,status&order=occurred_at.desc.nullslast&limit=24',
  risks: 'risk_assessments?select=id,title,summary,risk_score,confidence,evidence_class,generated_at,is_demo&order=generated_at.desc&limit=4',
};

const UPSTREAM_TIMEOUT_MS = 3500;
const TABLE_DEADLINE_MS = 4500;

function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    task,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Public data read timed out.')), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function readTable<T>(base: string, key: string, table: string): Promise<T[]> {
  return withTimeout((async () => {
    const response = await fetch(`${base}/rest/v1/${table}`, {
      headers: { apikey: key, Accept: 'application/json' },
      // The route-level CDN cache below remains enabled. Disable the separate
      // Next Data Cache here so an upstream cache fill cannot hold this route open.
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Supabase read failed: ${response.status}`);
    return (await response.json()) as T[];
  })(), TABLE_DEADLINE_MS);
}

export async function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) {
    return NextResponse.json(
      { status: 'unconfigured', message: 'Public data service is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const entries = await Promise.allSettled(
    Object.entries(TABLES).map(async ([name, table]) => [
      name,
      await readTable<unknown>(base, key, table),
    ] as const),
  );
  const data: Record<string, unknown[]> = {};
  const unavailable: string[] = [];
  for (const [index, entry] of entries.entries()) {
    if (entry.status === 'fulfilled') data[entry.value[0]] = entry.value[1];
    else unavailable.push(Object.keys(TABLES)[index]);
  }

  // Same-incident hazard duplicates (USGS + GDACS rows for one quake)
  // must not fill the window; source ages are explicit so a silent
  // source never reads as live under a top-level "connected".
  if (Array.isArray(data.hazards)) data.hazards = dedupeHazardRows(data.hazards, 6);
  if (Array.isArray(data.sources)) data.sources = annotateSourceFreshness(data.sources);
  const staleSources = Array.isArray(data.sources)
    ? data.sources.filter((source) => (source as { stale?: boolean }).stale)
      .map((source) => (source as { source_key?: string }).source_key)
    : [];
  const status = unavailable.length === 0 && staleSources.length === 0 ? 'connected' : 'partial';

  return NextResponse.json(
    {
      status,
      project: 'foresight-paths-mainnet',
      data,
      unavailable,
      staleSources,
      fetchedAtUtc: new Date().toISOString(),
      note: 'Public read-only project data. Payment intents and ledger records remain in a private schema.',
    },
    // Partial/empty snapshots are never shared-cached: pinning them at
    // the CDN would serve a false zero / false "connected" to everyone.
    {
      headers: {
        'Cache-Control': intelligenceOverviewCacheControl({ status, unavailableCount: unavailable.length }),
        ...(status === 'connected' && unavailable.length === 0
          ? { 'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' }
          : {}),
      },
    },
  );
}
