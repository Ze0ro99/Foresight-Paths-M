import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getMainnetReleaseReadinessSnapshot } from '@/lib/pi-mainnet-payments.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public, non-sensitive release-readiness summary. It reports configuration,
 * schema availability and whether the private ledger contains a completed,
 * server-verified Mainnet U2A payment. It never exposes credentials, balances,
 * creator records, payment identifiers, or private user information.
 */
export async function GET() {
  const pi = getPiGatewayReadiness();
  const sessionSecret = process.env.PI_APP_SESSION_SECRET;
  const piSessionConfigured = typeof sessionSecret === 'string' && sessionSecret.length >= 32;
  const backendReadiness = await getMainnetReleaseReadinessSnapshot().catch(() => ({
    availability: 'unavailable',
    subscriptionLedgerReady: false,
    creatorRightsRegistryReady: false,
    paymentEvidence: { checked: false, verified: false, completedAt: null },
  }));
  const { subscriptionLedgerReady, creatorRightsRegistryReady, paymentEvidence } = backendReadiness;
  const ledgerAvailable = backendReadiness.availability === 'available';
  const paymentEvidenceStatus = !paymentEvidence.checked
    ? 'unavailable'
    : paymentEvidence.verified
      ? 'verified'
      : 'not_verified';

  const checkoutEnabled = pi.paymentsEnabled && subscriptionLedgerReady;
  const checkoutMode = !pi.paymentsEnabled
    ? 'disabled'
    : !ledgerAvailable
      ? 'temporarily_unavailable'
      : !subscriptionLedgerReady
        ? 'ledger_not_ready'
        : 'gated_mainnet_checkout';
  const identityConfigured = pi.mainnetIdentityReady;
  const paymentReadiness = {
    diagnosticsSchemaVersion: 1,
    integrationImplemented: true,
    serverApiKeyConfigured: pi.piApiKeyConfigured,
    receivingWalletAddressConfigured: pi.piAppWalletAddressConfigured,
    portalApprovalFlag: pi.mainnetPaymentsApproved,
    paymentIntentLedgerFlag: pi.paymentIntentLedgerFlagReady,
    entitlementLedgerFlag: pi.entitlementLedgerEnabled,
    featureFlagEnabled: pi.paymentFlagEnabled,
    ledgerAvailability: ledgerAvailable ? 'available' : 'unavailable',
    ledgerSchemaReachable: subscriptionLedgerReady,
    paymentEvidenceStatus,
    checkoutEnabled,
    missingRequirements: pi.paymentRequirements,
    livePiBrowserTransactionVerified: paymentEvidence.verified,
    completedMainnetPaymentRecorded: paymentEvidence.verified,
    paymentEvidenceChecked: paymentEvidence.checked,
    firstCompletedPaymentAtUtc: paymentEvidence.completedAt,
  };

  return NextResponse.json({
    status: identityConfigured ? 'operational_with_restricted_features' : 'setup_incomplete',
    checkedAt: new Date().toISOString(),
    features: {
      piIdentity: {
        configured: identityConfigured,
        runtimeVerified: false,
      },
      piSession: {
        configured: piSessionConfigured,
        minimumLengthSatisfied: piSessionConfigured,
      },
      piU2aPayments: paymentReadiness,
      monthlySubscription: {
        ledgerReady: subscriptionLedgerReady,
        checkoutEnabled,
        mode: checkoutMode,
        billing: 'one_time_30_day_pass_manual_renewal',
        nativeRecurringSubscription: false,
      },
      creatorRights: {
        registryReady: creatorRightsRegistryReady,
        mode: 'ownership_attestation_and_revocable_consent',
        legalOwnershipVerified: false,
      },
      agentWorkbench: {
        mode: 'read_only_simulation',
        externalActionsEnabled: false,
      },
      microEconomy: {
        mode: 'simulation_only',
        liveBalancesEnabled: false,
        transfersEnabled: false,
        piPaymentsEnabled: false,
      },
    },
    note: !ledgerAvailable
      ? 'The private Mainnet subscription ledger is currently unreachable. Existing payment receipts and entitlements have not been assessed; this response must not be interpreted as an empty or deleted ledger.'
      : paymentEvidence.verified
        ? 'The completed-payment evidence flag is based on a private server-ledger record created only after Pi Platform completion and transaction read-back verification for a Mainnet U2A payment. It does not prove the current visitor\'s Pi Browser session or identity, legal ownership, or on-chain token issuance.'
        : paymentEvidence.checked
          ? 'The private ledger was reached, but no completed, read-back-verified Mainnet U2A payment evidence was verified by this aggregate check. This does not prove the current visitor\'s Pi Browser authentication, legal ownership, or on-chain token issuance.'
          : 'Mainnet payment evidence could not be checked. No conclusion about historical payment receipts or entitlements can be drawn.',
  }, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
