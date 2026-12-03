import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getGeminiModel } from '@/lib/gemini-config.mjs';
import { isPiSubscriptionLedgerReady } from '@/lib/pi-mainnet-payments.mjs';

export const dynamic = 'force-dynamic';

/**
 * Public health response: expose service-level states only, never secret names,
 * key formats, missing environment variable names, or internal credential details.
 */
export async function GET() {
  const pi = getPiGatewayReadiness();
  const paymentsReady = pi.paymentsEnabled && await isPiSubscriptionLedgerReady();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const status = pi.mainnetIdentityReady ? 'operational_with_restricted_features' : 'setup_incomplete';
  return NextResponse.json({
    status,
    checkedAt: new Date().toISOString(),
    services: {
      application: 'ok',
      piIdentity: pi.mainnetIdentityReady ? 'configured_not_runtime_verified' : 'setup_required',
      dataBackend: pi.supabaseUrlConfigured ? 'configured_not_runtime_verified' : 'unavailable',
      aiAnalysis: geminiConfigured ? 'configured_not_runtime_verified' : 'unavailable',
      aiModel: getGeminiModel(),
      newsAndGlobalSignals: 'source_availability_varies',
      agents: 'preview_only',
      smartContracts: 'draft_only',
      payments: paymentsReady ? 'configured_not_runtime_verified' : 'disabled',
      subscriptions: paymentsReady ? 'manual_monthly_purchase_ready_for_verification' : 'preview_only',
      a2u: 'disabled',
      signing: 'disabled',
      transfers: 'disabled',
      x402Settlement: 'disabled',
    },
    note: 'Public operational summary only. Configuration status does not prove upstream availability or live Pi Browser authentication.',
  }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
