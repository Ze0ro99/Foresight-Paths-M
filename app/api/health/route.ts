import { NextResponse } from 'next/server';
import { getPiGatewayReadiness } from '@/lib/pi-readiness.mjs';
import { getGeminiModel } from '@/lib/gemini-config.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const pi = getPiGatewayReadiness();
  const checks = {
    application: 'ok',
    network: pi.network,
    piIdentity: pi.mainnetIdentityReady ? 'mainnet_identity_ready' : 'configuration_incomplete',
    piIdentityMissingRequirements: pi.missingRequirements,
    piSandboxMode: pi.sandboxMode,
    piSessionEncryption: pi.appSessionSecretConfigured ? 'configured' : 'missing',
    piAppValidationKey: pi.piAppValidationKeyConfigured ? 'configured' : 'missing',
    supabase: pi.supabaseUrlConfigured ? 'url_configured' : 'not_configured',
    supabaseServerKeyKind: pi.supabaseServerKeyKind,
    geminiAnalysis: geminiConfigured ? 'api_key_present_not_live_tested' : 'not_configured',
    geminiModel: getGeminiModel(),
    payments: 'disabled',
    a2u: 'disabled',
    signing: 'disabled',
    transfers: 'disabled',
    x402Settlement: 'disabled',
    externalAgentActions: 'disabled',
  };
  const ready = pi.mainnetIdentityReady;
  return NextResponse.json({
    status: ready ? 'operational_with_financial_actions_disabled' : 'operational_setup_incomplete',
    checkedAt: new Date().toISOString(),
    checks,
    note: 'Configuration status only; external identity, AI provider, and upstream availability still require runtime verification.',
  }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
