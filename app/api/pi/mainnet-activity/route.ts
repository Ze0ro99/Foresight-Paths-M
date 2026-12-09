import { NextResponse } from 'next/server';
import {
  buildPiMainnetDataFreshness,
  PI_MAINNET_DATA_CACHE_TTL_SECONDS,
  PI_MAINNET_DATA_STALE_WHILE_REVALIDATE_SECONDS,
} from '@/lib/pi-mainnet-data-freshness.mjs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const TABLES = {
  overview: 'pi_chain_network_overview?select=*',
  windows: 'pi_chain_activity_windows?select=*&order=window_started_at.desc',
  recent: 'pi_chain_recent_activity?select=id,transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,source_account,from_account,to_account,asset_type,asset_code,amount,fee_charged_stroops&order=created_at.desc&limit=30',
  flow: 'pi_chain_recent_activity?select=id,transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,from_account,to_account,asset_type,amount&operation_type=eq.payment&asset_type=eq.native&transaction_successful=eq.true&order=created_at.desc&limit=150',
  proposals: 'pi_chain_proposals?select=proposal_key,proposal_kind,title,summary,evidence,confidence,status,testnet_enabled,mainnet_enabled,execution_enabled,generated_at&status=in.(draft,review)&order=generated_at.desc&limit=12',
  indexer: 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at,last_error_code,last_record_count,initial_window_seeded&order=resource.asc',
};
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
  const overview = (data.overview?.[0] ?? null) as Record<string, unknown> | null;
  const hasLedger = overview?.latest_ledger_sequence !== null && overview?.latest_ledger_sequence !== undefined;
  const dataFreshness = buildPiMainnetDataFreshness(data.indexer ?? []);
  const sharedCacheControl = `public, s-maxage=${PI_MAINNET_DATA_CACHE_TTL_SECONDS}, stale-while-revalidate=${PI_MAINNET_DATA_STALE_WHILE_REVALIDATE_SECONDS}`;
  return NextResponse.json({
    status: unavailable.length ? (hasLedger ? 'partial' : 'indexer_unavailable') : (hasLedger ? 'connected' : 'awaiting_indexer'),
    network: 'Pi Mainnet', source: 'Pi Mainnet public Horizon API', data, unavailable,
    fetchedAtUtc: new Date().toISOString(),
    dataFreshness,
    coverage: { mode: 'recent-window-bootstrap-plus-cursor-sync', fullHistoricalArchive: false, storesTransactionEnvelopes: false, signsOrSubmitsTransactions: false, smartContractDeployment: false, agentExecution: false },
  }, { headers: {
    'Cache-Control': sharedCacheControl,
    'Vercel-CDN-Cache-Control': sharedCacheControl,
  } });
}
