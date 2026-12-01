import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const readiness = getPiGatewayReadiness();
  return NextResponse.json({
    service: 'Pi Mainnet identity gateway',
    network: readiness.network,
    status: readiness.status,
    identityReady: readiness.mainnetIdentityReady,
    sandboxMode: readiness.sandboxMode,
    serverSandboxModeMatchesClient: readiness.sandboxSettingsMatch,
    appSessionSecretConfigured: readiness.appSessionSecretConfigured,
    appValidationKeyConfigured: readiness.piAppValidationKeyConfigured,
    missingRequirements: readiness.missingRequirements,
    paymentsEnabled: false,
    paymentEnabled: false,
    paymentFlow: 'disabled',
    a2uEnabled: false,
    signingEnabled: false,
    transfersEnabled: false,
    x402SettlementEnabled: false,
    note: 'Identity verification only. All financial operations are disabled in this release.',
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST() {
  return NextResponse.json({
    verified: false,
    status: 'financial_operations_disabled',
    error: 'Mainnet payment, signing, transfer, and settlement operations are not enabled in this release.',
  }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}
