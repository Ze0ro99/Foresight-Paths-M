import { NextRequest, NextResponse } from 'next/server';
import {
  buildPiPublicWalletPaymentsUrl,
  extractPiPublicWalletNextCursor,
  isPiAccountAddress,
  normalizePiPublicIncomingPayment,
  parsePiWalletActivityCursor,
} from '@/lib/pi-public-wallet-activity.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PUBLIC_CACHE_CONTROL = 'public, max-age=30, s-maxage=60, stale-while-revalidate=300';

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function GET(request: NextRequest) {
  const walletAddress = typeof process.env.PI_APP_WALLET_ADDRESS === 'string'
    ? process.env.PI_APP_WALLET_ADDRESS.trim()
    : '';

  if (!isPiAccountAddress(walletAddress)) {
    return noStore({
      ok: false,
      status: 'unconfigured',
      receivingWalletAddress: null,
      error: 'The public Mainnet receiving wallet is not configured for activity lookup.',
    }, 503);
  }

  const requestedCursor = request.nextUrl.searchParams.get('cursor');
  const cursor = requestedCursor === null ? null : parsePiWalletActivityCursor(requestedCursor);
  if (requestedCursor !== null && cursor === null) {
    return noStore({ ok: false, status: 'invalid_cursor', receivingWalletAddress: walletAddress, error: 'The requested history cursor is invalid.' }, 400);
  }

  let upstream: Response;
  try {
    upstream = await fetch(buildPiPublicWalletPaymentsUrl(walletAddress, cursor), {
      method: 'GET',
      headers: { Accept: 'application/hal+json, application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return noStore({ ok: false, status: 'unavailable', receivingWalletAddress: walletAddress, error: 'Pi Mainnet public activity is temporarily unavailable.' }, 503);
  }

  if (!upstream.ok) {
    return noStore({ ok: false, status: 'unavailable', error: 'Pi Mainnet public activity is temporarily unavailable.' }, 503);
  }

  const payload: unknown = await upstream.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return noStore({ ok: false, status: 'invalid_upstream_response', receivingWalletAddress: walletAddress, error: 'Pi Horizon returned an invalid activity response.' }, 502);
  }

  const embedded = (payload as Record<string, unknown>)._embedded;
  if (!embedded || typeof embedded !== 'object' || Array.isArray(embedded)) {
    return noStore({ ok: false, status: 'invalid_upstream_response', error: 'Pi Horizon returned an invalid activity response.' }, 502);
  }

  const records = (embedded as Record<string, unknown>).records;
  if (!Array.isArray(records) || records.length > 50) {
    return noStore({ ok: false, status: 'invalid_upstream_response', receivingWalletAddress: walletAddress, error: 'Pi Horizon returned an invalid activity page.' }, 502);
  }

  const payments = records
    .map((record) => normalizePiPublicIncomingPayment(record, walletAddress))
    .filter((record): record is NonNullable<typeof record> => record !== null);

  const links = (payload as Record<string, unknown>)._links;
  const nextLink = links && typeof links === 'object' && !Array.isArray(links)
    ? (links as Record<string, unknown>).next
    : null;
  const nextHref = nextLink && typeof nextLink === 'object' && !Array.isArray(nextLink)
    ? (nextLink as Record<string, unknown>).href
    : null;
  const nextCursor = extractPiPublicWalletNextCursor(nextHref, walletAddress);
  const fetchedAtUtc = new Date().toISOString();

  return NextResponse.json({
    ok: true,
    status: 'available',
    network: 'Pi Mainnet',
    receivingWalletAddress: walletAddress,
    source: 'Pi Mainnet Horizon public account payments',
    fetchedAtUtc,
    data: payments,
    pagination: {
      pageSize: 50,
      nextCursor,
      hasMore: nextCursor !== null,
      completeHistoricalArchive: false,
    },
    verification: {
      sourceConfirmedOnChain: true,
      piPlatformPaymentVerified: false,
      appPaymentIntentMatched: false,
      subscriptionEntitlementVerified: false,
      automaticEntitlementGrant: false,
      note: 'A successful public-chain payment operation is not, by itself, proof of an app-approved payment or an active subscription.',
    },
  }, {
    status: 200,
    headers: {
      'Cache-Control': PUBLIC_CACHE_CONTROL,
      'Vercel-CDN-Cache-Control': 's-maxage=60, stale-while-revalidate=300',
    },
  });
}
