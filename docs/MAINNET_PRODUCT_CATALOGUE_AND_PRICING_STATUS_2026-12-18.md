# Mainnet Product Catalogue and Pricing Status — 2026-12-18

## Price and enablement register

| Product or service | Mainnet amount / formula | Operational state | Payment rule |
|---|---:|---|---|
| Premium membership | 1,000 stroops = 0.0001 Pi / 30 days | Existing U2A flow; manual renewal | Grant only after Pi Platform completion and server-side payment readback |
| Link Sentinel | 500 stroops = 0.00005 Pi / completed inspection | Price defined; Mainnet service-payment gate disabled | No scan is delivered or charged while disabled |
| Marketplace listings | 100 PFO / effort unit; +25 bps per unique renter up to 1,000 bps; seller markup cap 1,500 bps | Reference policy stored; no active payable listing verified in the current catalogue audit | Reference quote is non-payable until listing and approval gates pass |
| Agent catalogue templates | No approved unit price | 30,000 drafts; all awaiting owner approval; Testnet/Mainnet disabled | Do not assign or collect a draft-template price |
| Adaptive platform fee | 10 bps of value + 5 stroops per effort unit; minimum one stroop | Quote-only; effort estimate is client-supplied and untrusted | \`quoteOnly=true\`, \`payable=false\`, \`chargeable=false\`; no collection |
| Pi network fee | Ledger-dependent; fetched separately from Pi Horizon | Read-only estimate | Final wallet signing view is authoritative; not a Foresight product price |
| Observatory, analytics, news, AI, cyber and 4D tools | No separate per-action amount approved in Mainnet product register | Access follows current app entitlements and feature gates | Do not label gated actions free or create a charge without a versioned approval |
| Community text | No approved separate usage amount | Community OIDC/schema gates remain closed on Mainnet | No community service payment is enabled |
| Voice rooms | No approved price | P2P voice migration and voice UI remain Dev-only; no SFU/TURN/recording on Mainnet | Do not activate a billable provider or fallback |
| Hermes local inference | No hosted Foresight service tariff | Runs on the user's configured local resources | Device resource use is distinct from platform billing |
| PFOs points | Internal application points/rewards ledger | Not Pi coin and not a Pioneer wallet balance | Never present as Pi or exchangeable Pi without an approved conversion contract |

## Marketplace reference formula

\`base = effort_units × 100 PFO\`

\`demand_bps = min(unique_renters × 25, 1000)\`

\`seller_bps = min(requested_markup_bps, 1500)\`

\`reference_price = ceil(base × (10000 + demand_bps + seller_bps) / 10000)\`

This formula is a reference illustration for eligible marketplace listings only. The 30,000 draft templates remain unpriced because the catalogue's own \`price_per_compute_unit_pfos\` policy field is NULL and \`policy_status='awaiting_owner_approval'\`. The marketplace reference formula must not be used to silently assign prices to those templates.

## Free-quota controls

- Do not select a vendor plan that allows automatic paid overage unless the project has a verifiable hard cap or billing stop.
- Free-tier resource limits are not treated as permission to exceed quota or incur overage.
- P2P voice uses no SFU or paid TURN fallback; connection failure must be shown rather than relayed to a billable service.
- External AI and translation services are not invoked by the pricing page or a background timer.
- Price display, quotes, payment intents, U2A payment completion, and entitlement grants are separate states. A displayed amount never authorizes a charge.

## Pi token and payment rule

Pi user access tokens come from the Pi SDK in Pi Browser. The backend verifies the token against Pi Platform \`/v2/me\`; it must not mint or fabricate a Pi access token, trust a browser-supplied UID, or expose the server API key. U2A service is completed only after the approved Pi Platform payment lifecycle and server-side readback.
