# Mainnet Environment Matrix

**Snapshot:** 2026-12-19 (UTC; live deployment and environment metadata inspected).  
**Repository:** `Ze0ro99/Foresight-Paths-M`  
**Rule:** this document records observed configuration only. Secret values, user identities, payment records and wallet material are deliberately excluded.

## Operational snapshot after PR #524 — 31 December 2026

This snapshot supersedes the 30-Dec-2026 20:38 UTC state below. See [PRODUCTION_AUDIT_2026-12-31_AFTER_PR524.md](./PRODUCTION_AUDIT_2026-12-31_AFTER_PR524.md) for the complete feature-by-feature evidence.

| Area | Current verified state |
|---|---|
| Source | `main=8f1e856a2e31ab4993becfdd1217eb2e687463a76e35cb8c79c64262c5aeeb2f`; PR #524 merged. |
| Vercel | Production deployment `dpl_7pTQBNwURtt7uTaV4N5fN7We94VV` READY on the audited head. |
| Cloudflare | Primary and Backup Workers at 100% traffic on the same SHA. Dedicated Abu Saiden limiter namespaces exist and the Mainnet class is bound to both Workers. |
| Premium | Existing one-time 0.0001 Pi / 30-day U2A pass is open with manual renewal. No payment was initiated. |
| Link Sentinel | **Closed.** Vercel Link flag is absent; Primary/Backup Link flags are false; Mainnet still has a 500-stroop-only constraint; 300-stroop migration and Testnet acceptance/read-back are outstanding. The latest recorded quote says `paymentViable=false`. |
| Community / OIDC | Community page is live, but Mainnet Community schema and Custom OIDC acceptance are not present. OIDC issuer/private-key variable names are absent from Vercel Production metadata. |
| Reputation | PR #524 added the weekly empty-state board; no Mainnet Community event schema or verified-event producer was found. |
| Abu Saiden | Shared limiter namespaces/bindings exist, but shared-limiter readiness and both AI provider gates remain false. |
| Map / signals | Market indicators 7/7; Global Sense and news are explicitly partial. The bounded ADS-B snapshot was returned but its observation timestamp lagged fetch by more than six hours. |
| AIS | No live AIS source is configured. AISStream ends 31-Dec-2026 UTC; AISHub API access requires an operator-owned station that shares its receiver feed. |
| Marketplace / agents / contracts | Zero live marketplace listings and PFO grants; hosted execution and contract signing/deployment remain disabled. |
| Pi Next | Technical app is live; Developer Console registration, KYC, team entries, assigned PiNet URL and final demo submission remain owner actions. |

No database writes, migrations, entitlement changes, compensation replay, wallet operations or paid upgrades were performed in this snapshot.


## Authoritative Production snapshot — 2026-12-30 20:38 UTC

This snapshot supersedes earlier environment snapshots below. Detailed acceptance-by-feature evidence is in [PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md](./PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md). It records what was observed, not a claim that every designed feature is production-ready.

