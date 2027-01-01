import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createD1Client } from '@/lib/db/d1-client.mjs';
import { D1_DIRECT_READ_TIMEOUT_MS, D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS, fetchD1WorkerProxyEvidence, filterD1FallbackRowsForRecentWindow, normalizeD1VerifiedChainActivity, normalizeD1WorkerIndexerStatus, resolveWithin } from '@/lib/pi-mainnet-d1-fallback.mjs';
import { getSupabaseServerHeaders, getSupabaseServerKey, getSupabaseServerKeyKind, getSupabaseServerUrl } from '@/lib/supabase-server-headers.mjs';
import { buildPiMainnetNetworkInsights } from '@/lib/pi-mainnet-network-insights.mjs';
import { toPublicPiMainnetNetworkInsights } from '@/lib/pi-mainnet-network-public-insights.mjs';
import { fetchPiMainnetHorizonSnapshot, selectObservatoryChainSource } from '@/lib/pi-mainnet-horizon-reader.mjs';
import {
  buildPiMainnetDataFreshness,
  PI_MAINNET_DATA_CACHE_TTL_SECONDS,
  resolvePiMainnetActivityCacheControl,
} from '@/lib/pi-mainnet-data-freshness.mjs';
export const runtime = 'nodejs';

const TABLES = {
  ledger: 'pi_chain_ledgers?select=sequence,protocol_version,closed_at,successful_transaction_count,failed_transaction_count&order=sequence.desc&limit=1',
  networkOverview: 'pi_chain_public_24h_overview?select=network,latest_ledger_sequence,protocol_version,latest_ledger_closed_at,latest_ledger_successful_transactions,latest_ledger_failed_transactions,transactions_24h,successful_transactions_24h,operations_24h,native_payment_volume_24h,latest_indexed_activity_at,snapshot_refreshed_at_utc&limit=1',
  recent: 'pi_chain_recent_activity?select=transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,source_account,from_account,to_account,asset_type,amount&order=created_at.desc&limit=30',
  flow: 'pi_chain_recent_activity?select=transaction_hash,ledger_sequence,operation_type,created_at,transaction_successful,from_account,to_account,asset_type,amount&operation_type=eq.payment&asset_type=eq.native&transaction_successful=eq.true&order=created_at.desc&limit=150',
  // Only the hash is ever published (toPublicVerifiedReceipts); fetching
  // memo/signature columns wasted upstream bytes on every refresh.
  verifiedAppReceipts: 'pi_chain_verified_app_receipts?select=transaction_hash&order=created_at.desc&limit=100',
  indexer: 'pi_chain_indexer_status?select=resource,sync_status,last_synced_at,last_error_code,last_record_count,initial_window_seeded&order=resource.asc',
};
const DEFERRED_DATASETS = ['activity_windows'];
const AGGREGATE_CACHE_TTL_SECONDS = 300;
async function readD1VerifiedChainRows(): Promise<{
  bindingAvailable: boolean;
  rows: unknown[];
  indexerStatus: ReturnType<typeof normalizeD1WorkerIndexerStatus>;
}> {
  let bindingAvailable = false;
  try {
    const context = await getCloudflareContext({ async: true });
    const runtimeEnv = context.env as unknown as Record<string, unknown>;
    const binding = runtimeEnv.DB;
    if (!binding || typeof binding !== 'object') {
      return { bindingAvailable: false, rows: [], indexerStatus: null };
    }
    bindingAvailable = true;
    const client = createD1Client(binding as never);
    const rows = await client.listVerifiedChainRecords(100);
    let indexerStatus = null;
    try {
      const state = await (binding as {
        prepare: (sql: string) => { first: () => Promise<unknown> };
      }).prepare(
        'SELECT last_attempted_at, last_successful_at, last_status, last_records_scanned, last_records_verified, last_ledger_sequence, last_error_code FROM pi_horizon_indexer_state WHERE id = 1',
      ).first();
      indexerStatus = normalizeD1WorkerIndexerStatus(state);
    } catch {
      // The chain evidence remains useful when the optional heartbeat table is absent.
    }
    return { bindingAvailable: true, rows: Array.isArray(rows) ? rows : [], indexerStatus };
  } catch {
    // A present but failing D1 binding must not recurse through the public Worker proxy.
    return { bindingAvailable, rows: [], indexerStatus: null };
  }
}

