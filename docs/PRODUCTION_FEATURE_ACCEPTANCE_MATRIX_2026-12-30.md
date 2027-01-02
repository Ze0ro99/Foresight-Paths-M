# Foresight Paths — Production feature acceptance matrix

**Audit timestamp:** 2026-12-30 20:38 UTC  
**Repository:** [Ze0ro99/Foresight-Paths-M](https://github.com/Ze0ro99/Foresight-Paths-M)  
**Feature-code baseline audited:** `062ae61745393e9c27d0a372a6eb372edc4bcefead7df0819ff1d6e8a213039a` (PR #522 merge).  
**Production deployment at audit time:** Vercel `dpl_J9wFDjx6MMgY5rKCPsyn5eNP39Y5` READY; Cloudflare Primary and Backup exact-SHA deployments stable.  
**Method:** public HTTP smoke tests, non-mutating Supabase SQL aggregates, GitHub CI/deployment workflow evidence, and metadata-only environment flag inspection. No secret value was read or decrypted.

## Executive result

The application is live and its current exact feature head passed Mainnet CI, staged Production verification, Vercel promotion, Primary/Backup Worker promotion, and MCP read-only smoke. The current operational result is **restricted but healthy**, not “all features enabled”.

Premium's approved one-time U2A pass is available. Link Sentinel remains closed because its Mainnet schema is still 500-stroop-only, the required 300-stroop Testnet acceptance/read-back is not evidenced, and the fresh Mainnet network-fee quote says the 300-stroop purchase is not viable. Community messaging/translation/voice, live reputation issuance, populated marketplace, arbitrary hosted agents, model-backed Obsidian inference, and device-dependent integrations are not accepted as production capabilities.

## Release and health evidence

- Main feature head `062ae61745393e9c27d0a372a6eb372edc4bcefead7df0819ff1d6e8a213039a`; no open pull requests at the audit time; PR #522 merged.
- Mainnet CI passed: dependency audit, lint, unit tests, PowerShell validation, SoloHost package validation, TypeScript, Supabase Edge Function Deno checks and Next production build. OpenNext local preview artifact build was intentionally skipped by that workflow.
- Vercel SHA-256 staged deploy passed build, READY, Production smoke, exact-candidate promotion and canonical-domain smoke.
- Cloudflare Primary and independent Backup deploys passed exact-head candidate smoke, promotion and stable post-promotion smoke. Automatic D1 schema migrations remained skipped by the deployment workflows.
- Hermes MCP Production Smoke passed transport initialization and read-only tool discovery.
- Public pages returned HTTP 200: `/`, `/portals`, `/portals/wallet`, `/portals/command-center`, `/portals/referral-rewards`, `/portals/pi-mainnet-observatory`, `/portals/community`, `/obsidian-canvas`, `/whitepaper`, and `/privacy`.
- `/api/health`, `/api/pi/feature-readiness`, `/api/pi/network-readiness`, `/api/pi/mainnet-heartbeat`, `/api/market-indicators`, `/api/global-sense`, `/api/news`, and `/api/intelligence/overview` returned HTTP 200. The health/readiness response is `operational_with_restricted_features`.

## Feature-by-feature matrix

| Feature | What is actually verified | Current state / remaining acceptance |
|---|---|---|
| Global map, risk layers and indicators | Source-attributed hazard/news layers and selected-map indicators are in the deployed application. The bounded ADS-B endpoint returned HTTP 200 from `adsb.lol`, with a 250 NM regional cap and a capped response. | Active with bounded/partial coverage. ADS-B vectors are short two-minute heading projections, not filed airline routes, schedules, ETAs or destination prediction. Do not advertise a validated “60 indicators” count; a fully audited inventory is not available. AIS shipping coverage and scheduled airline paths remain unavailable. |
| Market signals | `/api/market-indicators` returned HTTP 200 and 7/7 requested Binance public 24-hour ticker symbols. | Active for the returned symbols only. Do not treat these digital-asset market signals as a verified economy-wide fear/sentiment index. |
| News and Global Sense | `/api/news` returned HTTP 200 with status `partial`; `/api/global-sense` returned HTTP 200 with coverage `partial`. | Active with explicit partial coverage; some providers/categories may have no results. No global fear index is verified. |
| Portals / navigation | Ten public routes listed above returned HTTP 200, including wallet, command center, referrals, community, Obsidian, whitepaper and privacy. | Page delivery verified; HTTP 200 is not proof of each authenticated workflow or downstream capability. |
| Pi identity and wallet | Readiness shows identity integration configured, but `piIdentity.runtimeVerified=false` in the public readiness payload. Unauthenticated `/api/pi/wallet` returned the expected HTTP 401 requiring Pi Browser sign-in. | Pi Browser login and wallet experience require an owner-device acceptance. This audit did not receive the user's Pi Browser cookies/session and did not open a payment or wallet prompt. |
| Premium | `/api/pi/feature-readiness` returned `checkoutEnabled=true`, `newSalesEnabled=true`, `subscriptionsMaintenance=false`, Supabase ledger/schema gates ready and existing completed Mainnet payment evidence verified. Vercel and both Workers expose the owner-approval and ledger-ready flags. | Available as the existing one-time 0.0001 Pi / 30-day manual-renewal U2A pass. It is not native recurring billing. No test payment or new entitlement was created. This does not enable A2U, transfers, signing or x402. |
| Link Sentinel | Product price is 300 stroops. The Mainnet service-intent table has 0 rows; its CHECK constraint still says `amount_stroops=500`; the 300/500 compatibility migration is not applied. Vercel flag is absent (effective false); Primary and Backup explicitly have Link payment and D1 service-ledger flags false. | **Closed.** The fresh quote-only request returned amount 300 stroops, p95 network fee 0.01 Pi, total outlay 0.01003 Pi and `paymentViable=false`. Remaining gates: encrypted Mainnet backup plus successful isolated PostgreSQL 17 restore; separate Pi Testnet app/wallet acceptance for exactly 300 stroops and server read-back; then a fresh fee quote with `paymentViable=true`. No payment was created. |
| Community, messaging, voice and translation | Community portal page returns HTTP 200 and a voice-room UI component exists in source. The current voice architecture document labels the full service a proposal; production messaging, translated chat, SFU/TURN, live speech translation and audio-room acceptance are not evidenced. | Not enabled as a production service. Needs server-side room membership/moderation, media infrastructure and quota/quality/consent testing. The component's presence alone is not acceptance. Translation pricing is not approved. |
| Reputation, teams and leaderboard | PR #522 merged a deterministic score engine that accepts verified event types only and includes a takedown state machine. | Scoring issuance is not live: no verified event producer, anti-abuse review/appeal path, or persisted team/reputation/notification schema was found. No points, rewards, Pi or PFO/PFOs grants were issued. |
| Marketplace, agents and creator rights | Pricing policy row exists; final marketplace rental/sale price cap is 115% of the estimated workload-cost proxy. Mainnet counts: listings 0, sales 0, rental intents 0, rental entitlements 0, creator ownership 0, creator permissions 0, PFO economy ledger 0, PFO grants 0. `user_agents=2`, `agent_runs=4`, `agent_proposals=2`. | Marketplace infrastructure and originality guard exist, but there is no populated live inventory or settlement. Four runs are not evidence of live autonomous execution; current workbench is read-only simulation. Ownership attestation is not legal IP registration. |
| Contracts / protocol-specific features | Live Pi Mainnet Horizon returned protocol 28 at ledger 30545942. Readiness explicitly marks protocol 29/30, Stellar JS SDK integration, raw XDR decoding, Soroban transaction building and contract deployment unsupported/not verified. | No contract building, signing or deployment. No wallet signing. Do not infer Pi protocol support from upstream Stellar capabilities. |
| Obsidian and 4D | Local-first Markdown/JSON Canvas vault, 4D renderer and local snapshot handoff are present. `PI_OBSIDIAN_D1_SYNC_ENABLED=true` on both Primary and Backup Workers. | Manual encrypted D1 cloud copy is enabled behind verified Pi session and explicit upload/download; it is not background sync. Unauthenticated `/api/obsidian/d1-sync` returned expected HTTP 401. Cross-device sync, shared live snapshot cadence and owner-device acceptance remain pending. |
| Hermes, SoloHost and MCP | Exact-head Hermes MCP Production Smoke succeeded for production transport/read-only tool discovery. `/api/hermes/status` returned expected HTTP 401 when signed out and source returns `remoteExecution=false`. | Hosted arbitrary agent execution remains disabled. `/api/cloud-agent/run` intentionally returns HTTP 503 `not_ready`. Local SoloHost/Hermes dashboard/model inference require the owner's PC, local resource budget and operator acceptance. |
| Languages | PR #522 brings the supported locale list to 30. | Locale routing/fallback is implemented; untranslated strings fall back to English. This is not proof of human translation QA across every locale. |
| Notifications | No production notification API or notification-specific persistent table was found in the inspected routes/schema. | No push/email/in-app delivery system is claimed as active. Requires provider, consent, delivery and preference tests. |
| Pi Next package | Official Pi Next page confirms final submission deadline 5 Jan 2027, 23:59 PST / 6 Jan 2027, 07:59 UTC; all team members must register; one member submits; public demo video is at most 3 minutes. | Technical package is prepared, but Developer Console registration/team registration, KYC, domain validation, exact assigned PiNet URL, current preview images and public demo video need the owner in Pi Browser/Developer Web Console. No registration/submission confirmation is claimed. |

## Supabase Mainnet read-only database evidence

At 2026-12-30 20:37 UTC:

- PostgreSQL 17.12; database size 332,453,555 bytes; `pg_is_in_recovery()=false`; `transaction_read_only=off`.
- Subscription ledger counts: 25 payment intents, 17 payment records, 14 entitlements. The audit was SELECT-only; no entitlement or payment row was edited.
- Link Sentinel: `pi_service_payment_intents` count 0; amount buckets 300=0, 500=0, other=0; current CHECK constraint is exactly 500; `pi_service_usage_ledger_ready()=true`; 300-stroop migration absent.
- Marketplace counts as listed above. Agent data counts are descriptive only and do not establish active production execution.

A healthy SQL connection is not a successful backup or restore drill. The current evidence still does not include a new encrypted Mainnet logical backup restored and validated in a separate isolated PostgreSQL 17 target. The local backup/restore runbook requires operator-controlled credentials, encryption key and isolated target; this cannot be substituted by a Mainnet query or by the separate Cloudflare D1 backup.

## Explicit non-actions

- No repeat of the 14-day outage compensation. The prior idempotent Mainnet compensation is already recorded as applied; this audit did not rerun it or modify entitlements.
- No Supabase Mainnet migration, row write, delete, repair, vacuum, retention change or schema change.
- No Pi payment, Testnet payment, approval/completion call, A2U, x402, transfer, withdrawal, signing or settlement.
- No paid plan upgrade, quota bypass, additional provider account, secret read/decryption or secret rotation.
- No activation of Link Sentinel, Abu Saiden/Gemini model inference, hosted cloud agents, community voice/translation or reputation grants.

## Required owner / external acceptance

1. From the secured owner machine, run the documented encrypted Mainnet backup and restore drill against a separate isolated PostgreSQL 17 instance. Do not restore to Mainnet or the existing Dev project.
2. Register/confirm the separate Pi Testnet application and wallet, perform the 300-stroop test acceptance and read the completed payment back through the server flow; preserve evidence without sharing secrets.
3. Only after both gates, obtain a fresh Mainnet Link quote showing `paymentViable=true`. A quote that says false is an automatic stop.
4. Complete Pi Browser login and wallet acceptance on the production domain from the owner device.
5. Complete Pi Next Developer Console registration, team entries, KYC/domain checks, assigned PiNet URL, preview media and public demo video before the official deadline.

## Evidence links

- [Main completion board #515](https://github.com/Ze0ro99/Foresight-Paths-M/issues/515)
- [PR #517 — bounded ADS-B heading vectors](https://github.com/Ze0ro99/Foresight-Paths-M/pull/517)
- [PR #519 — originality guard and locale expansion](https://github.com/Ze0ro99/Foresight-Paths-M/pull/519)
- [PR #520 — price cap, map legend and builder JSON import](https://github.com/Ze0ro99/Foresight-Paths-M/pull/520)
- [PR #521 — Premium sales on Workers](https://github.com/Ze0ro99/Foresight-Paths-M/pull/521)
- [PR #522 — phase 3 reputation/team engine and owner-approved sales](https://github.com/Ze0ro99/Foresight-Paths-M/pull/522)
- [Supabase Mainnet backup/restore runbook](./SUPABASE_MAINNET_BACKUP_RESTORE_DRILL.md)
- [Link Sentinel payment gates](./LINK_SENTINEL_PI_MICROPAYMENT.md)
- [Pi Next official page](https://minepi.com/pi-next/)
- [Pi Developer Hackathon Console](https://developers.minepi.com/hackathon)


## Re-audit 2026-12-31 (main 8f1e856, PR #524; live checks 23:09 UTC)

Classification key: **verified** = proven live/code+tests; **partial** =
works with stated limits; **blocked** = external/device/Pi gate;
**unproven claim** = asserted somewhere but not evidenced.

| Area | Class | Evidence |
|---|---|---|
| Pages/portals (/, /portals, community, wallet, command-center, local-data-lab, opsaeden, pi-mainnet-observatory, referral-rewards, settings, whitepaper, privacy) | verified (delivery) | All HTTP 200 live. 200 proves delivery, not authenticated workflows. |
| Health/readiness APIs | verified | `operational_with_restricted_features`; Premium checkout/newSales true, missingRequirements []; A2U/transfers/signing/x402 disabled. |
| Premium U2A pass | verified open | Readiness + completed-payment evidence; manual renewal, not recurring. |
| Link Sentinel | blocked | 300-stroop migration not on Mainnet; backup/restore + Testnet acceptance + viable fee quote gates unmet. |
| Map/news/markets/KEV/catalog APIs | partial | 200 live; coverage partial/capped by design; aircraft endpoint needs bounded params (400 without). AIS offline; no scheduled flight lines. |
| Reputation/teams board | partial → wired | Engine + panel; this PR wires first verified source (published listings, deduped, public label). Zero listings = honest empty. Teams/anti-abuse/appeal still blocked on Community OIDC. |
| Community messaging/voice/translation | blocked | UI/demo only; needs Pi OIDC→Supabase, TURN/SFU, moderation. |
| Marketplace/agents/contracts | partial | Infra, +15% cap, IP guard, takedown; zero live listings/sales; agents read-only simulation; contracts draft-only. |
| Obsidian/4D | partial | Local vault + manual encrypted D1 copy behind Pi session; no proven cross-device sync. 4D is labelled interface motion. |
| Hermes/SoloHost/MCP | partial | MCP read-only smoke verified; hosted execution disabled; local device acceptance pending. |
| Languages | partial | 30 locales, English fallback, no full human QA. |
| Notifications | blocked | No production push/email system. |
| Abu Saiden model | blocked | Flags + shared limiter exist; provider free-tier confirmation + Pi-session acceptance pending. |
| Five-service reward | blocked | 14-day terms in code; service-use ledger linkage/flags incomplete. |
| Pi Browser/phone, backup/restore #420, Pi Next submission | blocked (owner) | Device, encrypted backup + isolated restore, KYC/PiNet/video/team registration. |
| "All features enabled" / "60 indicators" / live PFO economy | unproven claim | Contradicted by readiness payload and zero marketplace/PFO counts; do not advertise. |

Free-tier posture: bounded/cached public reads (this PR: 500-row cap, 300s
shared cache), snapshot-first sources, no new paid dependency. No cost,
secret, compensation repeat, or payment-gate change in this re-audit.


## Hermes + SoloHost live recheck — 31 December 2026 (02:23 Asia/Amman / 30-Dec 23:23 UTC)

Classification: **partial / local runtime unverified / device-to-app pairing not evidenced**.

- Latest production Hermes MCP smoke on main `8f1e856a2e31ab4993becfdd1217eb2e687463a76e35cb8c79c64262c5aeeb2f`: [GitHub run #52848245091](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52848245091) succeeded. The log says `Foresight MCP production smoke: PASS`, protocol `2025-11-25`, server `foresight-paths-mainnet`, and exactly nine allowed tools. Every advertised tool is checked for `readOnlyHint=true` and `destructiveHint=false`.
- The same smoke response explicitly says `degraded=true`, `dataReadiness=degraded`, `activityWindows=deferred`. The smoke proves hosted Foresight MCP transport and tool discovery, not a local Hermes process or fresh complete data.
- Live `GET /api/health`: HTTP 200; application is `operational_with_restricted_features`. Agent execution is simulation, external actions/wallet signing/transfers/A2U/x402 are disabled.
- Live `GET /api/hermes/status` without the owner's Pi session: HTTP 401 `signed_out`, `authenticated=false`, `paired=false`. This is an expected auth boundary and does not inspect the signed-in owner's private device status.
- SELECT-only Supabase aggregate on `hermes_runtime_devices`, `hermes_runtime_receipts` and `hermes_runtime_attestations`: 0 device rows, 0 receipts, 0 attestations, no last-seen heartbeat timestamp. No device-to-app heartbeat is currently recorded in this project.
- Current Mainnet Worker settings show the separate Abu Saiden Durable Object binding on Primary and Backup; these are not a Hermes heartbeat or local-agent connection. Abu Saiden model/shared-limiter flags remain false.
- The current PR CI official SoloHost package validator passed static package checks (Compose/settings contract). It does not start Docker on the owner's PC.
- There is no authorized local Docker/Windows/Pi Desktop connection in this audit session. Therefore Ka's statement that Hermes/SoloHost were started locally remains **operator-reported**; running container state, dashboard login, chosen model, workspace persistence and local inference cannot be independently confirmed here.

**To prove app pairing:** open Foresight Paths in Pi Browser with the owner account, complete the device-pairing flow, then allow the local Hermes runtime to send its signed liveness heartbeat. The owner-scoped `/api/hermes/status` should then show an active paired device, and the Supabase aggregate should show a recent `last_seen_at`. Do not expose the session cookie, Pi access token, dashboard password, signing key or device private key. Local model inference is a separate acceptance and remains unverified.


## Phase 16 — 31 December 2026 (from main fc51dfc, PRs #539/#542/#543)

Live recheck before changes: `/api/global-sense` ok/live with all five free
official sources ok (USGS, NASA EONET, GDACS, EMSC, NOAA NWS) and 72 signals;
`/api/dollar-stress-index` 200 (score 41.49, watch); Premium readiness open;
A2U/x402/transfers/signing disabled. `/api/map/vessels` returned 0 vessels
with 797 stale-dropped while the Digitraffic upstream itself held fresh
reports — an empty snapshot was being shared-cached and anchored vessels
reporting less often than 30 minutes were dropped entirely.

Phase 16 fix: AIS freshness tiers — live ≤30 min, recent ≤2 h labelled with
real age (never called live), older dropped; live/recent counts and oldest
observation in the payload; empty snapshots are `no-store` so a momentarily
stale upstream payload cannot pin "0 vessels" for all visitors. Coverage
remains Finnish waters / northern Baltic only, CC BY 4.0, no synthesized
positions, identifiers still stripped server-side.

External gates, unchanged and precise:
- Community chat: needs Custom OIDC registration in Supabase Mainnet, RSA
  signing key in Vercel, chat migrations applied, moderator list, and a
  two-account Pi Browser acceptance test. Fail-closed until then.
- Link Sentinel: encrypted backup + isolated PostgreSQL 17 restore (#420),
  real Pi Testnet 300-stroop acceptance/read-back, viable fee quote.
- Hermes: Ka's device pairing code entry + signed heartbeat proof.
- Pi Browser/phone visual acceptance and Pi Next owner items (KYC, PiNet,
  demo video, team) before 5 Jan 2027 23:59 PST.
No Mainnet payment was executed; any future one needs Ka's explicit OK first.

## Phase 18c — 31 December 2026 (reviewed from main 53f4c3a; rebased onto 0d5d1c3 after #546/#547): closed-PR/branch review + portal fault isolation

Review of recent closed PRs and branches (GitHub, 31 Dec 2026): no open PRs.
Every recent unmerged closed PR was already superseded by a merged successor,
so reviving any of them would duplicate merged work: #540/#541 → #542/#543,
#525 → #528, #518 → #517, #513/#498 (compensation/ADS-B/DuckDB variants merged
in later phases), #482 → #483, #472/#471/#469 → #479/#480/#485, #470 → #484,
#464/#462/#459 → #465, #460/#457/#453 → #463, #458/#454 → #461, and #436's D1
indexer heartbeat is already present on main (`indexerStatus` in
`/api/pi/verified-chain-evidence` and `/api/pi/mainnet-activity`). Remaining
branches are old release/diagnostic/superseded lines; none carries a safe,
free, non-duplicate user feature.

Implemented instead (one attachment, fault isolation): `app/portals/error.tsx`
is the first error boundary in the app. A render/runtime failure inside any
portal route is now contained in that portal with a calm Arabic/English
explanation, a retry action, and links to the portal directory and home. It
never renders the error message, stack, digest or any developer information.
Sibling portals are separate routes and keep working, so one broken portal
(or one broken update to it) cannot take down the rest.

External gates, unchanged and precise:
- Community chat: Supabase Custom OIDC registration + RSA signing key in
  Vercel + chat migrations applied + moderator list + two-account Pi Browser
  acceptance test. Fail-closed until then.
- Link Sentinel: encrypted backup + isolated PostgreSQL 17 restore (#420),
  real Pi Testnet 300-stroop acceptance/read-back, viable fee quote. No Link
  sale before those gates.
- Hermes/SoloHost: Ka's device pairing-code entry + signed heartbeat proof;
  remote execution stays disabled.
- Pi Browser/phone visual acceptance; Pi Next owner items (ecosystem listing
  request from Developer Portal, KYC for the whole team, PiNet, demo video,
  team) before 5 Jan 2027 23:59 PST.
- A2U, x402 settlement, wallet signing/transfers remain disabled. No Mainnet
  payment was executed; any future one needs Ka's explicit OK first.

## Phases 28–33 + phase30c — 2 January 2027 (main `fef2c268`; #583/#585/#586/#588/#589/#590/#592/#593 merged)

Classification: **merged code, honest labels; Ka-only acceptance
still pending** (real-phone Pi Browser, listing, KYC, PiNet, demo).

- 28a (#580): global-sense aggregate status from all thirteen
  sources; `ok`/`live` only at 13/13; regional stale-if-error
  labelled `cached` (≤6h, capture time shown); empty snapshot
  endpoint is `unavailable`/503, never a false cached zero.
- 28b (#578): visibility/online-aware shared polling; hidden/offline
  = no requests/timers; due-only refresh on return; bounded backoff;
  live intervals and freshness labels unchanged.
- 28c (#575): recorded intent store still undeployed (migrations
  `20270101130000`/`20270101160000` + Edge deploy pending);
  pre-tap declaration + device-only local drafts (not recorded,
  not owner-visible, not binding, exportable/deletable, no uid).
- 29b (#579): convergence desk — searchable layers, clustering,
  independent-family grouping, declared uncalibrated attention index
  (not a probability); all thirteen sources pass the snapshot
  allowlist; no conflict layer claimed without a licensed feed.
- 29c (#581): news/observatory payload compaction, stale-if-error
  labels, human error wording, Arabic news line from carried fields,
  phone graphs, forecast body-overflow fix.
- 29a (#584): user-language empty states, nav search, wallet reveal.
- Phase30c/#592: ar/fr/id/vi privacy copy corrected (Premium U2A open,
  not "payments disabled"), local-draft disclosure in all five
  locales, whitepaper page + guide aligned; Pi Next pack includes the
  matrix, timed demo, assets list, copy-ready text and owner gates.
- #583: black-map fix is merged; production web smoke verified the map
  portal and initial CSS/JS assets. Real-phone Pi Browser acceptance
  remains owner-only.
- #585/#590: allowlisted public GET edge cache; responses with `Vary`
  bypass shared cache rather than losing representation dimensions.
- #586: device pairing is distinct from fresh signed-heartbeat liveness;
  actual owner-device pairing is not proven and remote execution stays off.
- #588/#589: news deduplication and conservative category classification.
- #593 / phase 33: Horizon-first reader, daily aggregates and prune code
  are merged but not activated: three Supabase migrations are unapplied,
  deployed indexer remains v13, both cron jobs remain active, and no
  archive/prune/delete operation has run. The production deployment was
  still being verified at this audit snapshot.
- Unchanged gates: Premium one-time 0.0001 Pi / 30 days U2A open;
  A2U/x402/transfers/signing/contract deployment/marketplace
  settlement disabled; Link Sentinel closed (#420 + Testnet + fee);
  chat not live (OIDC + two-account test); Hermes heartbeat needs
  Ka pairing; AIS Finland/north Baltic only; PFO/PFOs internal
  points only; version stays 2.1.6 (release = owner decision).
  No Mainnet payment executed; any future one needs Ka's OK first.

## Map provenance + Pi Next readiness — 2 January 2027 (main `8f8e20fe`; #598/#594 merged)

Live verification at 18:52–18:54 UTC on 2 January 2027:

- GitHub `main` is `8f8e20fe669b368a3d586effb1decaf27f501ab7540b5448b6ed6d6a1cc6a8ce`.
  PR #598 merged as `db725e7730cfcfb962a48c5aeaedad61b625349e8900f751283e0f85a1e8a8e7`;
  PR #594 then merged as `8f8e20fe`. PR #597 remains the only open PR and
  is not merged.
- Vercel Production `/api/health` returned
  `operational_with_restricted_features` with `build.sha=db725e7730cf`.
  That build contains the #598 map fix; #594 changed only a readiness test,
  so the one-commit Vercel lag does not omit user-facing map code.
- Cloudflare Backup `/api/health` returned the same restricted status with
  `build.sha=8f8e20fe669b`, matching current `main`.
- The previously recorded Cloudflare Primary workers.dev root and
  `/api/health` returned HTTP 404 in this check, so Primary is **not**
  claimed live from this evidence and needs route/deployment verification.
- #598 isolates map point clusters by kind (events, signals, forecasts,
  aircraft, vessels, evidence and infrastructure), so a cluster count no
  longer mixes unlike items. Event markers preserve source URL when present,
  and occurrence time remains distinct from platform observation time in
  marker details. Real-phone Pi Browser visual acceptance remains Ka-only.
- No Supabase migration was applied, no data was deleted, and no payment,
  subscription, entitlement, A2U, transfer, signing or x402 state changed.
