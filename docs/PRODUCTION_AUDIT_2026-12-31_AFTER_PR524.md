# Production audit after PR #524 — 31 December 2026

**Repository:** [Ze0ro99/Foresight-Paths-M](https://github.com/Ze0ro99/Foresight-Paths-M)  
**Audited source head:** `8f1e856a2e31ab4993becfdd1217eb2e687463a76e35cb8c79c64262c5aeeb2f` (merge of PR #524).  
**Audit time:** 31 Dec 2026, approximately 01:45 Asia/Amman (30 Dec 2026 22:45 UTC).  
**Production deployment:** Vercel `dpl_7pTQBNwURtt7uTaV4N5fN7We94VV` READY; Cloudflare Primary and Backup at 100% on the same source SHA.

This snapshot reports verified capabilities and blockers, not design intentions. The checks used public HTTP requests, SELECT-only SQL, CI/deployment records and environment-variable metadata. No secret values were read or decrypted. No Mainnet or Testnet payment was created.

## Release and live evidence

- PR [#524](https://github.com/Ze0ro99/Foresight-Paths-M/pull/524) is merged. It adds the weekly reputation/team board and corrects README sales-state wording. The board itself documents the lack of a production verified-event feed and renders an honest empty state.
- Mainnet CI: [#52847508927](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52847508927) — success.
- Vercel Production: [#52847869971](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52847869971) — success.
- Cloudflare Primary: [#52847869956](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52847869956) — success.
- Cloudflare Backup: [#52847869994](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52847869994) — success.
- Hermes MCP read-only smoke: [#52848245091](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52848245091) — success.
- Ten public pages returned HTTP 200: home, portals, Community, referral rewards, command center, Pi observatory, Obsidian Canvas, agent catalogue, whitepaper and privacy.
- Live APIs returned HTTP 200 for health, feature readiness, network readiness, Mainnet heartbeat, market indicators, Global Sense, news and intelligence overview.
- Mainnet health remains `operational_with_restricted_features`, not all-features-enabled.

## Feature acceptance matrix

| Priority | What was observed | Production state / exact blocker |
|---|---|---|
| Reputation, teams and leaderboard | `lib/reputation-teams.mjs` counts only explicitly verified events with Pi UID, known event kind and timestamp. PR #524 surfaces weekly personal/team boards. No matching Community/reputation/team/leaderboard tables were found in the inspected Mainnet public schema. | Scoring code and empty-state board are live; event issuance is not. No verified-event producer, idempotent event receipt, anti-abuse review queue, appeal path or privacy notice is connected. Do not use payment history or proposal votes as reputation events. No points/rewards are issued. |
| Community and OIDC | Community page returns HTTP 200. Vercel Production variable metadata contained no `PI_SUPABASE_OIDC_ISSUER` or `PI_SUPABASE_OIDC_PRIVATE_KEY` entry. No Community migration was found in Mainnet migration history and no matching Community tables were found in the inspected public schema. | Not activated on Mainnet. Requires administrator-generated RSA signing key, issuer/discovery/JWKS, Supabase Custom OIDC provider registration, RLS issuer acceptance and an actual Pi Browser identity/session test. Those require the owner/admin dashboard and secure key handling. |
| Voice | P2P WebRTC component exists. It requests microphone only after Join, does not request camera, record or upload audio, uses STUN only (no TURN/SFU) and caps a room at four peers. | Code/UI only. Requires Community OIDC, room/member schema and RLS/Broadcast acceptance, plus Pi Browser microphone and real-network testing. Some NAT/firewall configurations will not establish direct peer audio. No paid relay was introduced. |
| Translation | Original language remains canonical and translation consent defaults to false. No live translation worker, translation store or provider acceptance was found. | Disabled. Needs explicit consent UX, supported language-pair quality/latency tests, privacy/retention review and a provider with a verified free quota. No translated speech is claimed. |
| Notifications | No production notification API, notification-specific public table or configured push/email delivery provider was found in the inspected route/schema inventory. | Not enabled. Requires a real delivery adapter, consent/preferences, unsubscribe and delivery/retry testing. No paid notification provider was added. |
| Abu Saiden | Mainnet and Testnet SQLite Durable Object namespaces exist in `foresight-abu-saiden-limiter`. The Mainnet namespace is bound to both Primary and Backup. But `ABU_SAIDEN_SHARED_LIMITER_READY=false`, `ABU_SAIDEN_AI_ENABLED=false`, `ABU_SAIDEN_WORKERS_AI_ENABLED=false` and `GEMINI_FREE_TIER_CONFIRMED=false` on both Workers. | Deterministic local guide remains available. No model inference is enabled. Namespace existence and binding do not prove successful cross-Worker RPC, persistent quota health or free model eligibility. A read-only `health()` RPC from both production Workers plus quota persistence tests must pass before shared-limiter readiness can be enabled; provider eligibility is a separate gate. |
| AIS / maritime | No AIS route or source is configured. AISStream's official notice says its WebSocket service ends 31 Dec 2026 and existing keys stop working; new API key creation is disabled. AISHub supplies combined-data API access to members that share their own receiver feed and meet station-quality requirements. | No live AIS was enabled. The owner-operated receiver/antenna/feed, AISHub station membership and API approval are absent. Do not ship stale/expired API keys or synthetic vessel positions. |
| Five-service reward | `ServiceFiveUsePromotionPanel` describes five paid, consumed Link Sentinel inspections within a seven-day window, granting 14 days. Its own copy says other services are not counted until they have independent verified-use ledgers. | Not broadened to five unrelated services. The Link ledger/checkout remains gated; no shared service-use evidence across the other services is present. No reward/entitlement was issued and no 14-day compensation was repeated. |
| Marketplace and creator rights | Mainnet SELECT counts: 0 listings, 0 sales, 0 rental intents/entitlements, 0 creator ownership/permissions/audit records, 0 PFO economy ledger rows and 0 PFO grants. The 30,000 catalogue entries are reusable draft blueprints, not live independent agents/contracts. | Catalogue and pricing/originality rules exist, but there is no populated live inventory, accepted creator rights attestation or settlement path. Do not seed artificial listings or economic balances. |
| Agents and governance | Mainnet SELECT counts: 4 agent runs, 2 proposals (both open) and 2 proposal votes. Hosted `/api/cloud-agent/run` is deliberately not ready. The Premium-gated workbench is a separate user-triggered path. | Local/read-only simulation and draft proposals only. Proposal approval is not execution. No arbitrary hosted agents, external actions, wallet signing or deployment is enabled. |
| Contracts | Live Pi Mainnet Horizon reported protocol 28. The readiness endpoint marks protocol 29/30, Stellar JS SDK, raw XDR decoding, Soroban transaction construction, contract deployment and wallet signing unsupported/not verified. | Draft specifications only. Do not infer Pi fork support from upstream Stellar capabilities. Build/compile/deploy and signing remain disabled pending official Pi support and independent security review. |
| Hermes / SoloHost / MCP | Hermes MCP Production Smoke passed transport initialization and read-only tool discovery. `/api/hermes/status` returns expected HTTP 401 when signed out. | Read-only MCP tools work. Local Hermes/SoloHost pairing and compute require the owner's device/session acceptance. Arbitrary hosted agent execution remains disabled. Do not give Hermes wallet, payment, session or elevated Supabase credentials. |
| Map, aircraft and indicators | Market API returned 7/7 requested Binance public 24-hour symbols. A bounded ADS-B request centred near Amman returned 44 aircraft within a 250 NM radius, but the records' observation time was 2026-12-30 16:23:44 UTC while the HTTP response was fetched at 22:50 UTC. Global Sense reported USGS/NASA EONET/GDACS/EMSC source status as ok but coverage `partial`; news was fresh but coverage `partial`, with GDELT rate limited. | Live, source-attributed data with limitations. ADS-B response was over six hours older than fetch time; display the observation timestamp and do not call those positions current. No global fear index, complete worldwide hazard coverage or scheduled airline paths are proven. |
| Obsidian / 4D | Local-first Obsidian/4D UI is deployed. Manual encrypted D1 copy flag is true on Primary and Backup. | Manual, session-gated cloud copy only; not continuous or automatic cross-device sync. No AI inference is enabled. |
| Pi Next | Production app and privacy page respond. Official Pi Next submission requirements were rechecked on 31 Dec 2026. | Developer Console registration for each team member, KYC, exact production URL/domain validation, assigned PiNet URL, final preview images and public demo-video submission are owner-controlled steps, not confirmed by cloud checks. |

## Link Sentinel and payment safety

**Link Sentinel remains closed.** Observed state:

- Vercel Production does not define `PI_LINK_INSPECTION_PAYMENTS_ENABLED`; Cloudflare Primary and Backup explicitly set it to `false`.
- Mainnet `pi_service_payment_intents` still has the 500-stroop-only constraint. The 300-stroop migration is absent and the table has no new service intents.
- The most recent quote captured in the prior audit returned `paymentViable=false` for 300 stroops, with an estimated network fee of 0.01 Pi. It is historical, not a freshly retrieved quote in this audit.
- A separate Pi Testnet app/wallet acceptance and server read-back for exactly 300 stroops remain outstanding.
- A new encrypted Mainnet backup and successful isolated PostgreSQL 17 restore drill remain outstanding.

A code-level fail-open was found in #524 source: Mainnet treated a missing Link flag as enabled unless explicitly set to `false`. This PR hardens the predicate so both networks are fail-closed unless their own network-specific flag is explicitly `true`. It does not set either flag, apply a migration, create an intent or authorize a payment. The three independent release gates remain mandatory.

Premium is separate. The current readiness endpoint reports the existing one-time 0.0001 Pi / 30-day U2A pass open with manual renewal. No purchase was initiated.

## Database and economic non-actions

- Supabase Mainnet is Free, PostgreSQL 17.12 and `ACTIVE_HEALTHY`. Security/performance/health checks completed with no findings returned at warning/critical severity.
- All SQL checks were SELECT-only. No schema update, migration, insert/update/delete, cleanup, retention change or data repair was performed.
- Existing 21 entitlement-gift rows and all payment/receipt history were preserved. No outage compensation was replayed.
- No Pi payment, A2U, x402, transfer, withdrawal, signing or settlement occurred.
- No paid upgrade, quota bypass or new provider account was used.

## Pi Next — owner actions

The current official [Pi Next page](https://minepi.com/pi-next/) sets the deadline to **5 Jan 2027, 23:59 PST / 6 Jan 2027, 07:59 UTC**. Every team member must register; one member submits each app. Requirements include an English name/description, compliant logo, preview images, PiNet integration, privacy policy and a public demo video no longer than three minutes. Registration, KYC, team entries, domain verification, assigned PiNet URL, screenshots and the final video/receipt require the owner's Pi account and Developer Web Console. None is claimed complete.

## Official and provider references

- [Pi Next requirements](https://minepi.com/pi-next/)
- [Pi Next registration](https://developers.minepi.com/hackathon/register)
- [Pi Platform API](https://developers.minepi.com/docs/api-reference/Platform)
- [Pi Authentication guide](https://developers.minepi.com/docs/authenticate-user/Authentication)
- [AISStream shutdown notice](https://github.com/aisstream/aisstream)
- [AISHub station requirements](https://www.aishub.net/join-us)