function toPublicActivityRows(rows: unknown[]): Array<Record<string, unknown>> {
  return rows.flatMap((value, index) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const row = value as Record<string, unknown>;
    const transactionHash = typeof row.transaction_hash === 'string' && /^[a-f0-9]{64}$/i.test(row.transaction_hash)
      ? row.transaction_hash.toLowerCase()
      : null;
    const ledger = typeof row.ledger_sequence === 'number' ? row.ledger_sequence : Number(row.ledger_sequence);
    const operationType = typeof row.operation_type === 'string' && /^[a-z_]{1,48}$/i.test(row.operation_type)
      ? row.operation_type.toLowerCase()
      : 'other';
    const createdAt = typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at))
      ? new Date(row.created_at).toISOString()
      : null;
    const account = (candidate: unknown) => typeof candidate === 'string' && candidate.length <= 80 ? candidate : null;
    const rawAmount = row.amount === null || row.amount === undefined ? null : String(row.amount);
    const amount = rawAmount !== null && /^\d{1,18}(?:\.\d{1,7})?$/.test(rawAmount) ? rawAmount : null;
    const fromAccount = account(row.from_account ?? row.source_account);
    const toAccount = account(row.to_account);
    // Phase 29c: no duplicated `id` (it repeated the 64-char hash) and no
    // `source_account` copy of from_account. Measured live: flow+recent
    // were ~105 KB raw for 180 rows; these two fields were ~1/4 of it.
    void index;
    return [{
      transaction_hash: transactionHash,
      ledger_sequence: Number.isSafeInteger(ledger) && ledger > 0 ? ledger : null,
      operation_type: operationType,
      created_at: createdAt,
      transaction_successful: row.transaction_successful === true,
      from_account: fromAccount,
      to_account: toAccount,
      asset_type: row.asset_type === 'native' ? 'native' : 'other',
      amount,
    }];
  });
}

function toPublicVerifiedReceipts(rows: unknown[]): Array<{ transaction_hash: string }> {
  return rows.flatMap((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const hash = (value as Record<string, unknown>).transaction_hash;
    return typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash)
      ? [{ transaction_hash: hash.toLowerCase() }]
      : [];
  });
}

function timestampDescending(left: unknown, right: unknown) {
  // Parse, never string-compare: ISO offsets ('+00:00' vs 'Z') sort
  // differently as text than as time and buried genuinely newer rows.
  const leftMs = left && typeof left === 'object' ? Date.parse(String((left as Record<string, unknown>).created_at ?? '')) : NaN;
  const rightMs = right && typeof right === 'object' ? Date.parse(String((right as Record<string, unknown>).created_at ?? '')) : NaN;
  return (Number.isFinite(rightMs) ? rightMs : 0) - (Number.isFinite(leftMs) ? leftMs : 0);
}

function activityRowKey(row: unknown) {
  // Dedupe by transaction AND operation: one transaction can carry
  // several operations, and keying on txid alone buried every D1
  // operation whose transaction already appeared in the Supabase sample.
  if (!row || typeof row !== 'object') return '';
  const record = row as Record<string, unknown>;
  const txid = typeof record.transaction_hash === 'string' ? record.transaction_hash.toLowerCase() : '';
  const operation = typeof record.operation_type === 'string' ? record.operation_type.toLowerCase() : '';
  return txid ? txid + ':' + operation : '';
}

