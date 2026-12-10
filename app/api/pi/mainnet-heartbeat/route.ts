import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const TABLES = {
  overview: 'pi_chain_network_overview?select=latest_ledger_sequence,latest_ledger_closed_at,indexer_last_synced_at,healthy_resources,total_resources&limit=1',
  windows: 'pi_chain_activity_windows?select=window_key,operation_count,last_activity_at&window_key=eq.15m&order=window_started_at.desc&limit=1',
  indexer: 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at&order=resource.asc',
};

async function readTable(base: string, key: string, path: string) {
  const response = await fetch(base + '/rest/v1/' + path, {
    headers: { apikey: key, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('INDEX_READ_' + response.status);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error('INDEX_INVALID_RESPONSE');
  return value;
}

export async function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) {
    return NextResponse.json(
      { status: 'unavailable', fetchedAtUtc: new Date().toISOString() },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const names = Object.keys(TABLES) as Array<keyof typeof TABLES>;
  const results = await Promise.allSettled(
    names.map(async (name) => [name, await readTable(base, key, TABLES[name])] as const),
  );
  const data: Record<string, unknown[]> = {};
  const unavailable: string[] = [];
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') data[result.value[0]] = result.value[1];
    else unavailable.push(names[index]);
  });

  const overview = (data.overview?.[0] ?? null) as Record<string, unknown> | null;
  const hasLedger = overview?.latest_ledger_sequence !== null && overview?.latest_ledger_sequence !== undefined;
  const indexerRows = data.indexer ?? [];
  const indexerHealthy = indexerRows.length > 0 && indexerRows.every(
    (row) => typeof row === 'object' && row !== null && (row as Record<string, unknown>).sync_status === 'healthy',
  );
  const status = unavailable.length
    ? (hasLedger ? 'partial' : 'unavailable')
    : hasLedger && indexerHealthy
      ? 'connected'
      : hasLedger ? 'partial' : 'awaiting_indexer';

  return NextResponse.json({
    status,
    network: 'Pi Mainnet',
    source: 'same-origin read-only index summary',
    data,
    unavailable,
    fetchedAtUtc: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
