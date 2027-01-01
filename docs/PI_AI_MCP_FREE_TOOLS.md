# Pi-native AI, MCP and free-tier tooling — design and guardrails

Status: design + implemented guardrails, 2026-12-30. Nothing here enables
Mainnet A2U, x402 settlement, recurring subscriptions, or any paid service.

## What "PiRC" and "402" actually are (official sources)

- **PiRC** = "Pi Request for Comment", the Pi Core Team's design-proposal
  repository: https://github.com/PiNetwork/PiRC (PiRC1 ecosystem tokens /
  Launchpad, PiRC2 subscription contract interface). Community forks add
  non-official content; only the PiNetwork repository is authoritative.
- **x402** = the HTTP `402 Payment Required` payment protocol. Pi announced
  support on **Testnet only** for programmatic Test-Pi payments by AI agents
  and apps, with its specification under review at the x402 Foundation and
  Mainnet details to be announced later
  (https://minepi.com/blog/ecosystem-summit-begins/). There is no official
  Pi x402 facilitator/SDK for developers yet, so x402 settlement is
  hard-disabled in this app: there is no feature flag or environment
  variable that enables it, and discovery stays read-only. It must not be
  presented as live Mainnet settlement.

## Official Pi repositories that matter for this app

| Repository | Use here |
| --- | --- |
| PiNetwork/PiRC | Token/subscription design reference |
| PiNetwork/SmartContracts | Soroban subscription contract (Testnet; v1 replaced before Mainnet) |
| pi-apps/pi-platform-docs, pi-apps/demo, pi-apps/pi-nodejs | Platform API, demo flows, backend A2U/subscriptions (Testnet) |
| PiCoreTeam/pi-node-docker | Pi Node Docker image (separate from SoloHost) |
| pi-node/solohost | SoloHost package contract, validator, Hermes/OpenClaw examples |
| developers.minepi.com/mcp | Official Pi developer MCP server — app registration/setup with human confirmation; a development tool, not a user-facing feature |

Most other `pi-apps/*` repositories are community-maintained, not Core Team.

## AI that runs on Pi capabilities, without paid external APIs

Three layers, honestly labelled:

0. **Deterministic in-app engine (live today).** The analysis that users can
   buy with U2A runs in this app's own code. No external AI API is required
   for the paid path, so there is no per-request vendor cost and no data
   leaves to an AI provider.
1. **Local SoloHost worker (operator hardware).** Hermes / the Foresight
   compute worker run on the operator's own machine via SoloHost, with a
   small open local model. It may draft reports using read-only MCP tools.
   It never holds wallet seeds, Pi Server API keys, Supabase elevated
   credentials, or session tokens, and it cannot sign, transfer, or settle.
   Inference cost is the operator's hardware/electricity, recovered inside
   the Pi price of the feature — it is not "Pi network compute", and this
   app does not claim otherwise: Pi does not currently offer a public,
   documented general-purpose compute market for apps.
2. **Pi payment gate (live pattern).** Features unlock only after the
   server verifies `/complete` with the Pi Platform API. Prices are in Pi
   (plus the network fee the wallet shows). Subscriptions (Soroban) and
   x402 remain Testnet experiments until Pi announces Mainnet availability;
   A2U payouts and ad rewards require Pi Core Team approval.

Safety rails: fail-closed flags, spend caps, idempotent approve/complete,
reconciliation of incomplete payments before any new charge, audit journal,
and no autonomous external actions.

## Environments

- **Testnet**: separate registered app, sandbox SDK, Test-Pi. Subscriptions
  and x402 experiments live here.
- **Mainnet**: this repository. U2A Premium only; everything else disabled
  until separately reviewed and approved by the owner (and Pi where required).
- **Pi Next / hackathon**: judges must be able to open the app (PiNet),
  read the privacy policy, and try the free surface without paying; paid
  features explain themselves honestly when checkout is closed.

## Free-tier-only tooling rules

- Supabase / Vercel / Cloudflare: stay on free quotas; no upgrades, no paid
  add-ons. Public GETs must not write to Supabase per request (memory gate +
  scheduled refresh), public data is cached, polling pauses when hidden.
- Maps: MapLibre (BSD-3) + OpenFreeMap; no Mapbox/Google keys. Nominatim
  public endpoint is rate-limited (1 req/s for the whole app) — queue+cache
  if ever used.
- MCP: this app's `/api/mcp` is read-only public data with rate limiting and
  a short cache. Reference MCP servers are for local development only.
- Rejected because they cost money or break free terms: paid AI APIs as a
  required dependency, Mapbox/Google Maps, Supabase/Vercel paid upgrades,
  Open-Meteo for commercial features (non-commercial free tier).
