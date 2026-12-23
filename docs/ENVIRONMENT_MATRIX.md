# Mainnet Environment Matrix

**Snapshot:** 2026-12-19 (UTC; live deployment and environment metadata inspected).  
**Repository:** `Ze0ro99/Foresight-Paths-M`  
**Rule:** this document records observed configuration only. Secret values, user identities, payment records and wallet material are deliberately excluded.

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

The separate non-live Vercel project environment listing reports `PI_PAYMENTS_ENABLED=false`, but Production entries for `PI_PAYMENT_INTENT_LEDGER_READY`, `PI_ENTITLEMENT_LEDGER_ENABLED`, and `PI_MAINNET_PAYMENTS_APPROVED` were `true`.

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

## 8. PioneerVault encrypted cloud copy — source status after 2026-12-19 snapshot

The follow-up branch `feat/obsidian-encrypted-cloud-vault-sync-20261223` adds an optional manual encrypted cloud-copy path. This is **source code under review**, not a statement that any connected Supabase deployment has the new table or that cloud sync is live.

- The browser remains the default storage location. No automatic or background synchronization is enabled.
- The browser encrypts the full local backup using PBKDF2-SHA-256 (600,000 iterations) and AES-256-GCM before sending it to the application API.
- The API requires a verified Pi application session and binds the row to the UID returned by Pi Platform. The browser cannot select or submit an owner UID.
- Supabase receives a ciphertext envelope, revision and timestamps only. The passphrase and note plaintext are never sent to Supabase.
- The proposed table is server-only: RLS enabled, no anon/authenticated policies, and table grants restricted to the service role. Conditional revisions prevent silent cross-device overwrites.
- Obsidian AI Brain does not read, decrypt, index, embed or prompt from this cloud copy. AI provider flags remain independently gated.
- The migration is checked into the development branch only. It has not been applied to Dev or Mainnet. Mainnet SQL still returns PostgreSQL `57P03`; no Mainnet backup or migration can be verified while this condition persists.

Required before enabling this feature on a live hostname: exact-head CI and isolated Preview, Dev-only migration/schema/RLS test, Pi Browser authenticated upload/restore/delete acceptance, wrong-passphrase/tamper/conflict acceptance, and separate owner review after Supabase Mainnet recovery and verified backup.
