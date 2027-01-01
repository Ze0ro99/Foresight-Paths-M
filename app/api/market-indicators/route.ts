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

    const providerLabel = (provider: string) => provider === 'coinbase'
      ? 'Coinbase Exchange public 24-hour stats'
      : provider === 'kraken'
        ? 'Kraken public ticker (movement since midnight UTC, not rolling 24h)'
        : 'Binance Spot public 24-hour ticker';
    const contributingProviders = result.providers?.length ? result.providers : [result.provider];
    const sourceLabel = contributingProviders.map(providerLabel).join(' + ');
    const partial = result.partial || markets.length !== MARKET_INDICATOR_SYMBOLS.length;

    return NextResponse.json(
      {
        // Partial coverage is declared, never dressed as fully connected.
        status: partial ? 'partial' : 'connected',
        source: sourceLabel + ' (' + (result.sourceHosts?.join(', ') || result.sourceHost) + ')',
        providers: contributingProviders,
        // Per-symbol window labels ride on each market row; the headline
        // window is 'mixed' whenever a since-midnight-UTC Kraken row is
        // present instead of claiming every row is rolling 24h.
        marketWindow: markets.some((item) => item.window === 'since_midnight_utc') ? 'mixed' : '24h',
        windows: result.windows ?? [],
        fetchedAtUtc: new Date().toISOString(),
        updatedAtUtc,
        oldestObservedAtUtc: result.oldestObservedAtUtc ?? null,
        observationSpreadMs: result.observationSpreadMs ?? null,
        coverage: {
          availableSymbols: markets.length,
          requestedSymbols: MARKET_INDICATOR_SYMBOLS.length,
          partial,
          missingSymbols: result.missingSymbols ?? [],
        },
        markets,
        measurement: 'Percentage movement only; window labelled per symbol (24h rolling, or since midnight UTC for Kraken rows)',
        disclaimer: 'Directional indicators only; not Pi, PFO, or PFOs prices, balances, or platform revenue.',
      },
      {
        headers: {
          // max-age=0 + explicit CDN mirror: without them Vercel
          // consumed s-maxage and left a bare `public` for browsers
          // to heuristically cache (measured live, phase30a).
          'Cache-Control': partial
            ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=60'
            : 'public, max-age=0, s-maxage=300, stale-while-revalidate=300',
          'Vercel-CDN-Cache-Control': partial
            ? 'public, s-maxage=60, stale-while-revalidate=60'
            : 'public, s-maxage=300, stale-while-revalidate=300',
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
