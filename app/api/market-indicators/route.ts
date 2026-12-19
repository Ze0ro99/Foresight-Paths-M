import { NextResponse } from 'next/server';
import { fetchMarketTickersWithFallback } from '@/lib/market-indicators.mjs';

export const runtime = 'nodejs';
export const maxDuration = 10;

export async function GET() {
  try {
    const result = await fetchMarketTickersWithFallback({ timeoutMs: 2500 });
    const { markets } = result;

    if (markets.length === 0 || !result.sourceHost || !result.provider) {
      return NextResponse.json(
        { status: 'unavailable', errorCode: result.errorCode || 'MARKET_SOURCE_UNAVAILABLE' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const updatedAtUtc = markets.reduce(
      (latest, item) => item.observedAtUtc > latest ? item.observedAtUtc : latest,
      markets[0].observedAtUtc,
    );

    const sourceLabel = result.provider === 'kraken'
      ? 'Kraken public 24-hour ticker'
      : 'Binance Spot public 24-hour ticker';

    return NextResponse.json(
      {
        status: 'connected',
        source: sourceLabel + ' (' + result.sourceHost + ')',
        marketWindow: '24h',
        fetchedAtUtc: new Date().toISOString(),
        updatedAtUtc,
        markets,
        measurement: '24-hour percentage movement only',
        disclaimer: 'Directional indicators only; not Pi, PFO, or PFOs prices, balances, or platform revenue.',
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300',
        },
      },
    );
  } catch {
    return NextResponse.json(
      { status: 'unavailable', errorCode: 'MARKET_FETCH_FAILED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
