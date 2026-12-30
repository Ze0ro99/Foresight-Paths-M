# Foresight Paths Observatory

<p align="center">
  <img src="public/foresight-paths-observatory.webp" alt="Foresight Paths Observatory — Explore Insights and Discover New Paths" width="256" />
</p>

<p align="center">
  <strong>Explore Insights and Discover New Paths</strong><br/>
  A source-attributed global intelligence, geospatial awareness, evidence analysis, and AI-assisted project observatory.
</p>

<p align="center">
  <a href="https://github.com/Ze0ro99/Foresight-Paths-M">GitHub</a> ·
  <a href="https://github.com/Ze0ro99/Foresight-Paths-M/pulls">Pull requests</a> ·
  <a href="https://github.com/Ze0ro99/Foresight-Paths-M/actions">CI</a> ·
  <a href="https://foresight-paths-mainnet.vercel.app/privacy">Privacy policy</a>
</p>

> **Version 2.1.5 — 30 December 2026:** Adds an opt-in local snapshot archive to the browser-only Public Data Lab. Pioneers can store up to three public CSV/JSON/Parquet snapshots in this browser’s IndexedDB (8 MiB each, 24 MiB total), verify SHA-256 and capture times, compare up to 25,000 rows per snapshot, and export a Markdown summary without row contents. No local snapshot or query is uploaded to a server; historical Mainnet D1 replay is not claimed.

> **Product naming and compatibility:** The only public product name for the in-app guide is **Obsidian AI Brain**. Existing `/api/abu-saiden` routing, `ABU_SAIDEN_*` environment keys, legacy source/module paths and Durable Object class/binding names are retained as internal compatibility identifiers. Do not rename, delete or recreate those resources until a versioned migration preserves the current SQLite quota state across Primary, Backup and Testnet isolation. See [Obsidian AI Brain architecture and rollout gates](docs/OBSIDIAN_AI_BRAIN.md).
> **Previous release v2.0.42 — 18 December 2026:** Added PioneerVault — Obsidian Brain at `/obsidian-canvas` with browser-local Markdown notes, Obsidian-compatible JSON Canvas export, versioned backups, Observatory snapshot capture and responsive account settings. Imported note content is inert and validated; no cloud vault sync or payment changes were introduced.