| Area | Verified state at 2026-12-30 20:38 UTC |
|---|---|
| Source / deployed feature head | Main feature head `062ae61745393e9c27d0a372a6eb372edc4bcefead7df0819ff1d6e8a213039a`; PR #522 merged. Vercel and both Cloudflare Workers were deployed and stable-smoke-tested against this exact SHA. |
| Vercel Production | `foresight-paths-mainnet.vercel.app` returned HTTP 200 for `/`, `/portals`, wallet, command center, referral rewards, Pi observatory, community, Obsidian Canvas, whitepaper and privacy pages. Latest observed deployment `dpl_J9wFDjx6MMgY5rKCPsyn5eNP39Y5` was READY on the exact SHA. |
| Cloudflare Primary / Backup | Primary `foresight-paths-m` and Backup `foresight-paths-mainnet-backup` both deployed at 100% traffic and passed exact-SHA candidate and stable post-promotion smoke tests. Their current deployment/version evidence is available in Cloudflare and the deployment workflows. |
| Supabase Mainnet | PostgreSQL 17.12, database 332,453,555 bytes at the SQL snapshot, `pg_is_in_recovery()=false`, `transaction_read_only=off`. Existing subscription history read-only counts: 25 intents, 17 payments, 14 entitlements. No rows were modified. |
| Premium U2A | Production readiness returned HTTP 200 with `checkoutEnabled=true`, `newSalesEnabled=true`, `subscriptionsMaintenance=false`, all current ledger gates ready and historical completed-payment evidence verified. Product remains a one-time 0.0001 Pi / 30-day pass with manual renewal, not recurring billing. No payment was initiated in this audit. |
| Link Sentinel | Closed. Vercel Production has no `PI_LINK_INSPECTION_PAYMENTS_ENABLED` variable; Cloudflare Primary and Backup explicitly set it to `false` and `PI_D1_SERVICE_LEDGER_ENABLED=false`. Supabase service-intent table has 0 rows; its constraint and RPC still enforce 500 stroops; the forward 300-stroop migration is absent. A fresh quote reported `paymentViable=false`. Do not open. |
| Pi protocol | Live Mainnet Horizon reported protocol 28 at ledger 30545942. Protocol 29/30, Soroban construction/deployment, wallet signing, A2U and x402 are not enabled or claimed. |
| Map / public data | Market indicators API returned 7/7 requested symbols. The bounded ADS-B snapshot returned HTTP 200 (600 normalized provider records, capped; 250 NM region). News and Global Sense returned `partial` coverage and must remain labelled partial. |
| Obsidian cloud copy | `PI_OBSIDIAN_D1_SYNC_ENABLED=true` on Primary and Backup. Sync is manual, encrypted client-side and Pi-session-gated; not automatic. No authenticated device upload/download acceptance was performed. |
| AI / agent execution | Abu Saiden/Gemini/Workers AI activation flags and shared-limiter readiness remain `false`. Hosted `/api/cloud-agent/run` intentionally returns HTTP 503 `not_ready`; local Hermes execution needs operator-device acceptance. |
| Free-tier / finance boundary | No paid-tier upgrade, Mainnet payment, A2U, x402, transfer, wallet signing, entitlement mutation, migration or repeat of the 14-day compensation was performed. |

**Release metadata correction in this PR:** at the snapshot, `package.json` and `package-lock.json` still said 2.1.5, while published tag `v2.1.5` pointed to older commit `92e9b5e6a54074cbfacae4a0c7a14e055fd3007e50034ce00f547f7318f38193`. This PR prepares version 2.1.6 so the release workflow can publish the already-deployed feature set under a new exact-head tag after the required CI and Production deployment checks pass. It changes release metadata and documentation only; it does not change runtime flags or database state.

## Current operational override — 2026-12-28 (supersedes stale 2026-12-19 values below)

This dated section is the current read-only Production snapshot. The historical inventory below is retained as a 2026-12-19 record and must not be used as current deployment or payment-flag truth.

| Area | Verified state at 2026-12-28 12:22 UTC |
|---|---|
| Supabase Mainnet | PostgreSQL 17.12 accepts SQL; `pg_is_in_recovery()=false`; normal transactions are not read-only. Last sampled `57P03` at 11:21:26 UTC and `53100` at 11:34:21 UTC; no later entries for either in the subsequent queried log window. |
| Supabase size / WAL | Latest read-only probe in this review: database ~72 MB, WAL directory ~304 MB, PostgreSQL 17.12 read-write and outside recovery. Historical ~1.3 GB database-size discrepancy and physical free-disk headroom remain unresolved. |
| Mainnet ledger | 17 payment receipts; 14 active unexpired entitlements; all 14 link to a payment; 17 private financial transactions and 17 balanced journal groups. Debit = credit = 17,000 stroops. No records were changed by this audit. |
| Mainnet cron | Seven project-owned Supabase cron jobs are active. The 48-hour operational retention function is active and is the dominant measured WAL writer in the checked interval (~353 MB / ~67.6% of sampled WAL bytes). |
| Vercel Production | `foresight-paths-mainnet.vercel.app` alias is attached to the current Production deployment. `/api/health`, `/api/pi/feature-readiness`, and `/api/pi/mainnet-heartbeat` returned HTTP 200; the heartbeat reported both chain indexer resources healthy. No Vercel runtime-error clusters were returned for the preceding 24 hours. |
| Link Sentinel payment | `pi_service_usage_ledger_ready()` returns true and table is present (0 intents); live DB amount constraint/RPC still require 500 while app code requires 300 for new purchases. The forward migration `20261225194000_link_sentinel_price_300_stroops` (accept 300/500 and update the RPC) is not applied. Vercel `PI_LINK_INSPECTION_PAYMENTS_ENABLED` is absent/effective false; Cloudflare `PI_D1_SERVICE_LEDGER_ENABLED=false`. Do not enable before backup/restore, isolated migration testing, Testnet acceptance and fresh fee viability. |
| Premium payment flags | Vercel Production: `PI_MAINNET_PAYMENTS_ENABLED=true`, `PI_MAINNET_PAYMENTS_APPROVED=true`, `PI_PAYMENT_INTENT_LEDGER_READY=false`, `PI_ENTITLEMENT_LEDGER_ENABLED=false`. `PI_PAYMENTS_ENABLED=false` is a legacy compatibility flag; new monthly sales also fail closed because `PI_SUBSCRIPTIONS_MAINTENANCE` is absent and Production Mainnet defaults to maintenance. `PLATFORM_FEE_BPS=0`. |
| Cloudflare Workers | Primary `foresight-paths-m` has one `*/30 * * * *` schedule. Backup `foresight-paths-mainnet-backup` has no schedule. Both keep payment/ledger flags fail-closed; `PLATFORM_FEE_BPS=0`. |
| AI and agents | Gemini/Workers AI free-tier confirmation flags remain false. The Free Agent Workbench is a Pioneer-triggered read-only simulation; external actions and wallet signing remain disabled. |
| Encrypted vault sync | Optional PioneerVault cloud sync is manually initiated after a verified Pi session and stores client-encrypted content. It is not a scheduled or automatic sync. |

