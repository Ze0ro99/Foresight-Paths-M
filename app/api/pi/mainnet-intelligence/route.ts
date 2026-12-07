import { NextResponse } from 'next/server';
import { getSupabaseServerKeyKind } from '@/lib/supabase-server-headers.mjs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const URL_PATTERN = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;

type TableRead<T> = { name: string; rows: T[] } | { name: string; error: string };

async function readTable<T>(base: string, key: string, name: string, select: string, order: string, limit: number): Promise<TableRead<T>> {
  const params = new URLSearchParams({ select, order, limit: String(limit) });
  try {
    const response = await fetch(`${base}/rest/v1/${name}?${params.toString()}`, {
      headers: { apikey: key, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return { name, error: `HTTP_${response.status}` };
    const rows = await response.json().catch(() => null);
    if (!Array.isArray(rows)) return { name, error: 'INVALID_RESPONSE' };
    return { name, rows: rows as T[] };
  } catch {
    return { name, error: 'UPSTREAM_UNAVAILABLE' };
  }
}

export async function GET() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const keyKind = getSupabaseServerKeyKind(key);
  if (!URL_PATTERN.test(base) || !key || !['publishable_key', 'legacy_anon_jwt'].includes(keyKind)) {
    return NextResponse.json({ status: 'unconfigured', error: 'PUBLIC_DATA_SOURCE_NOT_CONFIGURED' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  const requests = [
    readTable<Record<string, unknown>>(base, key, 'pi_mainnet_analysis_snapshots',
      'window_bucket,window_start,window_end,latest_ledger_sequence,summary,created_at', 'window_bucket.desc', 1),
    readTable<Record<string, unknown>>(base, key, 'pi_mainnet_ledgers',
      'sequence,hash,closed_at,protocol_version,transaction_count,successful_transaction_count,failed_transaction_count,operation_count,base_fee_stroops', 'sequence.desc', 5),
    readTable<Record<string, unknown>>(base, key, 'pi_mainnet_transactions',
      'hash,ledger_sequence,created_at,source_account,fee_charged_stroops,operation_count,successful', 'created_at.desc', 8),
    readTable<Record<string, unknown>>(base, key, 'pi_mainnet_operations',
      'paging_token,transaction_hash,ledger_sequence,created_at,operation_type,source_account,from_account,to_account,destination_account,asset_type,asset_code,amount', 'created_at.desc', 8),
    readTable<Record<string, unknown>>(base, key, 'pi_mainnet_proposals',
      'id,proposal_type,title,summary,rationale,risk_label,confidence,status,deployment_gate,runtime_mode,testnet_enabled,mainnet_enabled,draft_spec,created_at,updated_at', 'created_at.desc', 6),
    readTable<Record<string, unknown>>(base, key, 'source_registry',
      'source_key,display_name,enabled,last_checked_at,last_success_at,last_error_at,last_error_code,coverage_note,metadata',
      'source_key.asc', 100),
  ] as const;

  const settled = await Promise.all(requests);
  const data: Record<string, Record<string, unknown>[]> = {};
  const unavailable: string[] = [];
  for (const result of settled) {
    if ('rows' in result) data[result.name] = result.rows;
    else unavailable.push(result.name);
  }

  const source = (data.source_registry || []).find((row) => row.source_key === 'pi-mainnet-horizon') ?? null;
  const snapshot = data.pi_mainnet_analysis_snapshots?.[0] ?? null;
  const latestLedger = data.pi_mainnet_ledgers?.[0] ?? null;
  const status = unavailable.length === 0 && snapshot ? 'connected' : snapshot || latestLedger ? 'partial' : 'waiting_for_first_index';

  return NextResponse.json({
    status,
    network: 'Pi Mainnet',
    source,
    snapshot,
    latestLedger,
    transactions: data.pi_mainnet_transactions || [],
    operations: data.pi_mainnet_operations || [],
    proposals: data.pi_mainnet_proposals || [],
    unavailable,
    fetchedAtUtc: new Date().toISOString(),
    safety: {
      mode: 'read_only',
      historicalCoverage: 'recent_baseline_then_incremental',
      publicAccountAddresses: 'pseudonymous_public_chain_identifiers',
      paymentsTransfersSigning: 'not_enabled_by_indexer',
      contractDeployment: 'disabled',
    },
  }, { headers: { 'Cache-Control': 'no-store' } });
}
