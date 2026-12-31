import { NextRequest, NextResponse } from 'next/server';
import { isPiAccountAddress } from '@/lib/pi-public-wallet-activity.mjs';
import {
  buildPiPersonalAccountUrl,
  buildPiPersonalPaymentsUrl,
  normalizePiPersonalAccount,
  normalizePiPersonalPayment,
  summarizePiPersonalPayments,
} from '@/lib/pi-personal-wallet.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Read-only public-chain lookup for the wallet address the user explicitly
// connected in Pi Browser. The address is used transiently for this one
// Horizon read: it is not stored, not logged by this handler, and the
// response is never cached. No signing, transfer or payment is possible
// through this route.
function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function fetchHorizon(url: string) {
  return fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/hal+json, application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
}

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get('address')?.trim() ?? '';
  if (!isPiAccountAddress(address)) {
    return noStore({
      ok: false,
      status: 'invalid_address',
      error: 'A valid Pi public wallet address is required.',
    }, 400);
  }

  let accountResponse: Response;
  let paymentsResponse: Response;
  try {
    [accountResponse, paymentsResponse] = await Promise.all([
      fetchHorizon(buildPiPersonalAccountUrl(address)),
      fetchHorizon(buildPiPersonalPaymentsUrl(address)),
    ]);
  } catch {
    return noStore({
      ok: false,
      status: 'unavailable',
      error: 'Pi Mainnet Horizon is temporarily unavailable.',
    }, 503);
  }

  const fetchedAtUtc = new Date().toISOString();
  const base = {
    network: 'Pi Mainnet',
    source: 'Pi Mainnet Horizon public account and payments',
    fetchedAtUtc,
    readOnly: true,
    signingEnabled: false,
    transfersEnabled: false,
    note: 'On-chain native balance as reported by Horizon. Locked or not-yet-migrated Pi may not be reflected; Pi Browser remains authoritative for the full wallet.',
  };

  // A 404 from Horizon means the account does not exist on Mainnet yet
  // (not created/funded). That is an honest empty state, not a zero
  // balance invented by us and not an error.
  if (accountResponse.status === 404) {
    return noStore({
      ok: true,
      status: 'not_found_on_mainnet',
      ...base,
      account: null,
      payments: [],
      summary: summarizePiPersonalPayments([]),
    });
  }

  if (!accountResponse.ok || !paymentsResponse.ok) {
    return noStore({
      ok: false,
      status: 'unavailable',
      error: 'Pi Mainnet Horizon is temporarily unavailable.',
    }, 503);
  }

  const accountPayload: unknown = await accountResponse.json().catch(() => null);
  const paymentsPayload: unknown = await paymentsResponse.json().catch(() => null);
  const account = normalizePiPersonalAccount(accountPayload, address);
  if (!account) {
    return noStore({
      ok: false,
      status: 'invalid_upstream_response',
      error: 'Pi Horizon returned an invalid account response.',
    }, 502);
  }

  const embedded = paymentsPayload && typeof paymentsPayload === 'object' && !Array.isArray(paymentsPayload)
    ? (paymentsPayload as Record<string, unknown>)._embedded
    : null;
  const records = embedded && typeof embedded === 'object' && !Array.isArray(embedded)
    ? (embedded as Record<string, unknown>).records
    : null;
  if (!Array.isArray(records) || records.length > 20) {
    return noStore({
      ok: false,
      status: 'invalid_upstream_response',
      error: 'Pi Horizon returned an invalid payments response.',
    }, 502);
  }

  const payments = records
    .map((record) => normalizePiPersonalPayment(record, address))
    .filter((record): record is NonNullable<typeof record> => record !== null);

  return noStore({
    ok: true,
    status: 'available',
    ...base,
    account,
    payments,
    summary: summarizePiPersonalPayments(payments),
  });
}
