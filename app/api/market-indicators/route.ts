import { NextResponse } from 'next/server';
import {
  fetchMarketTickersWithFallback,
  MARKET_INDICATOR_SYMBOLS,
} from '@/lib/market-indicators.mjs';

export const runtime = 'nodejs';
export const maxDuration = 10;

export async function GET() {
  try {
    const result = await fetchMarketTickersWithFallback({ timeoutMs: 1800 });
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

    const sourceLabels = {
      binance: 'Binance Spot public 24-hour ticker',
      kraken: 'Kraken public 24-hour ticker',
      coinbase: 'Coinbase Exchange public 24-hour stats',
    };

    return NextResponse.json(
      {
        status: 'connected',
        source: (sourceLabels[result.provider] || 'Public 24-hour market data') + ' (' + result.sourceHost + ')',
        marketWindow: '24h',
        fetchedAtUtc: new Date().toISOString(),
        updatedAtUtc,
        coverage: {
          availableSymbols: markets.length,
          requestedSymbols: MARKET_INDICATOR_SYMBOLS.length,
          partial: markets.length !== MARKET_INDICATOR_SYMBOLS.length,
        },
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
