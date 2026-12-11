import { NextResponse } from 'next/server';
import {
  buildPiMainnetDataFreshness,
  PI_MAINNET_DATA_CACHE_TTL_SECONDS,
  PI_MAINNET_DATA_STALE_WHILE_REVALIDATE_SECONDS,
} from '@/lib/pi-mainnet-data-freshness.mjs';
export const runtime = 'nodejs';

const TABLES = {
  ledger: 'pi_chain_ledgers?select=sequence,protocol_version,closed_at,successful_transaction_count,failed_transaction_count&order=sequence.desc&limit=1',
  recent: 'pi_chain_recent_activity?select=id,transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,source_account,from_account,to_account,asset_type,asset_code,amount,fee_charged_stroops&order=created_at.desc&limit=30',
  flow: 'pi_chain_recent_activity?select=id,transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,from_account,to_account,asset_type,amount&operation_type=eq.payment&asset_type=eq.native&transaction_successful=eq.true&order=created_at.desc&limit=150',
  proposals: 'pi_chain_proposals?select=proposal_key,proposal_kind,title,summary,evidence,confidence,status,testnet_enabled,mainnet_enabled,execution_enabled,generated_at&status=in.(draft,review)&order=generated_at.desc&limit=12',
  indexer: 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at,last_error_code,last_record_count,initial_window_seeded&order=resource.asc',
};
const DEFERRED_DATASETS = ['activity_windows', 'overview_24h_rollups'];
async function readTable<T>(base: string, key: string, path: string): Promise<T[]> {
  const response = await fetch(`${base}/rest/v1/${path}`, {
    headers: { apikey: key, Accept: 'application/json' },
    next: { revalidate: PI_MAINNET_DATA_CACHE_TTL_SECONDS, tags: ['pi-mainnet-observatory'] },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('SUPABASE_READ_' + response.status);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error('SUPABASE_INVALID_DATA');
  return value as T[];
}
export async function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return NextResponse.json({ status: 'unconfigured', network: 'Pi Mainnet' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const names = Object.keys(TABLES) as Array<keyof typeof TABLES>;
  const results = await Promise.allSettled(names.map(async (name) => [name, await readTable<unknown>(base, key, TABLES[name])] as const));
  const data: Record<string, unknown[]> = {};
  const unavailable: string[] = [];
  results.forEach((entry, index) => {
    if (entry.status === 'fulfilled') data[entry.value[0]] = entry.value[1];
    else unavailable.push(names[index]);
  });

  const ledger = (data.ledger?.[0] ?? null) as Record<string, unknown> | null;
  const indexerRows = data.indexer ?? [];
  const recentRows = data.recent ?? [];
  const dataFreshness = buildPiMainnetDataFreshness(indexerRows);
  const overview = ledger ? [{
    network: 'Pi Mainnet',
    latest_ledger_sequence: ledger.sequence,
    protocol_version: ledger.protocol_version,
    latest_ledger_closed_at: ledger.closed_at,
    latest_ledger_successful_transactions: ledger.successful_transaction_count,
    latest_ledger_failed_transactions: ledger.failed_transaction_count,
    transactions_24h: null,
    successful_transactions_24h: null,
    operations_24h: null,
    native_payment_volume_24h: null,
    latest_indexed_activity_at: (recentRows[0] as Record<string, unknown> | undefined)?.created_at ?? null,
    indexer_last_synced_at: dataFreshness.sourceLastSyncedAtUtc,
    healthy_resources: indexerRows.filter((row) =>
      row && typeof row === 'object' && (row as Record<string, unknown>).sync_status === 'healthy'
    ).length,
    total_resources: indexerRows.length,
  }] : [];
  const hasLedger = overview.length > 0 &&
    Number.isSafeInteger(Number(overview[0].latest_ledger_sequence)) &&
    Number(overview[0].latest_ledger_sequence) > 0;
  const deferred = [...DEFERRED_DATASETS];
  const sharedCacheControl = `public, s-maxage=${PI_MAINNET_DATA_CACHE_TTL_SECONDS}, stale-while-revalidate=${PI_MAINNET_DATA_STALE_WHILE_REVALIDATE_SECONDS}`;
  const partial = unavailable.length > 0 || deferred.length > 0;
  return NextResponse.json({
    status: partial ? (hasLedger ? 'partial' : 'indexer_unavailable') : (hasLedger ? 'connected' : 'awaiting_indexer'),
    network: 'Pi Mainnet', source: 'Pi Mainnet indexed ledger and bounded recent samples',
    data: {
      overview,
      windows: [],
      recent: recentRows,
      flow: data.flow ?? [],
      proposals: data.proposals ?? [],
      indexer: indexerRows,
    },
    unavailable,
    deferred,
    fetchedAtUtc: new Date().toISOString(),
    dataFreshness,
    coverage: { mode: 'recent-window-bootstrap-plus-cursor-sync', fullHistoricalArchive: false, storesTransactionEnvelopes: false, signsOrSubmitsTransactions: false, smartContractDeployment: false, agentExecution: false },
  }, { headers: {
    'Cache-Control': sharedCacheControl,
    'Vercel-CDN-Cache-Control': sharedCacheControl,
  } });
}
