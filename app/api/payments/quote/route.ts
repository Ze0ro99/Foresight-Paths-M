import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { calculateAdaptiveFeeQuote } from '@/lib/pi-adaptive-fee-quote.mjs';
import { readBoundedJsonObject } from '@/lib/bounded-json.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 2048);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const amount = typeof parsed.value.amount === 'string'
    ? parsed.value.amount
    : typeof parsed.value.amountPi === 'string' ? parsed.value.amountPi : '';
  const utilityActionId = typeof parsed.value.utilityActionId === 'string' ? parsed.value.utilityActionId.trim() : '';
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(utilityActionId)) {
    return NextResponse.json({ ok: false, error: 'A valid utilityActionId is required.' }, { status: 400 });
  }
  const quote = calculateAdaptiveFeeQuote(amount, parsed.value.effortUnits);
  if (!quote) return NextResponse.json({ ok: false, error: 'Use a positive Pi amount with up to 7 decimals and bounded integer effort units.' }, { status: 400 });
  const quotedAt = new Date();
  const expiresAt = new Date(quotedAt.getTime() + 30000);
  return NextResponse.json({
    ok: true,
    quoteId: randomUUID(),
    utilityActionId,
    quotedAt: quotedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    quoteSignature: null,
    ...quote,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
