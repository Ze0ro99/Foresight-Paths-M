import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';
import { fetchMainnetHorizonFeeStats } from '@/lib/pi-horizon-fees.mjs';
import { createFeeAndRoutingQuote } from '@/lib/pi-fee-routing-engine.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const QUOTE_UTILITY_ACTION = 'wallet.fee-estimate-preview';

function deniedExecutionResponse() {
  return NextResponse.json({
    ok: false,
    error: 'PI_EXECUTION_NOT_AVAILABLE_ON_QUOTE_ENDPOINT',
    mode: 'quote_only',
    executionEnabled: false,
    batchSettlementEnabled: false,
    requiredPaymentFlow: 'Pi SDK U2A -> server approval -> Pioneer confirmation in Pi Browser -> server completion',
    message: 'This endpoint cannot create a Pi payment, debit an app balance, sign a transaction, pay out a Pioneer, or execute an on-chain batch.',
  }, {
    status: 409,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * POST /api/quote-and-execute
 *
 * The requested route name is retained for client compatibility, but this
 * release supports action="quote" only. action="execute" is explicitly denied.
 * The route performs no Supabase writes and has no wallet/signing capability.
 */
export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, {
      status: parsed.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const action = typeof parsed.value.action === 'string' ? parsed.value.action : 'quote';
  if (action === 'execute') return deniedExecutionResponse();
  if (action !== 'quote') {
    return NextResponse.json({ ok: false, error: 'UNSUPPORTED_ACTION' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const amountPi = typeof parsed.value.amountPi === 'string' ? parsed.value.amountPi : '';
  const effortUnits = parsed.value.effortUnits ?? 1;
  const utilityActionId = typeof parsed.value.utilityActionId === 'string'
    ? parsed.value.utilityActionId.trim()
    : '';

  if (utilityActionId !== QUOTE_UTILITY_ACTION) {
    return NextResponse.json({ ok: false, error: 'UNSUPPORTED_UTILITY_ACTION' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const feeStats = await fetchMainnetHorizonFeeStats();
  const quote = createFeeAndRoutingQuote({
    amountPi,
    effortUnits,
    feeStats,
    now: new Date(),
  });
  if (!quote) {
    return NextResponse.json({
      ok: false,
      error: 'INVALID_PI_AMOUNT_OR_EFFORT',
      precision: '1 stroop = 0.0000001 Pi',
    }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return NextResponse.json({
    ok: true,
    mode: 'quote_only',
    quoteId: randomUUID(),
    utilityActionId: QUOTE_UTILITY_ACTION,
    quotedAt: new Date().toISOString(),
    serviceQuote: quote.serviceQuote,
    networkFee: quote.networkFee,
    routing: quote.routing,
    illustrativeOutlay: quote.illustrativeOutlay,
    policy: quote.policy,
    quoteOnly: true,
    payable: false,
    chargeable: false,
    executionEnabled: false,
    batchSettlementEnabled: false,
    message: 'Preview only. No payment, balance mutation, reservation, batch, or entitlement is created. Pi Wallet remains authoritative for the final U2A network fee.',
  }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
