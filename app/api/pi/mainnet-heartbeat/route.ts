import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Keep the 4D heartbeat lightweight. Rolling activity windows are loaded by
// the Observatory's separately cached analytics endpoint, never on every pulse.
const TABLES = {
  ledger: 'pi_chain_ledgers?select=sequence,closed_at,protocol_version&order=sequence.desc&limit=1',
  indexer: 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at&order=resource.asc',
};

async function readTable(base: string, key: string, path: string) {
  const response = await fetch(base + '/rest/v1/' + path, {
    headers: { apikey: key, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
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

  const ledger = (data.ledger?.[0] ?? null) as Record<string, unknown> | null;
  const indexerRows = data.indexer ?? [];
  const syncTimes = indexerRows
    .map((row) => (row && typeof row === 'object' ? (row as Record<string, unknown>).last_synced_at : null))
    .filter((value): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)))
    .sort();
  const indexerLastSyncedAt = syncTimes.at(-1) ?? null;
  const healthyResources = indexerRows.filter(
    (row) => typeof row === 'object' && row !== null && (row as Record<string, unknown>).sync_status === 'healthy',
  ).length;
  const overview = ledger
    ? [{
        latest_ledger_sequence: ledger.sequence,
        latest_ledger_closed_at: ledger.closed_at,
        protocol_version: ledger.protocol_version,
        indexer_last_synced_at: indexerLastSyncedAt,
        healthy_resources: healthyResources,
        total_resources: indexerRows.length,
      }]
    : [];
  const hasLedger = overview.length > 0 &&
    overview[0].latest_ledger_sequence !== null &&
    overview[0].latest_ledger_sequence !== undefined;
  const indexerHealthy = indexerRows.length > 0 && healthyResources === indexerRows.length;
  const status = unavailable.length
    ? (hasLedger ? 'partial' : 'unavailable')
    : hasLedger && indexerHealthy
      ? 'connected'
      : hasLedger ? 'partial' : 'awaiting_indexer';

  return NextResponse.json({
    status,
    network: 'Pi Mainnet',
    source: 'same-origin read-only ledger and indexer summary',
    data: { overview, windows: [], indexer: indexerRows },
    deferred: ['activity_windows'],
    unavailable,
    fetchedAtUtc: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
