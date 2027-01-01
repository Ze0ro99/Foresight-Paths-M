import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getGeminiModel } from '@/lib/gemini-config.mjs';
import { getMainnetReleaseReadinessSnapshot, getPiPaymentConfiguration } from '@/lib/pi-mainnet-payments.mjs';
import { resolveD1SubscriptionLedger } from '@/lib/db/pi-d1-subscription-runtime.mjs';
import { getBuildFingerprint } from '@/lib/build-fingerprint.mjs';

export const dynamic = 'force-dynamic';

function unavailableSnapshot() {
  return {
    availability: 'unavailable',
    subscriptionLedgerReady: false,
    creatorRightsRegistryReady: false,
    paymentEvidence: { checked: false, verified: false, completedAt: null },
  };
}

/**
 * Public health response: expose service-level states only, never secrets,
 * wallet addresses, account identifiers or private payment/user data.
 */
export async function GET() {
  const pi = getPiGatewayReadiness();
  const d1 = await resolveD1SubscriptionLedger();
  // Keep application-data health separate from the subscription payment ledger:
  // selecting D1 for payments does not mean Supabase application data is healthy.
  const supabaseReadinessPromise = getMainnetReleaseReadinessSnapshot().catch(() => unavailableSnapshot());
  const paymentLedgerReadinessPromise = d1.enabled
    ? d1.ready
      ? d1.ledger!.getReadinessSnapshot().catch(() => unavailableSnapshot())
      : Promise.resolve(unavailableSnapshot())
    : supabaseReadinessPromise;
  const [supabaseReadiness, paymentLedgerReadiness] = await Promise.all([
    supabaseReadinessPromise,
    paymentLedgerReadinessPromise,
  ]);
  const ledgerReady = paymentLedgerReadiness.subscriptionLedgerReady;
  const ledgerAvailable = paymentLedgerReadiness.availability === 'available';
  const paymentEvidence = paymentLedgerReadiness.paymentEvidence;
  const config = getPiPaymentConfiguration(process.env, {
    ledgerReadyOverride: d1.enabled ? d1.ready : null,
  });
  const paymentsConfigured = d1.enabled
    ? pi.mainnetIdentityReady && config.configured
    : pi.paymentsEnabled;
  const paymentsReady = paymentsConfigured && ledgerReady;
  const completedU2aPaymentRecorded = paymentsReady && paymentEvidence.verified;
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const status = pi.mainnetIdentityReady ? 'operational_with_restricted_features' : 'setup_incomplete';
  return NextResponse.json({
    status,
    // Public build fingerprint only: validated 12-char commit prefix
    // injected at build time (see lib/build-fingerprint.mjs), or
    // 'unknown'. Static process.env references so the build-time value
    // is inlined on every surface; no other env value is exposed.
    build: getBuildFingerprint({
      VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
      WORKERS_CI_COMMIT_SHA: process.env.WORKERS_CI_COMMIT_SHA,
      GITHUB_SHA: process.env.GITHUB_SHA,
      BUILD_SHA: process.env.BUILD_SHA,
    }),
    checkedAt: new Date().toISOString(),
    services: {
      application: 'ok',
      piIdentity: pi.mainnetIdentityReady ? 'configured_not_runtime_verified' : 'setup_required',
      dataBackend: !pi.supabaseUrlConfigured
        ? 'unavailable'
        : supabaseReadiness.availability !== 'available'
          ? 'temporarily_unavailable'
          : 'configured_not_runtime_verified',
      paymentLedger: !ledgerAvailable
        ? 'temporarily_unavailable'
        : !ledgerReady
          ? 'schema_not_ready'
          : d1.enabled ? 'd1_ledger_available' : 'supabase_ledger_available',
      aiAnalysis: geminiConfigured ? 'configured_not_runtime_verified' : 'unavailable',
      aiModel: getGeminiModel(),
      newsAndGlobalSignals: 'source_availability_varies',
      agents: 'user_triggered_read_only_simulation',
      agentExecution: 'simulation',
      agentExternalActions: 'disabled',
      agentWalletSigning: 'disabled',
      smartContracts: 'draft_only',
      payments: !paymentsConfigured
        ? 'disabled'
        : !ledgerAvailable
          ? 'ledger_unavailable'
          : !ledgerReady
            ? 'ledger_not_ready'
            : completedU2aPaymentRecorded
              ? 'mainnet_u2a_payment_recorded'
              : 'configured_not_runtime_verified',
      subscriptions: !paymentsConfigured
        ? 'disabled'
        : !ledgerAvailable
          ? 'ledger_unavailable'
          : !ledgerReady
            ? 'ledger_not_ready'
            : completedU2aPaymentRecorded
              ? 'manual_monthly_pass_with_completed_record'
              : 'manual_monthly_purchase_ready_for_verification',
      u2aUserWalletSignature: paymentsReady
        ? 'required_at_checkout'
        : !paymentsConfigured
          ? 'disabled'
          : 'temporarily_unavailable',
      a2u: 'disabled',
      signing: 'disabled',
      signingScope: 'server_side_a2u_only',
      transfers: 'disabled',
      x402Settlement: 'disabled',
    },
    note: 'The agent workbench supports only Pioneer-triggered read-only simulations; it does not perform autonomous external actions or wallet signing. The one-time 30-day U2A pass requires the Pioneer to authorize and sign in Pi Wallet. A recorded Mainnet U2A status means the selected private receipt ledger contains at least one Pi Platform-completed and read-back-verified payment; it does not prove the current visitor session. A2U payouts, outgoing transfers, PFO settlement and x402 remain disabled.',
  }, {
    status: 200,
    headers: {
      // Public service health is aggregate and non-personal; share briefly to reduce
      // duplicate recovery probes while Supabase PostgreSQL is unavailable.
      'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
    },
  });
}
