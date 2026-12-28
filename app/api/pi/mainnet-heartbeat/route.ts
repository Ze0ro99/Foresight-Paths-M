import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const HORIZON_LEDGER_URL = 'https://api.mainnet.minepi.com/ledgers?order=desc&limit=1';
const HORIZON_TIMEOUT_MS = 5000;
const CDN_CACHE_SECONDS = 15;
const CDN_STALE_SECONDS = 30;

type HorizonLedger = {
  sequence?: unknown;
  closed_at?: unknown;
  protocol_version?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readLatestLedger() {
  const response = await fetch(HORIZON_LEDGER_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'force-cache',
    next: { revalidate: CDN_CACHE_SECONDS },
    signal: AbortSignal.timeout(HORIZON_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error('HORIZON_READ_FAILED');

  const payload: unknown = await response.json();
  if (!isRecord(payload) || !isRecord(payload._embedded) ||
      !Array.isArray(payload._embedded.records)) {
    throw new Error('HORIZON_INVALID_LEDGER_PAGE');
  }
  const first = payload._embedded.records[0];
  if (!isRecord(first)) throw new Error('HORIZON_LEDGER_MISSING');

  const ledger = first as HorizonLedger;
  const sequence = typeof ledger.sequence === 'number' ? ledger.sequence : Number(ledger.sequence);
  const protocolVersion = typeof ledger.protocol_version === 'number'
    ? ledger.protocol_version
    : Number(ledger.protocol_version);
  const closedAt = typeof ledger.closed_at === 'string' ? ledger.closed_at : '';
  const closedAtMs = Date.parse(closedAt);

  if (!Number.isSafeInteger(sequence) || sequence <= 0 ||
      !Number.isSafeInteger(protocolVersion) || protocolVersion <= 0 ||
      !Number.isFinite(closedAtMs)) {
    throw new Error('HORIZON_LEDGER_INVALID_FIELDS');
  }

  return { sequence, protocolVersion, closedAt: new Date(closedAtMs).toISOString() };
}

/**
 * Read-only 4D heartbeat. It reads only the newest public Mainnet ledger
 * directly from Pi Horizon; it does not depend on Supabase tables, cron or
 * the application's historical transaction mirror.
 */
export async function GET() {
  const fetchedAtUtc = new Date().toISOString();
  try {
    const ledger = await readLatestLedger();
    return NextResponse.json({
      status: 'connected',
      network: 'Pi Mainnet',
      source: 'Pi Mainnet Horizon direct read-only ledger',
      sourceMode: 'direct-horizon',
      data: {
        overview: [{
          latest_ledger_sequence: ledger.sequence,
          latest_ledger_closed_at: ledger.closedAt,
          protocol_version: ledger.protocolVersion,
        }],
        windows: [],
        indexer: [],
      },
      deferred: ['activity_windows', 'historical_activity'],
      unavailable: [],
      fetchedAtUtc,
    }, {
      headers: {
        'Cache-Control': `public, max-age=0, s-maxage=${CDN_CACHE_SECONDS}, stale-while-revalidate=${CDN_STALE_SECONDS}`,
      },
    });
  } catch {
    return NextResponse.json({
      status: 'unavailable',
      network: 'Pi Mainnet',
      source: 'Pi Mainnet Horizon direct read-only ledger',
      sourceMode: 'direct-horizon',
      data: { overview: [], windows: [], indexer: [] },
      deferred: ['activity_windows', 'historical_activity'],
      unavailable: ['horizon_latest_ledger'],
      fetchedAtUtc: new Date().toISOString(),
    }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
