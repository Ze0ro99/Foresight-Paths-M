import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createD1Client } from '@/lib/db/d1-client.mjs';
import { normalizeD1VerifiedChainActivity, normalizeD1WorkerIndexerStatus } from '@/lib/pi-mainnet-d1-fallback.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_CONTROL = 'public, max-age=15, stale-while-revalidate=45';

function unavailable(indexerStatus: ReturnType<typeof normalizeD1WorkerIndexerStatus> = null) {
  return NextResponse.json(
    {
      status: 'unavailable',
      network: 'Pi Mainnet',
      source: 'Cloudflare D1 verified chain evidence',
      chainEvidence: {
        source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
        recordCount: 0,
        pioneerUidMapped: false,
        subscriptionEntitlementVerified: false,
        indexerStatus,
      },
    },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * Minimal, read-only D1 evidence transport for the Vercel-hosted activity API.
 *
 * This endpoint deliberately does not call Supabase, Horizon, payment APIs or
 * other Worker routes. It exposes only the already verified public-chain
 * evidence rows stored in D1; it cannot establish a Pi Platform receipt or
 * subscription entitlement.
 */
export async function GET() {
  try {
    const context = await getCloudflareContext({ async: true });
    const runtimeEnv = context.env as unknown as Record<string, unknown>;
    const binding = runtimeEnv.DB;
    if (!binding || typeof binding !== 'object') return unavailable();

    const client = createD1Client(binding as never);
    const storedRows: unknown[] = await client.listVerifiedChainRecords(100) as unknown[];
    let indexerStatus = null;
    try {
      const state = await (binding as {
        prepare: (sql: string) => { first: () => Promise<unknown> };
      }).prepare(
        'SELECT last_attempted_at, last_successful_at, last_status, last_records_scanned, last_records_verified, last_ledger_sequence, last_error_code FROM pi_horizon_indexer_state WHERE id = 1',
      ).first();
      indexerStatus = normalizeD1WorkerIndexerStatus(state);
    } catch {
      // Older Preview databases may not have the additive indexer-state table.
    }
    const chainEvidence = storedRows
      .map((row: unknown) => normalizeD1VerifiedChainActivity(row))
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (chainEvidence.length === 0) return unavailable(indexerStatus);

    return NextResponse.json(
      {
        status: 'partial',
        network: 'Pi Mainnet',
        source: 'Pi Mainnet indexed ledger with Cloudflare D1 Horizon evidence fallback',
        data: { chainEvidence },
        chainEvidence: {
          source: 'Cloudflare D1 / independently verified Pi Mainnet Horizon records',
          recordCount: chainEvidence.length,
          pioneerUidMapped: false,
          subscriptionEntitlementVerified: false,
          indexerStatus,
        },
        fetchedAtUtc: new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': CACHE_CONTROL,
          'Vercel-CDN-Cache-Control': CACHE_CONTROL,
        },
      },
    );
  } catch {
    // Do not emit binding details, SQL, account addresses, or request metadata.
    return unavailable();
  }
}
