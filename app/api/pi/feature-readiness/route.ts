import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getMainnetReleaseReadinessSnapshot, getPiPaymentConfiguration } from '@/lib/pi-mainnet-payments.mjs';
import { resolveD1SubscriptionLedger } from '@/lib/db/pi-d1-subscription-runtime.mjs';
import { getPiSubscriptionSalesState } from '@/lib/pi-subscription-maintenance.mjs';

export const runtime = 'nodejs';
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
 * Public, non-sensitive readiness summary. Only aggregate receipt evidence is
 * returned; payment IDs, transaction IDs, UIDs and wallet addresses stay private.
 * D1 is selected only by the explicit Cloudflare Worker rollout switch.
 */
export async function GET() {
  const pi = getPiGatewayReadiness();
  const d1 = await resolveD1SubscriptionLedger();
  const piSessionConfigured = typeof process.env.PI_APP_SESSION_SECRET === 'string' &&
    process.env.PI_APP_SESSION_SECRET.length >= 32;
  const backendReadiness = d1.enabled
    ? d1.ready
      ? await d1.ledger!.getReadinessSnapshot().catch(() => unavailableSnapshot())
      : unavailableSnapshot()
    : await getMainnetReleaseReadinessSnapshot().catch(() => unavailableSnapshot());
  const { subscriptionLedgerReady, creatorRightsRegistryReady, paymentEvidence } = backendReadiness;
  const ledgerAvailable = backendReadiness.availability === 'available';
  const config = getPiPaymentConfiguration(process.env, {
    ledgerReadyOverride: d1.enabled ? d1.ready : null,
  });
  const paymentConfigured = d1.enabled
    ? pi.mainnetIdentityReady && config.configured
    : pi.paymentsEnabled;
  const paymentEvidenceStatus = !paymentEvidence.checked
    ? 'unavailable'
    : paymentEvidence.verified
      ? 'verified'
      : 'not_verified';
  const sales = getPiSubscriptionSalesState();
  // New sales stay closed while subscription maintenance is active, even when
  // payment configuration and the ledger are ready. Existing entitlements and
  // reconciliation of already-approved payments are unaffected.
  const checkoutEnabled = paymentConfigured && subscriptionLedgerReady && sales.salesEnabled;
  const checkoutMode = sales.maintenance
    ? 'maintenance_new_sales_paused'
    : !paymentConfigured
    ? 'disabled'
    : !ledgerAvailable
      ? 'temporarily_unavailable'
      : !subscriptionLedgerReady
        ? 'ledger_not_ready'
        : 'gated_mainnet_checkout';
  const missingRequirements = d1.enabled
    ? [
        ...(!pi.mainnetIdentityReady ? ['Mainnet Pi identity/session configuration'] : []),
        ...(!config.enabled ? ['PI_MAINNET_PAYMENTS_ENABLED=true'] : []),
        ...(!config.mainnetApproved ? ['PI_MAINNET_PAYMENTS_APPROVED=true after owner approval'] : []),
        ...(!config.apiKey ? ['Pi Platform server API key'] : []),
        ...(!/^G[A-Z2-7]{55}$/.test(config.walletAddress) ? ['Verified Pi app receiving wallet'] : []),
        ...(!d1.ready ? ['D1 subscription ledger schema and append-only triggers'] : []),
      ]
    : pi.paymentRequirements;
  const identityConfigured = pi.mainnetIdentityReady;
  const paymentReadiness = {
    diagnosticsSchemaVersion: 2,
    integrationImplemented: true,
    ledgerBackend: d1.enabled ? 'cloudflare_d1' : 'supabase',
    serverApiKeyConfigured: pi.piApiKeyConfigured,
    receivingWalletAddressConfigured: pi.piAppWalletAddressConfigured,
    portalApprovalFlag: config.mainnetApproved,
    paymentIntentLedgerFlag: d1.enabled ? d1.ready : pi.paymentIntentLedgerFlagReady,
    entitlementLedgerFlag: d1.enabled ? d1.ready : pi.entitlementLedgerEnabled,
    featureFlagEnabled: config.enabled,
    ledgerAvailability: ledgerAvailable ? 'available' : 'unavailable',
    ledgerSchemaReachable: subscriptionLedgerReady,
    paymentEvidenceStatus,
    checkoutEnabled,
    subscriptionsMaintenance: sales.maintenance,
    newSalesEnabled: sales.salesEnabled,
    missingRequirements: sales.maintenance ? [...missingRequirements, 'Explicit owner approval to reopen new subscription sales'] : missingRequirements,
    livePiBrowserTransactionVerified: paymentEvidence.verified,
    completedMainnetPaymentRecorded: paymentEvidence.verified,
    paymentEvidenceChecked: paymentEvidence.checked,
    firstCompletedPaymentAtUtc: paymentEvidence.completedAt,
  };

  return NextResponse.json({
    status: identityConfigured ? 'operational_with_restricted_features' : 'setup_incomplete',
    checkedAt: new Date().toISOString(),
    features: {
      piIdentity: { configured: identityConfigured, runtimeVerified: false },
      piSession: {
        configured: piSessionConfigured,
        minimumLengthSatisfied: piSessionConfigured,
      },
      piU2aPayments: paymentReadiness,
      monthlySubscription: {
        ledgerReady: subscriptionLedgerReady,
        checkoutEnabled,
        subscriptionsMaintenance: sales.maintenance,
        newSalesEnabled: sales.salesEnabled,
        mode: checkoutMode,
        billing: 'one_time_30_day_pass_manual_renewal',
        nativeRecurringSubscription: false,
      },
      creatorRights: {
        registryReady: creatorRightsRegistryReady,
        mode: 'ownership_attestation_and_revocable_consent',
        legalOwnershipVerified: false,
      },
      agentWorkbench: { mode: 'read_only_simulation', externalActionsEnabled: false },
      microEconomy: { mode: 'simulation_only', liveBalancesEnabled: false, transfersEnabled: false, piPaymentsEnabled: false },
    },
    note: !ledgerAvailable
      ? 'The private Mainnet subscription ledger is currently unreachable. Existing payment receipts and entitlements have not been assessed; the selected private ledger cannot be checked, and this must not be interpreted as an empty or deleted ledger.'
      : paymentEvidence.verified
        ? 'Completed-payment evidence is based on a private server-ledger record created only after Pi Platform completion and transaction read-back verification for a Mainnet U2A payment. It does not prove the current visitor session or identity.'
        : paymentEvidence.checked
          ? 'The selected private ledger was reached, but this aggregate check did not find a completed, read-back-verified Mainnet U2A payment. This does not establish that no historic payments exist in another ledger.'
          : 'Mainnet payment evidence could not be checked. No conclusion about historical payment receipts or entitlements can be drawn.',
  }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
