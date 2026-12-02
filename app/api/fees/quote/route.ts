import { NextRequest, NextResponse } from 'next/server';
import { calculatePlatformFeeQuote } from '@/lib/pi-fee-quote.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const amountPi = typeof parsed.value.amountPi === 'string' ? parsed.value.amountPi : '';
  const quote = calculatePlatformFeeQuote(amountPi, Number(process.env.PLATFORM_FEE_BPS ?? '0'));
  if (!quote) return NextResponse.json({ ok: false, error: 'Enter a positive Pi amount with up to 7 decimal places.' }, { status: 400 });
  return NextResponse.json({
    ok: true,
    quote,
    networkFee: {
      included: false,
      estimatePi: null,
      note: 'Pi network transaction fees are protocol-controlled and are not included in this platform service-fee preview.',
    },
    note: 'Preview only. No Pi payment, transfer, or entitlement is created.',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