async function readTable<T>(base: string, headers: Record<string, string>, path: string, cacheSeconds: number | null = PI_MAINNET_DATA_CACHE_TTL_SECONDS): Promise<T[]> {
  const cacheOptions = cacheSeconds === null
    ? { cache: 'no-store' as const }
    : { next: { revalidate: cacheSeconds, tags: ['pi-mainnet-observatory'] } };
  const response = await fetch(`${base}/rest/v1/${path}`, {
    headers: { ...headers, Accept: 'application/json' },
    ...cacheOptions,
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('SUPABASE_READ_' + response.status);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error('SUPABASE_INVALID_DATA');
  return value as T[];
}
export async function GET(request: Request) {
  const base = getSupabaseServerUrl();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serverKey = getSupabaseServerKey();
  const serverKeyKind = serverKey ? getSupabaseServerKeyKind(serverKey) : 'missing';
  const serverHeaders = serverKey &&
    (serverKeyKind === 'secret_key' || serverKeyKind === 'legacy_service_role_jwt')
      ? getSupabaseServerHeaders(serverKey)
      : null;
  if (!base || !publishableKey) {
    return NextResponse.json(
      { status: 'unconfigured', network: 'Pi Mainnet' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const publicHeaders = { apikey: publishableKey };
  const names = Object.keys(TABLES) as Array<keyof typeof TABLES>;
  // Bound the entire runtime-binding path, including getCloudflareContext().
  // A stalled binding or context lookup falls through to the fixed read-only Worker proxy.
  const d1RowsPromise = resolveWithin(
    readD1VerifiedChainRows(),
    D1_DIRECT_READ_TIMEOUT_MS,
    { bindingAvailable: false, rows: [], indexerStatus: null },
  );
  // Horizon-first (storage plan option A): live chain rows come from
  // Horizon; the Supabase window below is only the labeled-stale fallback.
  const horizonSnapshotPromise = fetchPiMainnetHorizonSnapshot({
    fetchImpl: ((url: string, init: RequestInit) => fetch(url, {
      ...init,
      next: { revalidate: PI_MAINNET_DATA_CACHE_TTL_SECONDS, tags: ['pi-mainnet-observatory'] },
    } as RequestInit)) as typeof fetch,
  }).catch(() => null);
  const resultsPromise = Promise.allSettled(names.map(async (name) => {
    const cacheSeconds = name === 'indexer' ? null : name === 'networkOverview' ? AGGREGATE_CACHE_TTL_SECONDS : PI_MAINNET_DATA_CACHE_TTL_SECONDS;
    const requestHeaders = name === 'verifiedAppReceipts' ? serverHeaders : publicHeaders;
    if (!requestHeaders) throw new Error('SUPABASE_SERVER_CREDENTIALS_UNAVAILABLE');
    return [name, await readTable<unknown>(base, requestHeaders, TABLES[name], cacheSeconds)] as const;
  }));
  const d1Read = await d1RowsPromise;
  const isVercelProduction = process.env.VERCEL_ENV === 'production';
  const hasDirectD1Evidence = d1Read.rows.length > 0;
  // This project is the Pi Mainnet app; VERCEL_ENV is the deployment boundary.
  // Do not additionally gate on request.url hostname: Vercel may expose an
  // internal hostname to the Node.js Request while the stable alias is external.
  const shouldUseWorkerProxy = isVercelProduction && !hasDirectD1Evidence;
  let workerProxyDiagnostic: Record<string, unknown> = { code: 'not_attempted', indexerStatus: null };
  const workerProxyRowsPromise = shouldUseWorkerProxy
    ? fetchD1WorkerProxyEvidence({
        timeoutMs: D1_WORKER_ACTIVITY_PROXY_TIMEOUT_MS,
        onDiagnostic: (diagnostic: Record<string, unknown>) => {
          workerProxyDiagnostic = {
            code: typeof diagnostic.code === 'string' ? diagnostic.code : 'unknown',
            httpStatus: typeof diagnostic.httpStatus === 'number' ? diagnostic.httpStatus : null,
            candidateRows: typeof diagnostic.candidateRows === 'number' ? diagnostic.candidateRows : null,
            reportedRecordCount: typeof diagnostic.reportedRecordCount === 'number' ? diagnostic.reportedRecordCount : null,
            acceptedRows: typeof diagnostic.acceptedRows === 'number' ? diagnostic.acceptedRows : null,
            errorName: typeof diagnostic.errorName === 'string' ? diagnostic.errorName : null,
            indexerStatus: normalizeD1WorkerIndexerStatus(diagnostic.indexerStatus),
          };
        },
      })
    : Promise.resolve([]);
  const [results, workerProxyRows] = await Promise.all([resultsPromise, workerProxyRowsPromise]);
  const horizonSnapshot = await horizonSnapshotPromise;
  const d1Rows: unknown[] = hasDirectD1Evidence ? d1Read.rows : workerProxyRows;
  const d1IndexerStatus = d1Read.indexerStatus ??
    normalizeD1WorkerIndexerStatus(workerProxyDiagnostic.indexerStatus);
  const data: Record<string, unknown[]> = {};
  const unavailable: string[] = [];
  results.forEach((entry, index) => {
    if (entry.status === 'fulfilled') data[entry.value[0]] = entry.value[1];
    else if (!horizonSnapshot || !['ledger', 'recent', 'flow'].includes(names[index])) {
      unavailable.push(names[index]);
    }
  });

  const chainSource = selectObservatoryChainSource({
    horizonSnapshot,
    supabase: {
      ledger: (data.ledger?.[0] ?? null) as Record<string, unknown> | null,
      recentRows: data.recent ?? [],
      flowRows: data.flow ?? [],
    },
  });
  const ledger = chainSource.ledger as Record<string, unknown> | null;
  const indexerRows = data.indexer ?? [];
  const supabaseRecentRows = chainSource.recentRows;
  const d1EvidenceRows = d1Rows
    .map((row) => normalizeD1VerifiedChainActivity(row))
    .filter((row): row is NonNullable<typeof row> => row !== null);
  const supabaseRecentKeys = new Set(supabaseRecentRows.map(activityRowKey).filter(Boolean));
  // Bound the fallback merge to the recent window: old verified rows
  // must not dilute the recent sample just because their txids are
  // absent from the fresh Supabase window.
  const d1FallbackRows = filterD1FallbackRowsForRecentWindow(
    d1EvidenceRows.filter((row) => !supabaseRecentKeys.has(activityRowKey(row))),
    supabaseRecentRows,
  );
  const recentRows = [...supabaseRecentRows, ...d1FallbackRows]
    .sort(timestampDescending)
    .slice(0, 100);
  const supabaseFlowRows = chainSource.flowRows;
  const supabaseFlowKeys = new Set(supabaseFlowRows.map(activityRowKey).filter(Boolean));
  const d1FlowRows = d1FallbackRows.filter((row) =>
    row.operation_type === 'payment' &&
    row.asset_type === 'native' &&
    row.transaction_successful === true &&
    !supabaseFlowKeys.has(activityRowKey(row))
  );
  const flowRows = [...supabaseFlowRows, ...d1FlowRows]
    .sort(timestampDescending)
    .slice(0, 150);
  const dataFreshness = buildPiMainnetDataFreshness(indexerRows);
  const aggregate = (data.networkOverview?.[0] ?? null) as Record<string, unknown> | null;
  if (!unavailable.includes('networkOverview') && !aggregate) unavailable.push('networkOverview');
  const overview = ledger || aggregate ? [{
    network: 'Pi Mainnet',
    latest_ledger_sequence: ledger?.sequence ?? aggregate?.latest_ledger_sequence ?? null,
    protocol_version: ledger?.protocol_version ?? aggregate?.protocol_version ?? null,
    latest_ledger_closed_at: ledger?.closed_at ?? aggregate?.latest_ledger_closed_at ?? null,
    latest_ledger_successful_transactions: ledger?.successful_transaction_count ?? aggregate?.latest_ledger_successful_transactions ?? null,
    latest_ledger_failed_transactions: ledger?.failed_transaction_count ?? aggregate?.latest_ledger_failed_transactions ?? null,
    transactions_24h: aggregate?.transactions_24h ?? null,
    successful_transactions_24h: aggregate?.successful_transactions_24h ?? null,
    operations_24h: aggregate?.operations_24h ?? null,
    native_payment_volume_24h: aggregate?.native_payment_volume_24h ?? null,
    // Newest of aggregate vs recent sample: the aggregate is cached up
    // to 5 minutes and its latest_indexed_activity_at lagged the recent
    // rows by 4 minutes live (2027-01-01), understating activity.
    latest_activity_at: [aggregate?.latest_indexed_activity_at, (recentRows[0] as Record<string, unknown> | undefined)?.created_at]
      .filter((value): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
  }] : [];

  const hasLedger = overview.length > 0 &&
    Number.isSafeInteger(Number(overview[0].latest_ledger_sequence)) &&
    Number(overview[0].latest_ledger_sequence) > 0;
  const deferred = [...DEFERRED_DATASETS];
  const generatedAtUtc = new Date().toISOString();
  const rawNetworkInsights = buildPiMainnetNetworkInsights({
    windows: data.windows ?? [],
    flow: flowRows,
    recent: recentRows,
    generatedAtUtc,
  });
  const networkInsights = toPublicPiMainnetNetworkInsights(rawNetworkInsights, generatedAtUtc);
  const partial = unavailable.length > 0 || deferred.length > 0;
  const publicStatus = partial
    ? (hasLedger || d1EvidenceRows.length > 0 ? 'partial' : 'unavailable')
    : hasLedger ? 'connected' : 'awaiting_data';
  // Never shared-cache an empty snapshot: a momentarily empty read must
  // not pin "zero activity" for every visitor (see freshness helper).
  // 24h aggregates still come from the Supabase snapshot; once its
  // refresh job is paused they age and must say so (boolean only —
  // the snapshot marker itself stays private).
  const aggregateRefreshedMs = Date.parse(String(aggregate?.snapshot_refreshed_at_utc ?? ''));
  const aggregateStale = !Number.isFinite(aggregateRefreshedMs)
    || Date.parse(generatedAtUtc) - aggregateRefreshedMs > 15 * 60 * 1000;
  const activityCacheControl = resolvePiMainnetActivityCacheControl({
    status: publicStatus,
    overviewCount: overview.length,
    recentCount: recentRows.length,
    flowCount: flowRows.length,
  });
  return NextResponse.json({
    status: publicStatus,
    network: 'Pi Mainnet',
    source: 'Pi Mainnet public network activity',
    data: {
      overview: overview.map((row) => ({
        network: 'Pi Mainnet',
        latest_ledger_sequence: row.latest_ledger_sequence,
        protocol_version: row.protocol_version,
        latest_ledger_closed_at: row.latest_ledger_closed_at,
        latest_ledger_successful_transactions: row.latest_ledger_successful_transactions,
        latest_ledger_failed_transactions: row.latest_ledger_failed_transactions,
        transactions_24h: row.transactions_24h,
        successful_transactions_24h: row.successful_transactions_24h,
        operations_24h: row.operations_24h,
        native_payment_volume_24h: row.native_payment_volume_24h,
        latest_activity_at: row.latest_activity_at,
      })),
      windows: [],
      recent: toPublicActivityRows(recentRows),
      flow: toPublicActivityRows(flowRows),
      verifiedAppReceipts: toPublicVerifiedReceipts(data.verifiedAppReceipts ?? []),
    },
    fetchedAtUtc: generatedAtUtc,
    // Freshness evidence, not just a label: public ledger close age
    // (indexer internals and the snapshot marker stay private by design).
    // Live 2027-01-01 the ledger
    // was 69 ledgers (~5.7 min) behind Horizon while status said
    // "fresh" from indexer sync alone; a lagging ledger now downgrades
    // the label to stale instead of dressing old chain state as live.
    dataFreshness: (() => {
      const nowMs = Date.parse(generatedAtUtc);
      const ledgerClosedMs = Date.parse(String(overview[0]?.latest_ledger_closed_at ?? ''));
      const ledgerAgeSeconds = Number.isFinite(ledgerClosedMs)
        ? Math.max(0, Math.floor((nowMs - ledgerClosedMs) / 1000))
        : null;
      return {
        status: chainSource.source === 'horizon'
          ? (chainSource.stale ? 'stale' : 'fresh')
          : dataFreshness.status === 'fresh'
            && ledgerAgeSeconds !== null
            && ledgerAgeSeconds > 120
            ? 'stale'
            : dataFreshness.status === 'fresh'
              ? 'stale'
              : dataFreshness.status,
        source: chainSource.source,
        stale: chainSource.stale,
        aggregateStale,
        // Indexer sync internals stay private by design; ledger age is
        // derived from the already-public latest_ledger_closed_at.
        ledgerAgeSeconds,
      };
    })(),
    networkInsights,
    coverage: {
      completeHistoricalArchive: false,
      note: 'This view shows bounded recent public samples and 24-hour aggregates; it is not a complete historical archive.',
    },
  }, { headers: {
    'Cache-Control': activityCacheControl,
    'Vercel-CDN-Cache-Control': activityCacheControl,
  } });
}