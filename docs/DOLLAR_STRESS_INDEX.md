# Dollar & economy stress gauge

`GET /api/dollar-stress-index`, shown at the top of `/portals/market-analytics`.

A descriptive 0–100 gauge of stress in public dollar/economy inputs. It is
**not** a collapse probability, a forecast, a Pi/PFO price, or financial
advice. Every weight and scaling rule is declared in
`lib/dollar-stress-index.mjs` and echoed in the API response, so the score can
be reproduced by hand from the published inputs. Only percentage movements
and scores leave the server; no absolute FX, gold, or debt levels are
returned.

## Components (free, keyless public sources)

| Component | Weight | Source | Scaling |
| --- | --- | --- | --- |
| Currency basket | 40% | ECB daily reference rates via Frankfurter (`api.frankfurter.dev`), USD vs EUR/GBP/JPY/CHF/CNY/CAD/AUD, geometric mean | `0.6·clamp(50+5·depreciation30d%) + 0.4·clamp(50+2.5·depreciation90d%)` |
| Gold proxy | 30% | Kraken public OHLC, PAXG/USD daily closes (gold-backed token, labelled as a proxy, not spot XAU) | `0.6·clamp(50+2.5·change30d%) + 0.4·clamp(50+1.25·change90d%)` |
| US public debt | 20% | US Treasury Fiscal Data, Debt to the Penny (`api.fiscaldata.treasury.gov`) | `clamp((yoyGrowth%−2)·12.5)` — 2%/yr = 0, 6%/yr = 50, 10%/yr = 100 |
| Stablecoin par | 10% | Kraken public ticker, USDT/USD | `clamp((deviationBelowPar%−0.05)/0.45·100)` — ≤0.05% = 0, 0.5% = 100 |

Bands: calm < 35, watch 35–55, elevated 55–70, high 70–85, severe ≥ 85.

## Honesty rules

- Missing components renormalize the remaining weights; the response reports
  `coveredWeight` and `partial: true`, and the panel labels the index partial.
- Fewer than two available components, or no market component (basket/gold),
  returns `503 unavailable` — no number is estimated or carried over.
- Each component carries its source and as-of date; the response carries
  `fetchedAtUtc`. Shared cache is 1 hour (sources are daily; par is
  intraday), keeping free-tier upstream load negligible.
- No DXY series is used: no free, keyless, reliable DXY feed was verified.
  The ECB basket is the declared substitute and is not labelled DXY.
