import { NextRequest, NextResponse } from 'next/server';
import { getPiRequestIdentity } from '@/lib/pi-appstudio-request-auth.mjs';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getPiVerificationNote } from '@/lib/pi-verification-status.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { getMainnetReleaseReadinessSnapshot } from '@/lib/pi-mainnet-payments.mjs';

export const dynamic = 'force-dynamic';

const MAX_AUTH_BODY_BYTES = 2048;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET() {
  const readiness = getPiGatewayReadiness();
  const backendReadiness = await getMainnetReleaseReadinessSnapshot();
  const paymentConfigurationReady = readiness.paymentsEnabled;
  const ledgerAvailable = backendReadiness.availability === 'available';
  const paymentsEnabled = paymentConfigurationReady && backendReadiness.subscriptionLedgerReady;
  const paymentEvidence = paymentsEnabled
    ? backendReadiness.paymentEvidence
    : { checked: false, verified: false, completedAt: null };
  return noStore({
    service: 'Pi identity',
    network: 'Pi Network',
    status: readiness.mainnetIdentityReady ? 'configured' : 'setup_incomplete',
    identityReady: readiness.mainnetIdentityReady,
    paymentsEnabled,
    a2uEnabled: false,
    signingEnabled: false,
    transfersEnabled: false,
    x402SettlementEnabled: false,
    note: getPiVerificationNote({
      paymentsEnabled,
      paymentConfigurationReady,
      ledgerAvailable,
      paymentEvidenceChecked: paymentEvidence.checked,
      paymentEvidenceVerified: paymentEvidence.verified,
    }),
  });
}

/** Verify a Pioneer access token only. This route never approves payments or signs transactions. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) {
    return noStore({ verified: false, error: 'Same-origin identity verification is required.' }, 403);
  }

  const parsed = await readBoundedJsonObject(request, MAX_AUTH_BODY_BYTES);
  if (!parsed.ok) return noStore({ verified: false, error: parsed.error }, parsed.status);
  if (parsed.value.action !== 'auth_me') {
    return noStore({
      verified: false,
      status: 'financial_operations_disabled',
      error: 'This endpoint is reserved for identity verification. Use the dedicated, server-verified monthly checkout endpoints for payments.',
    }, 403);
  }

  const identity = await getPiRequestIdentity(request);
  if (!identity) return noStore({ verified: false, error: 'Sign in with Pi once from the app header before using this workspace.' }, 401);

  return noStore({
    verified: true,
    status: 'identity_verified',
    user: identity.user,
    scopes: identity.scopes,
  });
}