### Current release boundaries

- Supabase SQL connectivity recovery is verified; sustained disk stability is **not** certified. WAL remains approximately 480 MiB, physical disk headroom is not available through the current SQL tools, and the 68 MB versus historical ~1.3 GB database-size discrepancy needs independent reconciliation.
- A new Mainnet backup and isolated restore drill have **not** yet been completed in this audit. The repository's backup script checks project target, PostgreSQL 17 client, dump completion footer and SHA-256, but it does not execute a restore test.
- The 48-hour retention function is the dominant measured WAL producer. Do not disable it or run the pending pause migration until a verified backup/restore and storage-growth review are complete.
- Pi checkout remains disabled because the two Production ledger gates above are false. Do not set them true merely because SQL connectivity has returned: doing so with the existing enabled Mainnet app/approval gates could expose live checkout. A separately owner-authorized Pi Browser Mainnet acceptance test is still required.
- The current one-time Premium pass is 0.0001 Pi / 30 days, manual renewal. Link Sentinel is 0.00003 Pi per new inspection. Network-fee and adaptive service-fee quotes are estimates only; actual service tariffs remain unchanged, and no platform surcharge is active.
- This current snapshot supersedes contradictory historical statements in sections below, including 2026-12-19 Vercel alias/serving state and environment flags.

## 1. Source repository

