import { NextRequest, NextResponse } from 'next/server';
import { calculateSubscriptionFeePreview } from '@/lib/pi-fee-quote.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const pricePi = typeof parsed.value.pricePi === 'string' ? parsed.value.pricePi : '';
  const periods = typeof parsed.value.periods === 'string' || typeof parsed.value.periods === 'number'
    ? parsed.value.periods
    : '1';
  const quote = calculateSubscriptionFeePreview(pricePi, periods, Number(process.env.PLATFORM_FEE_BPS ?? '0'));
  if (!quote) return NextResponse.json({ ok: false, error: 'Enter a valid positive Pi amount and between 1 and 120 illustrative billing periods.' }, { status: 400 });
  return NextResponse.json({
    ok: true,
    quote,
    networkFee: {
      included: false,
      estimatePi: null,
      note: 'Pi network transaction fees are protocol-controlled and cannot be quoted as a fixed platform fee here.',
    },
    note: 'Illustrative quote only. The current reviewed contract designs do not establish a platform-fee split, and Mainnet recurring billing is unavailable until Pi publishes and enables its Mainnet subscription contract. No payment, allowance, or entitlement is created.',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