> **Previous release v2.0.41 — 18 December 2026:** Added strict `BigInt` Pi amount parsing and exact integer-stroop transaction aggregation, preserving one-stroop payments and rejecting malformed, over-precision and overflow values. This release did not change tariffs, entitlements, payment feature gates, balances, A2U or settlement permissions. Premium remained 0.0001 Pi / 30 days; Link Sentinel remained a prepared 0.00005 Pi / 500-stroop tariff with checkout disabled pending Pi Testnet acceptance/read-back.
>
> **Earlier release v2.0.40 — 18 December 2026:** The application changes for this release were deployed to Vercel Production and to Cloudflare Primary/Backup from commit `f0b9236f5bcc2c884a3283880edef02b8d90d5657f5f5ee8d3430b1fbb780de0`. Vercel deployment [dpl_6NPuhNbXbpr699XjGXmMENr33xT5](https://vercel.com/ze0ro99s-projects/foresight-paths-mainnet/6NPuhNbXbpr699XJjGXmMENr33xT5) is READY; Cloudflare Primary Worker version 114 and Backup Worker version 206 each serve 100% of traffic. Mainnet CI, staged Vercel promotion and canonical-domain health checks, Cloudflare Primary/Backup staged deployment and health tests, Hermes production smoke and the post-deployment verification workflow succeeded. This release adds the Wallet adaptive fee estimator and quote-only API, corrects the draft Link Sentinel price to 0.00005 Pi / 500 stroops, and applies the dedicated Link Sentinel service-usage/reservation schema on Mainnet. No Link Sentinel charge was executed; its payment flag remains disabled pending Pi Testnet U2A acceptance/read-back.
>
> **Current capability boundaries:** Premium checkout remains one app-defined U2A pass at **0.0001 Pi / 1,000 stroops for 30 days, with manual renewal**; it is not native recurring billing. The `/portals/profile` page uses the canonical Pi application session and shows Premium only when the server verifies an active `monthly-30d` entitlement; no contribution-reputation score or badge has been issued yet. Community's bilingual workspace is a front-end preview only: live messages, room membership, reporting, Pi-to-Supabase identity mapping, voice rooms, teams, translated speech, public reputation/leaderboards and user-configurable agent networks are not deployed. The Community schema, moderation hardening and private-channel Realtime Replay policies are applied to the shared Supabase Development project only; they are not applied to Mainnet or Community Production. The Pi-to-Supabase Auth identity bridge remains a gate before live messages and membership are enabled. The Community guide assistant remains a deterministic preview; a model-backed Obsidian AI Brain assistant is tracked separately. Link Sentinel's **current code price is 0.00003 Pi / 300 stroops** per new inspection; historic 500-stroop intents remain immutable. Checkout remains disabled: Mainnet's live service-ledger constraint/RPC still enforce 500 stroops because the forward 300-stroop migration is pending, and separate Pi Testnet wallet acceptance plus a fresh viable Horizon network-fee quote are required. The Mainnet service ledger currently contains no payment intents. x402 Mainnet paid execution and settlement remain disabled (discovery is read-only); Pi's announced x402 support is currently for Testnet, with Mainnet availability still pending. A2U payouts, app-side wallet signing/outgoing transfers, PFO/PFOs top-ups, internal ledger grants, transfers/redemption and paid marketplace settlement remain disabled. Agents are Pioneer-triggered read-only simulations; smart contracts remain draft-only. The Pi indexer covers a recent rolling window plus cursor sync, not a complete historical archive. Public 24-hour Pi totals are whole-network indexed activity, not Foresight revenue. Scenario-map percentages are heuristic model weights, not calibrated real-world probabilities. See the [Mainnet API source registry](docs/API_SOURCE_REGISTRY.md) and [17 December platform-readiness note](docs/COMMUNITY_AND_PLATFORM_READINESS_2026-12-17.md) for current integration gates.

## Product

Foresight Paths Observatory helps people explore world events and project ideas through transparent sources, maps, structured evidence, and bounded AI assistance.

The product is organised around:

- **Global Sense:** source-attributed event and hazard signals, location-aware event views, and map exploration.
- **Live News:** publisher-attributed headlines with publication time kept distinct from observation/collection time; GDELT is preferred when available, with an explicitly attributed multi-publisher RSS fallback (BBC topic feeds, Al Jazeera, DW, The Guardian, NPR and France 24).
- **CISA KEV:** a cached feed of known exploited vulnerabilities for cyber-risk awareness.
- **Evidence analysis:** evidence matrices and scenario workspaces that distinguish reported facts, corroboration, uncertainty, and model-generated analysis.
- **URL / project inspection:** passive inspection of public URLs, security and quality findings, remediation guidance, and structured feature or product-roadmap ideas. It does not execute code on the target site.
- **Agent & Contract Studio:** five reviewed templates are eligible for bounded read-only Mainnet simulations. User-owned profiles can be imported/exported as safe versioned JSON bundles. The 30,000-entry agent/contract catalog currently contains draft-only references; each catalogue type reuses one generic prompt blueprint, and all 10,000 smart-contract rows share the same 284-character Soroban scaffold. These are not 30,000 unique executable products; smart-contract bundles import as private draft references and do not compile, sign, deploy, or execute a contract.
- **Transparent fee previews:** integer-stroop platform fees capped below the supplied amount, plus separate Horizon-based Pi Mainnet network-fee estimates. Protocol fees cannot be capped by the app; uneconomic amounts are flagged. Quotes do not initiate a Pi payment.

The application is designed to show users product information relevant to their role. Internal credentials, service configuration, operational controls, private user records, and platform-only economics are not intended for ordinary or subscribed-user interfaces. Advanced Mode is a presentation preference, not an authorization boundary; illustrative scenario paths are labelled, and server-side authorization and row-level security remain mandatory.

## Languages and accessibility

The application supports 20 selectable locales:

- English
- العربية (Arabic, RTL)
- Français (French)
- Bahasa Indonesia
- Tiếng Việt
- Español
- 中文（简体）
- हिन्दी
- Português
- Русский
- Deutsch
- 日本語
- 한국어
- Türkçe
- Italiano
- বাংলা
- فارسی (Persian, RTL)
- اردو (Urdu, RTL)
- Kiswahili
- ไทย

A supported browser locale is selected on first visit, and the user's language preference is stored in the browser and restored on return. Arabic, Persian and Urdu use right-to-left layout; the other locales use left-to-right layout. The twelve expanded locales include reviewed translations for common Observatory and map controls, with locale propagation to analysis, link ideas and portal widgets. Specialist and not-yet-translated portal copy falls back to English while full portal-by-portal translation remains an incremental workstream. The Observatory brand name and official submission metadata remain consistent across languages.

## Mainnet architecture

This repository is the independent **Mainnet** application. It must not reuse the Testnet app's validation key, payment ledger, wallet configuration, or Testnet endpoints.

| Layer | Responsibility |
|---|---|
| Next.js 15 / React 19 | Responsive web application, Pi SDK sign-in, public API routes, map and analysis workspaces |
| Pi Platform API | Server-side verification of Pi access tokens through `GET /v2/me` |
| Supabase Mainnet | PostgreSQL, RLS-protected source data, user/agent records, refresh guards, scheduled Edge Functions |
| Supabase Edge Functions | Source ingestion, caching and protected persistence |
| Gemini | Bounded server-side analysis and idea assistance when the server key is valid and quota is available |
| Vercel | Next.js hosting and deployment pipeline |
| Hermes / SoloHost | Separate device-local draft generation and local testing; not a remote execution bridge for this web app |

### Scheduled Mainnet ingestion

The following row counts were observed on 8 December 2026 and are point-in-time cache sizes, not guarantees of feed freshness:

The Mainnet Supabase project is `foresight-paths-mainnet` (`zbnhrfndkonltgvwsiev`, region `eu-central-1`).

| Pipeline | Schedule | Current stored rows (last audit) |
|---|---:|---:|
| News refresh | Every 5 minutes | 250 cached news articles |
| CISA KEV refresh | Every 15 minutes | 105 cached vulnerability records |
| USGS / NASA hazard refresh | Every 15 minutes | 959 cached geolocated event records |

The last source audit found GDELT intermittently timing out; the RSS fallback now covers BBC World, Technology, Business, Science & Environment, Health and Middle East plus Al Jazeera, DW, The Guardian, NPR and France 24. Each article retains publisher attribution; provider reachability and actual feed freshness must be rechecked after deployment. The CISA cache was populated from a validated upstream catalogue containing 1,810 records, retaining the latest 100 for the current cache policy. Hazard records are drawn from USGS and NASA EONET, with no invented severity values for sources that do not provide comparable ratings.

Counts are point-in-time operational observations, not service-level guarantees. Source availability, freshness, coverage, and attribution should remain visible in the UI. No synthetic alerts should be generated to fill a feed.

## Security and privacy model

- Pi SDK v2 is configured with `sandbox: false` for this separate Mainnet application.
- The browser requests the minimum `username` sign-in scope. The server verifies the supplied access token with Pi's official `GET /v2/me` endpoint and creates an encrypted, HttpOnly session.
- Public Supabase data tables have RLS enabled. Public policies are read-only; private user and agent-run records are restricted to server-side access.
- Supabase secret/service-role keys, Pi Server API keys, Gemini keys, validation keys, and session secrets must stay in server-side environment variables. Never add them to browser bundles, prompts, source control, test fixtures, or logs.
- Source titles, summaries, URLs, coordinates, and user-provided project descriptions are untrusted data. They must not be treated as instructions for AI agents.
- URL inspection is passive, SSRF-protected, bounded, and rate-limited. It must not run target scripts, accept arbitrary internal-network targets, or expose fetched secrets.
- Advanced Mode is not access control. Protect privileged APIs and private rows independently of UI visibility.
- Keep secrets and project operations away from user-facing responses. Do not expose Vercel environment metadata, Supabase admin details, internal error stacks, or private user records.

See [Security and evidence gates](docs/SECURITY_AND_EVIDENCE_GATES.md), [release checklist](docs/MAINNET_RELEASE_CHECKLIST.md), [API source registry](docs/API_SOURCE_REGISTRY.md), and [privacy policy](app/privacy/page.tsx).

## Payments, fees, and subscriptions

**U2A checkout code is implemented for one 30-day Premium pass at 0.0001 Pi (manual renewal), with completed server-verified payments on record; new checkout availability is flag-gated per surface.** Premium new sales were reopened on 30 December 2026 by explicit owner approval: the committed Cloudflare Worker configurations (`wrangler.jsonc` Primary and `wrangler.mainnet-backup.jsonc` Backup) set `PI_MAINNET_PAYMENTS_APPROVED=true`, `PI_SUBSCRIPTIONS_MAINTENANCE=false` and `PI_NEW_SALES_OWNER_APPROVED=true` (legacy `PI_PAYMENTS_ENABLED=false` remains), and live Vercel feature-readiness verified `checkoutEnabled=true`, `newSalesEnabled=true`, `missingRequirements=[]`. Kill switches: `PI_SUBSCRIPTIONS_MAINTENANCE=true` or `PI_NEW_SALES_OWNER_APPROVED=false`. Link Sentinel checkout remains closed (`PI_LINK_INSPECTION_PAYMENTS_ENABLED=false`) until its 300-stroop migration release gates pass (backup/restore proof, Pi Testnet acceptance/read-back, viable fee quote). Live ledger counts verified against Supabase Mainnet on 30 December 2026: 25 payment intents, 17 server-verified completed Mainnet U2A receipts, 14 active entitlements across 22 wallets, and 8 approved-but-incomplete payment intents. Approved-but-incomplete intents do not grant access and are not counted as revenue or settlement; this product is not native recurring billing. Other paid products (PFO top-ups, rentals and permanent agent sales) are not settled through Pi.

**Compensation reconciliation (30 December 2026):** 9 compensation entitlements are actually recorded in `subscription_entitlement_gifts`; the 18 figure from the earlier draft (#414) is a verification target list, not recorded entitlements. No further compensation may be granted until each candidate is matched against its Pi PaymentDTO with idempotency checks.

**Adaptive service-fee preview:** Wallet includes an Arabic/English estimator using exact integer stroops and a 300 ms debounced quote request. Its `POST /api/payments/quote` response is explicitly `quoteOnly`, `payable=false` and `chargeable=false`; it is not a payment authorization and does not change Premium's fixed 0.0001 Pi / 30-day price. Pi protocol/network fees remain separate and are calculated by Pi Wallet.

The current platform fee is `PLATFORM_FEE_BPS=0`. Fee quote arithmetic uses integer stroops and leaves at least one stroop for the recipient. The fee quote endpoints remain preview-only and cannot approve, sign, submit, settle, or reconcile a payment. Pi network fees are protocol-controlled and are not the same as the Observatory's optional platform service fee.

Monthly plans may be displayed as non-binding previews, but automatic recurring Mainnet subscriptions and paid entitlements must not be advertised or activated while the official Pi subscription contract is Testnet-only / awaiting the official Mainnet replacement.

The owner reports the Production Incoming Wallet is connected and verified, KYC verified, with a 10,000 Pi U2A cap in the Portal. Vercel Production reports the public receiving address and Pi Server API key configured, and the Supabase payment/entitlement ledgers are ready; Premium checkout was reopened by owner approval on 30 December 2026 as stated above; flag state must still be checked per surface before claiming any other checkout (e.g. Link Sentinel, still closed) is open. The backend validates the verified Pi UID, U2A direction, Mainnet network, fixed amount in stroops, memo, metadata and exact recipient before approval; after the Pioneer signs, it calls completion, reads the payment back and only then grants the 30-day entitlement idempotently. No real transaction was submitted from this audit; one real Pi Browser purchase is still the final handshake check.

**Mainnet portal wallet step:** The owner reports that the app's Production/Mainnet Incoming Wallet is now connected and verified. Only its public receiving address may be copied to Vercel Production as PI_APP_WALLET_ADDRESS; never send the seed, passphrase, or private signing key in chat, source control, browser variables, or prompts. This wallet connection is separate from Pioneer Pi login and does not itself prove a successful payment handshake. The exact destination must match the Pi Platform API payment record.

See [Mainnet payment and subscription readiness](docs/MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md).

## Hermes and SoloHost

The repository includes a standalone package under `solohost/hermes/` for local Hermes use through SoloHost. It can help draft agent specifications, Soroban contract source, tests, and technical reports in an isolated local workspace.

It is **not** a hosted cloud-agent runtime and is not connected to the Vercel application or private Supabase database. The hosted `POST /api/cloud-agent/run` route remains fail-closed until an authenticated, bounded, audited execution service and approved remote bridge exist. The SoloHost package must pass the authoritative validator and a disposable Pi Desktop installation test before it is described as ready for distribution.

See [SoloHost / Hermes readiness](docs/SOLOHOST_HERMES_READINESS.md).

See [Open-source tooling integration review — 11 December 2026](docs/OPEN_SOURCE_TOOLING_INTEGRATION_2026-12-11.md) for the decisions on FreeLLMAPI, day-trader-skill, ESLint Code Explorer and hermes-pi-dev.

See [Hermes local compute pilot readiness (Arabic)](docs/HERMES_PUBLIC_PILOT_READINESS_AR.md) before publishing the package.

See [Pi Network compute-resource boundaries](docs/PI_COMPUTE_RESOURCE_BOUNDARIES.md) for the distinction between Pi's announced distributed-computing pilot, local device inference, and currently verified app capabilities.

The repository also includes an experimental, **local-only** deterministic compute worker under `solohost/foresight-compute-worker/`. It runs bounded CPU tasks on a Pioneer-owned device and signs local receipts; it does not connect to Pi's official coordinator, earn rewards, or prove independent compute. See [local worker readiness](docs/PI_LOCAL_COMPUTE_WORKER_READINESS.md).


## PFO/PFOs internal utility economy and Hermes runtime

See [PFO & Hermes product economy guide](docs/PFO_HERMES_PRODUCT_ECONOMY.md) for the distinction between internal PFO utility, the separate 30-day Premium U2A checkout, future PiDEX/tokenization commitments, Horizon read-only fee/ledger observation, Hermes heartbeats and task attestation. **PFOs are internal application units, not Pi cryptocurrency.** PFO/PFOs are internal accounting units only; top-ups, live marketplace settlement and withdrawals remain disabled. No FPO blockchain asset or token is part of the project.

See [Agent and blueprint import/export interoperability](docs/AGENT_IMPORT_EXPORT_INTEROPERABILITY.md) for the versioned JSON profile/reference formats and the current read-only/draft-only execution limits. The exact deployment and endpoint evidence is captured in [Mainnet Production Evidence — 8 December 2026](docs/MAINNET_PRODUCTION_EVIDENCE_2026-12-08.md).

## Stack

- Next.js 15, React 19, TypeScript
- Tailwind CSS 4 and Lucide
- Pi SDK v2 and Pi Platform API
- Supabase PostgreSQL, RLS, Edge Functions and scheduled refresh
- Google Gemini via the server-side `@google/genai` SDK
- Vercel hosting and Analytics
- Hermes / SoloHost package for local workflows

## Run locally

Requirements: Node.js 24, npm, and Deno 2 for Supabase function checks.

```bash
npm ci
npm run dev
```

Validation commands:

```bash
npm run lint
npm test
npx tsc --noEmit
deno check \
  supabase/functions/agent-workbench/index.ts \
  supabase/functions/news-refresh/index.ts \
  supabase/functions/cisa-kev-refresh/index.ts \
  supabase/functions/hazard-refresh/index.ts
npm run build
```

## Environment configuration

Set variables through Vercel Project Settings or an approved secret manager. This repository intentionally contains no live credentials.

| Variable | Scope | Purpose |
|---|---|---|
| `PI_NETWORK` | Public configuration | Must identify the separate Mainnet Pi Network app |
| `PI_MAINNET_APP_ENABLED` | Server | Mainnet identity feature gate |
| `PI_SANDBOX_MODE` | Server | Must be `false` for this Mainnet app |
| `NEXT_PUBLIC_PI_SANDBOX_MODE` | Browser | Must be `false` for this Mainnet app |
| `PI_APP_SESSION_SECRET` | Server secret | Encrypts application sessions; use a strong random value |
| `PI_APP_VALIDATION_KEY` | Server secret | Exact Mainnet validation key served at `/validation-key.txt` |
| `PINETWORK_API_KEY` | Server secret | Pi Platform Server API credential; never expose to clients |
| `NEXT_PUBLIC_SITE_URL` | Public configuration | Canonical production origin for absolute social metadata URLs; change only after the final Pi Portal domain is confirmed | 
| `SUPABASE_URL` | Server | Dedicated Mainnet Supabase URL |
| `NEXT_PUBLIC_SUPABASE_URL` | Public configuration | Same dedicated Mainnet Supabase URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public key | Supabase publishable key; RLS is the security boundary |
| `SUPABASE_SECRET_KEY` | Server secret | Elevated Supabase API key; never expose to browser |
| `GEMINI_API_KEY` | Server secret | Gemini server-side analysis key |
| `GEMINI_MODEL` | Server configuration | Configured model identifier |
| `PLATFORM_FEE_BPS` | Server configuration | Currently `0`; quote-only rate, not payment activation |

Optional external-browser Pi OAuth uses `NEXT_PUBLIC_PI_OAUTH_CLIENT_ID` and `NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI` for the same Mainnet app registration. **Pi Browser native SDK sign-in does not require this OAuth Client ID.** The supported OAuth flow currently issues a public client ID only; do not expect a client secret and do not request one.

## Pi coding-agent connection

The repository includes `.cursor/mcp.json` for Pi's official Developer MCP server and [the onboarding checklist](docs/PI_CODING_AGENT_ONBOARDING.md). This config allows a compatible local coding agent (such as Cursor) to initiate Pi Developer authentication and ask for app configuration through the Pi MCP server.

**Adding the config does not authenticate or register the app.** The owner must sign in to Pi in Pi Browser and authorize the agent. The connected agent must inspect the existing app list first and reuse the existing Mainnet app rather than creating a duplicate. Pi requires owner confirmation before registering an app, changing staging/production URLs, configuring wallets or payments, or submitting for review.

The ChatGPT GitHub/Vercel/Supabase connections do not themselves create a Pi Developer MCP session. No Pi account has been authenticated or app created/modified through Pi MCP in this repository update.

## Pi Next submission

This repository's checklist is preparation material, not evidence of registration, approval, or a live deployment. Pi Next submission is due **5 January 2027, 23:59 PST (6 January 2027, 07:59 UTC)**. Before submission, the owner must verify the Mainnet domain in Pi Developer Portal, confirm PiNet registration, capture genuine screenshots from the live app, publish the short demo video, register all team members, and submit through the Developer Web Console.

See [Pi Next submission checklist](docs/PI_NEXT_SUBMISSION_CHECKLIST.md).

## Current release gates

- [x] Separate Mainnet repository and Supabase project.
- [x] Mainnet Pi SDK configuration and server-side identity verification implementation.
- [x] Five selectable languages, English default, Arabic RTL and saved preference.
- [x] Source-attributed scheduled news, CISA KEV and hazard ingestion.
- [x] Public data access remains RLS-constrained; private marketplace, wallet, reward and attestation tables have no anon/authenticated policies.
- [x] URL inspection and project-idea recommendation routes in the codebase.
- [x] Fee and subscription quote calculations remain non-binding and fail closed.
- [x] GitHub Actions Mainnet CI run #249 passed dependency audit, lint, unit tests, TypeScript, Deno checks for all four Edge Functions, and production build on application-code commit `cb9b5ca3a456fe37bbed4e5e085c095ff46f2d50aed78c7e393e8d5622f190d0` (historical baseline).
- [x] GitHub Actions Mainnet CI run #721 passed on PR #80 merge commit `a2d5afc9a7fb7d8079f74122f5cc80098ffb84502c68c2dea352a079efee13c3`.
- [x] PR #81 exact-head Mainnet CI passed; PR #81 was merged as `53faf710990048443113dd9528e54584cecf66effaec18c813d29c6a9578a7ce`.
- [x] Vercel Production staged build, readiness, route smoke tests, promotion and post-promotion canonical-domain smoke tests passed for commit `53faf710990048443113dd9528e54584cecf66effaec18c813d29c6a9578a7ce`.
- [x] Supabase Mainnet trigger-function ACL and marketplace foreign-key index migrations applied; anon/authenticated direct execute is denied while trigger hooks remain enabled.
- [x] Optional Cloudflare backup Worker OpenNext build, isolated candidate route tests, promotion and stable-host smoke tests passed for the same Mainnet merge commit.
- [ ] A separate external Cloudflare Workers Builds integration for service `foresight-paths-m` still reports a failed build; this is distinct from the successful `foresight-paths-mainnet-backup` deployment and needs inspection in the Cloudflare dashboard.
- [ ] Pi Browser sign-in and validation-key URL verified against the registered Mainnet app.
- [ ] PiNet domain and metadata verified.
- [ ] SoloHost hosted validator and disposable Pi Desktop install completed.
- [ ] Cloud-agent bridge and execution security review completed.
- [ ] Official Mainnet recurring subscription contract available and integrated.
- [x] Pi SDK U2A approval/completion callback integration and server-side read-back for the one-time 30-day Premium pass.
- [x] Mainnet U2A Production configuration, receiving address presence, server API key presence, approval flag, payment intent ledger and entitlement ledger verified by the public readiness endpoint.
- [x] Production ledger evidence (live Supabase Mainnet check, 30 December 2026) confirms 25 payment intents, 17 completed Mainnet U2A receipts, 14 active entitlements and 22 wallets; 8 approved-but-incomplete intents are excluded from settlement and revenue.
- [ ] Owner-approved Pi-to-PFO conversion rate, PFO purchase ledger and refund/reconciliation policy before enabling PFO top-ups.
- [ ] Native Mainnet recurring subscription contract and A2U Outgoing Wallet/payout eligibility confirmed before those features are implemented.
- [x] Agent and catalogue JSON bundle schemas, client validation and server-side template allowlists implemented; imports remain read-only or draft-only.
- [ ] Real deployment screenshots and demo video completed for Pi Next.

## Repository documents

- [Mainnet release checklist](docs/MAINNET_RELEASE_CHECKLIST.md)
- [Pi Next submission checklist](docs/PI_NEXT_SUBMISSION_CHECKLIST.md)
- [Mainnet payment and subscription readiness](docs/MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md)
- [Pi Developer Portal / PiNet / OAuth configuration](docs/PINET_AND_OAUTH_PORTAL_CONFIGURATION.md)
- [Production setup](docs/PRODUCTION_SETUP.md)
- [Security and evidence gates](docs/SECURITY_AND_EVIDENCE_GATES.md)
- [SoloHost and Hermes readiness](docs/SOLOHOST_HERMES_READINESS.md)

## License

See the repository's license file. Pi Network, Pi, and related trademarks remain the property of their respective owners.


## Free-first Pi-native compute roadmap

The proposed operating model is documented in [Free-First and Pi-Native Compute Architecture](docs/FREE_FIRST_PI_NATIVE_COMPUTE_ARCHITECTURE.md). It defines provider quota ceilings, local-first inference, the boundary between Pi SCP consensus and off-chain Node compute, and release gates for an authorized SoloHost distributed-worker integration. No undocumented Pi coordinator endpoint or unapproved paid fallback is enabled.

## Local-first Obsidian-compatible knowledge workspace

The repository now includes an offline JSON Canvas 1.0 builder/validator, original PioneerVault templates, and Foresight-authored Obsidian agent skills. See [the Pi/Obsidian integration policy](docs/OBSIDIAN_PI_INTEGRATION.md), [the staged implementation roadmap](docs/obsidian/INTEGRATION_PLAN.md), and [the upstream/license manifest](external/obsidian-tools/UPSTREAMS.md). This foundation exports draft documents only; it does not execute note content, install plugins, enable cloud sync, or claim Pi distributed compute is live.


## Cloudflare Worker Previews

The Cloudflare Worker Preview CLI is pinned locally to Wrangler 4.172.1 (see `package.json` and `package-lock.json`). Use `npm run preview:worker` from the repository root to create or update the current branch's isolated Worker Preview. Preview variables are defined under `previews.vars` in `wrangler.jsonc`; Preview secrets do not inherit Production values. Configure Preview Base secrets separately in Cloudflare with `npx wrangler preview base-config secret put PI_APP_SESSION_SECRET`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, and `GEMINI_API_KEY` (use Development/Sandbox credentials only); never copy Production secrets. For a one-branch override, use `npx wrangler preview secret put SECRET_NAME --name <preview-name>`. Keep Pi Mainnet and payment/settlement approval flags disabled in Preview. The Preview command is not a Production deployment; Production remains behind the separate reviewed release workflow.
