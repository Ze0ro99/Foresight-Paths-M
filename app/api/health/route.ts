import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getGeminiModel } from '@/lib/gemini-config.mjs';
import { getCompletedMainnetPaymentEvidence, isPiSubscriptionLedgerReady } from '@/lib/pi-mainnet-payments.mjs';

export const dynamic = 'force-dynamic';

/**
 * Public health response: expose service-level states only, never secret names,
 * key formats, missing environment variable names, or internal credential details.
 */
export async function GET() {
  const pi = getPiGatewayReadiness();
  const [ledgerReady, paymentEvidence] = await Promise.all([
    isPiSubscriptionLedgerReady(),
    getCompletedMainnetPaymentEvidence(),
  ]);
  const paymentsReady = pi.paymentsEnabled && ledgerReady;
  const completedU2aPaymentRecorded = paymentsReady && paymentEvidence.verified;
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
      payments: !paymentsReady ? 'disabled' : completedU2aPaymentRecorded ? 'mainnet_u2a_payment_recorded' : 'configured_not_runtime_verified',
      subscriptions: !paymentsReady
        ? 'preview_only'
        : completedU2aPaymentRecorded
          ? 'manual_monthly_pass_with_completed_record'
          : 'manual_monthly_purchase_ready_for_verification',
      a2u: 'disabled',
      signing: 'disabled',
      transfers: 'disabled',
      x402Settlement: 'disabled',
    },
    note: 'A recorded Mainnet U2A status means the private server ledger contains at least one Pi Platform-completed and read-back-verified payment. It does not prove the current visitor session. Only the one-time 30-day U2A pass is enabled; A2U, wallet signing/transfers, PFO settlement and x402 remain disabled.',
  }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