| Item | Observed value |
|---|---|
| Default branch | `main` |
| Main SHA at snapshot | `2abb6503d2da942a1caffa0fcdf5a21d38cae097d56c92527cc25489a49d2a97` |
| Release version in package / changelog | `2.0.46` |
| Neural 4D → Obsidian AI Brain integration | PR [#352](https://github.com/Ze0ro99/Foresight-Paths-M/pull/352), merged |
| Pi subscription contract artifact check | Mainnet CI on the recorded SHA reports success; no signing or payment action was run in this audit |

## 2. Runtime hosting and deployments

### Cloudflare Workers — serving runtime

| Service | Active deployment | Traffic |
|---|---|---|
| Primary `foresight-paths-m` | `8d548979-fa44-43c0-94c0-99a1673182c2`, version `eefe9b9a-439e-4e2c-b759-6b0c643976a1` | 100% |
| Backup `foresight-paths-mainnet-backup` | `40c9f474-ca6c-4c6e-a88e-341a324d53b5`, version `90bc4545-e877-44f3-adfe-de8dd3096ead` | 100% |
| Internal Obsidian AI Brain limiter `foresight-abu-saiden-limiter` | `1059367b-65d7-4163-bfe7-c7d6342a8b37`, version `cd050390-49af-4894-b8ad-24595ef225f9` | Internal Durable Object service; no public `workers.dev` endpoint |

The Primary and Backup bind to the same Mainnet Durable Object class/namespace for the Obsidian AI Brain limiter. The Testnet Preview configuration uses a separate Testnet class/namespace. Do not share the Mainnet namespace with Testnet.

### Vercel — build/release artifact, not the observed serving runtime

| Item | Observed value |
|---|---|
| Project | `foresight-paths-mainnet` |
| Project ID | `prj_xgur8P6JD4PXgIpUO7BN8wlC5fd3` |
| Latest READY production deployment | `dpl_DBxnM2Fu6eLE1qQHSm6AjQsRLAoB` |
| Deployment source | `2abb6503d2da942a1caffa0fcdf5a21d38cae097d56c92527cc25489a49d2a97` (`v2.0.46`) |
| Project live/domain/alias state | Project reported `live=false`, no configured domains, latest deployment alias list empty |

The recorded production serving path is Cloudflare Primary/Backup. The Vercel READY deployment is useful as a build artifact but is not evidence of public Mainnet traffic while the project has no alias/domain and reports `live=false`.

The separate legacy Vercel project `foresight-paths-m` is non-live and its latest deployment is in an error state. Do not delete or retire it until Pi Developer Portal, PiNet, custom URL and external references have been checked.

## Product naming and compatibility

The only public assistant name is **Obsidian AI Brain**. Existing `ABU_SAIDEN_*` variables, `/api/abu-saiden` route, internal module/file names and Durable Object binding/class names are legacy compatibility identifiers. Keep them intact until a staged rename preserves existing SQLite quota state and Primary/Backup/Testnet isolation.

## 3. Pi network and runtime flags

The Mainnet Cloudflare Primary/Backup runtime is configured for `PI_NETWORK=Pi Network`, `PI_SANDBOX_MODE=false`, `NEXT_PUBLIC_PI_SANDBOX_MODE=false`, and `PI_MAINNET_APP_ENABLED=true`.

### Obsidian AI Brain activation

The live Primary and Backup Worker settings show the following gates as `false`:

- `ABU_SAIDEN_AI_ENABLED`
- `ABU_SAIDEN_WORKERS_AI_ENABLED`
- `GEMINI_FREE_TIER_CONFIRMED`
- `ABU_SAIDEN_SHARED_LIMITER_READY`

The Workers AI binding and the dedicated shared limiter Worker are deployed, but model invocation remains disabled. Neural 4D can route a Pioneer to the Obsidian AI Brain guide and provide its read-only context path; it is **not** evidence that model-backed answers are enabled for Mainnet users. Keep the gates closed until cross-worker RPC, Durable Object persistence/restart, verified Pi Browser session, privacy and free-tier acceptance are complete.

The code records a conservative application budget of 7,000 Neurons/day, 50 Neurons reserved per inference attempt, and per-Pioneer limits of 3 requests/minute and 10/day. These are application guardrails, not permission to enable model invocation.

### Payment-related configuration discrepancy — do not change here

The observed Mainnet Cloudflare Worker settings report the following payment gates as `false`:

- `PI_PAYMENTS_ENABLED`
- `PI_PAYMENT_INTENT_LEDGER_READY`
- `PI_ENTITLEMENT_LEDGER_ENABLED`
- `PI_MAINNET_PAYMENTS_APPROVED`

Historical 2026-12-19 note: the separate non-live Vercel project environment listing reported `PI_PAYMENTS_ENABLED=false`, while that earlier Production snapshot reported `PI_PAYMENT_INTENT_LEDGER_READY`, `PI_ENTITLEMENT_LEDGER_ENABLED`, and `PI_MAINNET_PAYMENTS_APPROVED` as `true`. This is superseded by the explicit 2026-12-28 Production snapshot at the top of this file; the current two ledger gates are `false`.

This is a configuration-source discrepancy. Since the recorded public runtime is Cloudflare and the Vercel project is non-live with no alias, this file does not treat the Vercel values as active serving flags. Do not flip either side to “resolve” the discrepancy without an owner-approved route-by-route payment acceptance and a fresh review of the actual serving runtime. Never test with a real Mainnet Pi payment.

## 4. Vercel Mainnet secret names

Only variable names and scopes were inspected; values were not decrypted.

Observed Production variable names include:

- `PI_APP_SESSION_SECRET`
- `PI_APP_VALIDATION_KEY`
- `PI_APP_WALLET_ADDRESS`
- `PINETWORK_API_KEY`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`

Cloudflare bindings/secrets are maintained independently from Vercel variables. Do not copy secrets across hosting providers or networks merely because their names match.

## 5. Supabase Mainnet

| Item | Observed value |
|---|---|
| Project ref | `zbnhrfndkonltgvwsiev` |
| Project health | `ACTIVE_HEALTHY` |
| Database engine | PostgreSQL 17.12 |
| Applied production migrations | 72, through `20261218101641` |
| Newer source migrations | Six Community/Voice migrations exist in repository source and are applied in Dev, but not in Mainnet production |
| Edge Functions observed | `pi-mainnet-indexer` v10, `agent-workbench` v15, `hermes-runtime` v1, `cisa-kev-refresh` v1, `news-refresh` v10, `hazard-refresh` v6 |
| Edge Function JWT setting | All six reported `verify_jwt=false` |

The `verify_jwt=false` functions require a reviewed custom-auth boundary. Keep financial/ledger tables server-only; do not make them public to silence RLS warnings. The six newer Community/Voice migrations must not be applied until OIDC, Pi Browser, RLS and Realtime acceptance has passed.

## 6. Mainnet identity, AI and financial boundaries

- Keep Pi Mainnet identity, Supabase ref, wallet address, session cookies, SSO keys, payment intents, entitlements and ledger records independent from Testnet.
- Obsidian AI Brain has no wallet, signing, payment, write, agent-execution, deploy or external-tool permissions in its documented read-only route.
- Do not enable Gemini or Workers AI without the explicit activation gates above and an accepted privacy/provider review.
- Do not enable A2U, outgoing transfers, wallet signing, recurring payments, PFO top-up/redemption, marketplace settlement, paid x402 or paid service charges without a separately reviewed, owner-approved release.
- Never mark a payment complete manually. Reconcile every pending payment from Pi Platform first and keep identifiers out of logs/reports.
- Keep production moderator allowlists empty until a separate owner decision.

## 7. Required follow-up

1. Resolve the Mainnet Vercel-versus-Cloudflare payment flag discrepancy by documenting the actual runtime source for each route; do not activate any gate as part of that reconciliation.
2. Complete custom authentication and GRANT/RLS review for every `verify_jwt=false` Edge Function.
3. Accept Obsidian AI Brain's shared limiter through Primary/Backup RPC, DO persistence/restart and authenticated Pi Browser tests while keeping model flags off.
4. Complete Pi Browser Neural 4D device acceptance: FPS, heap, WebGL context loss, shader fallback, reduced motion, touch, visibility pause and Canvas fallback.
5. Keep all six Community/Voice production migrations pending until their OIDC/RLS/Realtime gates pass.
6. Keep the legacy Vercel project untouched until external references have been checked.

This matrix is a live-audit snapshot, not a declaration that every feature is production-accepted. Update it whenever a deployment, environment flag, migration, secret scope or serving alias changes.

## Pi service payment isolation and subscription sales maintenance

| Variable | Mainnet default in this branch | Meaning |
|---|---:|---|
| `PI_SUBSCRIPTIONS_MAINTENANCE` | Not set in Vercel Production; effective `true` by fail-closed code default | Denies new Premium approvals/renewals; existing entitlements and already approved payments remain reconcilable. Set explicitly to `false` only after the two ledger readiness gates and receipt checks pass. |
| `PI_D1_SERVICE_LEDGER_ENABLED` | `false` | Selects Cloudflare D1 for Link Sentinel service receipts/credits. If enabled but the binding/schema is unavailable, the service fails closed. |
| `PI_SERVICE_FIVE_USE_PROMOTION_ENABLED` | `false` | Enables one 7-day campaign: five verified and consumed paid service uses grant one 30-day Premium entitlement. |
| `PI_LINK_INSPECTION_PAYMENTS_ENABLED` | `false` | Product checkout gate for Link Sentinel. |
| `PI_MAINNET_PAYMENTS_ENABLED` | Vercel Production `true`; Cloudflare Worker payment path remains false | Mainnet Pi Platform gate for the Vercel U2A gateway; keep Worker payment routes fail-closed. |
| `PI_MAINNET_PAYMENTS_APPROVED` | Vercel Production `true` | Server-side app approval/ownership gate. |

The receiving app wallet is a public Pi Mainnet address supplied through the existing app-wallet environment variable; the private Pi Platform API key and application session secret remain server-only. The Wallet Center's public Horizon activity is informational evidence only and cannot issue a service credit or subscription. Effective checkout state is determined by the exact ledger gates and product-specific schema compatibility, not the Mainnet approval flag alone.

Do not set payment gates to true until the D1 migration is applied to isolated Preview, exact-head CI passes, the service receipt and double-entry journal are read back, Pi Browser U2A acceptance succeeds, and the Primary/Backup Worker secret bindings are verified. The existing adaptive fee module is quote-only; it does not silently add a platform fee to the product amount.
