import { NextResponse } from 'next/server';
import {
  DOLLAR_STRESS_MAX_AGE_DAYS,
  DOLLAR_STRESS_SOURCES,
  DOLLAR_STRESS_WEIGHTS,
  FX_BASKET_CURRENCIES,
  fetchDollarStressIndex,
} from '@/lib/dollar-stress-index.mjs';

export const runtime = 'nodejs';
export const maxDuration = 10;

/**
 * Descriptive dollar-stress gauge from free public sources (ECB reference
 * rates via Frankfurter, Kraken public PAXG/USDT, US Treasury Fiscal Data).
 * Methodology, weights and inputs are echoed so the score is reproducible.
 * It is not a collapse probability, a forecast, or financial advice.
 * Sources update daily (stablecoin par intraday), so a shared 1-hour cache
 * keeps upstream load negligible on free tiers.
 */
export async function GET() {
  try {
    const { components, combined } = await fetchDollarStressIndex({ timeoutMs: 4000 });

    const staleComponents = Object.entries(components)
      .filter(([, value]) => value !== null && (value as { stale?: boolean }).stale)
      .map(([id]) => id);
    if (!combined) {
      return NextResponse.json(
        {
          status: 'unavailable',
          errorCode: 'DOLLAR_STRESS_INSUFFICIENT_COMPONENTS',
          availableComponents: Object.entries(components)
            .filter(([, value]) => value !== null && !(value as { stale?: boolean }).stale)
            .map(([id]) => id),
          staleComponents,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(
      {
        // Partial (missing or stale-excluded components) is declared.
        status: combined.partial ? 'partial' : 'connected',
        fetchedAtUtc: new Date().toISOString(),
        index: combined,
        components: Object.fromEntries(
          Object.entries(components).map(([id, value]) => [
            id,
            value === null
              ? { available: false, weight: DOLLAR_STRESS_WEIGHTS[id as keyof typeof DOLLAR_STRESS_WEIGHTS], source: DOLLAR_STRESS_SOURCES[id as keyof typeof DOLLAR_STRESS_SOURCES], maxAgeDays: DOLLAR_STRESS_MAX_AGE_DAYS[id as keyof typeof DOLLAR_STRESS_MAX_AGE_DAYS] }
              : {
                  // A stale component stays visible with its asOf and age,
                  // but available:false for scoring: it was excluded.
                  available: !(value as { stale?: boolean }).stale,
                  weight: DOLLAR_STRESS_WEIGHTS[id as keyof typeof DOLLAR_STRESS_WEIGHTS],
                  effectiveWeight: combined.effectiveWeights[id] ?? null,
                  source: DOLLAR_STRESS_SOURCES[id as keyof typeof DOLLAR_STRESS_SOURCES],
                  ...value,
                },
          ]),
        ),
        methodology: {
          fxBasket:
            'Equal-weight USD depreciation vs ' + FX_BASKET_CURRENCIES.join(', ') +
            ' (ECB reference rates). Score = 0.6*clamp(50+5*depreciation30d%) + 0.4*clamp(50+2.5*depreciation90d%).',
          gold: 'PAXG/USD daily closes (gold-backed token proxy). Score = 0.6*clamp(50+2.5*change30d%) + 0.4*clamp(50+1.25*change90d%).',
          publicDebt: 'Total US public debt YoY growth. Score = clamp((growth%-2)*12.5): 2%/yr=0, 6%/yr=50, 10%/yr=100.',
          stablecoinPar: 'USDT/USD deviation below par. Score = clamp((deviation%-0.05)/0.45*100): <=0.05%=0, 0.5%=100.',
          bands: 'calm <35, watch 35-55, elevated 55-70, high 70-85, severe >=85.',
          missingComponents: 'Weights renormalize over available components and coverage is reported; fewer than two components (or no market component) returns unavailable.',
          freshness: 'Each component has a maximum age in days (fxBasket 7, gold 4, publicDebt 14, stablecoinPar 1). A component older than its bound is labelled stale, excluded from the score, and the index is partial; it is never silently carried at a frozen value.',
        },
        disclaimer:
          'Descriptive stress gauge from public data only. Not a collapse probability, forecast, Pi/PFO price, or financial advice.',
      },
      {
        headers: {
          'Cache-Control': combined.partial
            ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=300'
            : 'public, max-age=0, s-maxage=3600, stale-while-revalidate=3600',
          'Vercel-CDN-Cache-Control': combined.partial
            ? 'public, s-maxage=300, stale-while-revalidate=300'
            : 'public, s-maxage=3600, stale-while-revalidate=3600',
        },
      },
    );
  } catch {
    return NextResponse.json(
      { status: 'unavailable', errorCode: 'DOLLAR_STRESS_FETCH_FAILED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
