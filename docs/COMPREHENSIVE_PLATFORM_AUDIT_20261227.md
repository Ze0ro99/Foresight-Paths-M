# Foresight Paths — comprehensive release and integration audit

**Snapshot:** 2026-12-27 UTC  
**Mainnet repository:** `Ze0ro99/Foresight-Paths-M`  
**Mainnet base SHA:** `aaee61d3a0de7b79c971f6ff908d31e18fab78b3b717303dab00e2501f048060`  
**Testnet repository:** `Ze0ro99/Foresight-Paths`  
**Testnet main SHA (current at final reconciliation):** `fdd86b435180f8a34821323cb0fa340de547e206`

This is an evidence snapshot, not a claim that every feature is released or that a provider-side outage has been repaired. A green build, an HTTP 200 health endpoint, and a control-plane `ACTIVE_HEALTHY` status are not substitutes for a successful database query or end-to-end Pioneer acceptance.

## 1. Verified release path

The Mainnet release at the snapshot base has the following recorded results:

- Mainnet CI run 2847 completed successfully for the base commit.
- Vercel Mainnet Production deployment `dpl_BJseap6WQkZn8z9JTfDEugNnoQds` is `READY` for the same SHA.
- Cloudflare Mainnet Primary Worker deploy run 210 completed successfully. Its staged candidate was smoke-tested, promoted to 100% traffic, checked on the stable workers.dev endpoint, and its 30-minute Cron was verified.
- Cloudflare Mainnet Backup Worker deploy run 417 completed successfully. Its isolated candidate was smoke-tested, promoted to 100%, and checked on the stable backup endpoint.
- The shared Durable Object limiter provisioning workflow completed successfully.
- Hermes Foresight MCP Production Smoke run 262 passed the Streamable HTTP handshake and read-only tool catalogue checks. It reported nine tools, but correctly marked live data readiness as degraded.
- The guarded v2.1.0 release workflow completed its post-deployment checks and published the versioned GitHub release.

The Primary Worker usage report recorded 532 of 100,000 daily requests (0.53%), 99,468 remaining, 582 subrequests, and zero invocation errors at the time of that report. The Primary Worker exception reporter returned no stored Production exception events for the previous 24 hours. These are point-in-time usage/observability readings, not a monthly forecast or an availability guarantee.

## 2. Runtime status

| Component | Verified result | Interpretation |
|---|---|---|
| Mainnet application health | HTTP 200 | Application is running in restricted mode |
| Mainnet data backend | Temporarily unavailable | PostgreSQL is not accepting connections |
| Mainnet payment ledger | Temporarily unavailable | Payment execution remains disabled |
| Mainnet verified-chain evidence | HTTP 503, zero records | No public chain record or subscription claim is established by this endpoint |
| Mainnet Pi verification gateway | HTTP 200, identity configured | Configuration readiness only; not an interactive Pi Browser acceptance test |
| Mainnet payments/signing/A2U/transfers/x402 | Disabled | Retain fail-closed behavior |
| Testnet Pi verification | HTTP 200, Direct Testnet settings match | SDK/server Sandbox settings are consistent; payment execution still disabled |
| Hermes public MCP | Protocol/tool smoke passed | Transport is available; live ledger/source data remain degraded |
| Cloudflare Primary and Backup | Both deployed and smoke-tested | Runtime redundancy, not independent D1 data backup |

## 3. Supabase state and database recovery boundary

Mainnet project `zbnhrfndkonltgvwsiev` is reported as `ACTIVE_HEALTHY` by the management API, but SQL reads, table inspection and migration listing have repeatedly failed with:

```text
FATAL 57P03: the database system is not accepting connections
DETAIL: Hot standby mode is disabled.
```

**Additional PostgreSQL log evidence — read-only query at 2026-12-27 17:07 UTC:**
- 31 FATAL SQLSTATE `53100` events occurred from 14:21:37.564Z through 16:12:03.374Z: PostgreSQL could not write `pg_wal/xlogtemp.*` because the device reported `No space left on device`.
- 25,349 SQLSTATE `57P03` connection refusals were recorded from 2026-12-26 17:13:05.515Z through 2026-12-27 17:06:18.059Z.
- The latest startup log returned by the query, at 17:06:21.966Z, still said `redo in progress`, elapsed 3,215.65 seconds (~53.6 minutes), current LSN `2C/BE992280`.
- The same window includes repeated WAL redo completion markers followed by further 53100 write failures, consistent with repeated recovery attempts under disk exhaustion. This is not evidence by itself that user data was lost.

A successful management-plane status does not prove PostgreSQL is ready. Security/performance checks that cannot execute are unavailable checks, not a clean assessment. The provider must resolve the storage/WAL recovery condition or supply a verified backup/PITR path. No WAL cleanup, database restart, restore, DDL, migration or SQL write was attempted by this audit.

The separate Dev project `mlrbbnjoczpfmbgewgrm` accepts SQL queries. It is not a Mainnet clone, backup, recovery point or failover database.

**No Mainnet schema migration, data write, restore, restart, vacuum, WAL cleanup, or project recreation was performed by this audit.** Such operations must wait for provider-side PostgreSQL recovery and a verified backup/restore path. Mainnet payments, subscriptions and historical receipt reconciliation remain blocked until then.

## 4. Public D1 data plane

The dedicated public cache is Cloudflare D1 database `foresight-mainnet-public-cache` (`78fb7912-0803-4cba-b562-79fb48ba75a2`), separate from private Mainnet D1 `foresight-paths-mainnet-d1` (`a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900`).

The dedicated Production Public Cache D1 schema and initial seed were applied on 2026-12-26, using only the public-content migration `d1/public-cache-migrations/0001_public_content.sql`. The most recent recorded production read-back before this audit (2026-12-27 13:30 UTC) reported **446 news rows, 63 hazard rows, 1,867 CISA KEV rows and 4 source-registry rows**, with D1 size 2,617,344 bytes. Earlier scheduled cycles on 2026-12-27 10:30, 11:00, 11:30 and 13:30 reported completed dataset manifests. These are historical observations from the issue's production read-back logs, not a fresh direct D1 query performed in this turn.

A historical check at 16:06 UTC did record news HTTP 200 and hazards HTTP 503 (`PUBLIC_READ_UPSTREAM_UNAVAILABLE`). That result was superseded by a fresh Production API re-check at 17:07 UTC: news, hazards, sources and KEV all returned HTTP 200 / `ok`. The source registry returned exactly four sources—`cisa-kev`, `bbc-news-rss`, `nasa-eonet`, and `usgs-earthquakes`—all marked `fresh` with `last_success_at=2026-12-27T17:00:07.354Z`. No Testnet source appeared. The Vercel health endpoint still reports the private Supabase data backend/payment ledger unavailable; that is a separate data plane from the healthy public D1 endpoints at this check.

The public data export reads allowlisted public columns from the fixed Dev project with a publishable/anon key and fetches the CISA CC0 catalogue separately. The Preview importer has an explicit Preview database ID and rejects the private Mainnet and Production public-cache IDs. It uses bounded, idempotent upserts and import manifests. Production data is not copied from the Preview database.

The current Dev source registry contains `pi-testnet-horizon`. That source must not be exported to the Mainnet public dataset. The companion code change in this PR filters it in the PostgREST query and removes it again defensively before snapshot creation.

The Cloudflare Primary Cron is configured every 30 minutes and the public refresh switch is enabled in Primary configuration. This PR adds a fail-closed runtime check for all five required public-cache tables **and all nine named indexes** before each scheduled public write. It protects against a missing binding or partially migrated/restored schema; it does not re-create the already initialized Production schema or modify existing public data.

Post-review operational work still required:
1. Re-read the current D1 schema, dataset counts, manifests, and 30-minute refresh status through Cloudflare's read-only D1/observability paths.
2. Investigate and fix the hazard public-read HTTP 503 without weakening the fixed database/table allowlist.
3. Continue monitoring RSS/USGS/NASA EONET/CISA source freshness, per-source cooldowns, and manifest error codes.
4. Agree and implement a bounded retention/capacity policy before the public cache approaches its free-tier storage/request limits.
5. Keep Preview import seeding restricted to an explicit isolated workflow; the general PR Preview workflow currently skips the import step except for PR #410.

No private D1, Supabase Mainnet, identity, wallet, transaction, payment, receipt or entitlement records belong in this public data plane.

## 5. Branch and pull-request inventory

GitHub returned 462 Mainnet branches across five pages and 69 Testnet branches. Every listed branch, including both `main` branches, reported `protected=false` in the branch listing. This is a repository governance risk: main can be updated without a required review/status-check policy. The connected GitHub operations available in this workflow provide branch-protection/ruleset reads but not the corresponding protection-write operation, so this audit does not claim that branch rules were enabled.

### Mainnet open pull requests

| PR | Status | Current relationship to Mainnet | Assessment |
|---|---|---|---|
| [#444 comprehensive public-data/observability guard](https://github.com/Ze0ro99/Foresight-Paths-M/pull/444) | Ready for review (not merged) | 27 commits ahead, 0 behind; exact head `eb14fdcb...` is based on Mainnet SHA `aaee61d3...` | Adds fail-closed checks for 5 public-cache tables/9 indexes, Testnet source exclusion, strict heartbeat-only D1 diagnostics with no fabricated evidence rows, idempotent heartbeat normalization, and sanitized HTTP 400 mapping for allowlisted public-query validation failures. Mainnet CI #2862 and Cloudflare Preview #1353 both passed on this exact head. Vercel Prebuilt #2617 was skipped by the configured branch/release allowlist; no PR Production deployment occurred. |
| [#436 D1 Horizon heartbeat](https://github.com/Ze0ro99/Foresight-Paths-M/pull/436) | Draft | 9 commits ahead, 7 behind; diverged | Its diagnostic area partly overlaps the merged #443 fix. Rebase/review its additional route and library changes before any merge. |
| [#417 encrypted PioneerVault cloud copy](https://github.com/Ze0ro99/Foresight-Paths-M/pull/417) | Draft | 28 commits ahead, 439 behind; diverged | Dev migration and schema checks exist; Mainnet migration and real two-device Pi Browser acceptance are blocked by Supabase recovery. |
| [#414 v2.1.0 integration candidate](https://github.com/Ze0ro99/Foresight-Paths-M/pull/414) | Draft | 96 commits ahead, 439 behind; diverged | Includes referral compensation and historic paid claims. Requires a recovered DB, verified backup, receipt reconciliation, owner claim configuration and Pi Browser acceptance. Do not merge the stale branch as-is. |

The older draft Mainnet PR heads still need rebase/review and exact-head checks. Older successful runs documented inside their PR descriptions do not certify their newer heads.

### Testnet open pull requests

| PR | Exact-head CI | Vercel status | Remaining work |
|---|---|---|---|
| [#69 fail-closed workbench environment guard](https://github.com/Ze0ro99/Foresight-Paths/pull/69) | Success | Success | Real Pi Browser acceptance |
| [#68 strict Supabase/payment isolation](https://github.com/Ze0ro99/Foresight-Paths/pull/68) | Success | Success | Pi Browser, ownership and cross-user acceptance |
| [#70 restore Testnet hazard source boundary](https://github.com/Ze0ro99/Foresight-Paths/pull/70) | Success | Success | Review recovered source provenance; no function redeploy yet |
| [#67 public catalogue/community RPC ACLs](https://github.com/Ze0ro99/Foresight-Paths/pull/67) | Success | Build-rate limit | Review migration; apply only in Testnet after exact ACL/read-flow checks |
| [#66 Testnet environment matrix](https://github.com/Ze0ro99/Foresight-Paths/pull/66) | Success | Build-rate limit | Validate Pi Portal SSO evidence and exact current metadata |
| [#65 unified HttpOnly Pi host session](https://github.com/Ze0ro99/Foresight-Paths/pull/65) | Success | Build-rate limit | Real Pi Browser session, reauthentication, logout/revocation and cross-user acceptance |

**Merged during this audit:** [Testnet PR #71 Hono 4.13.28 dependency security update](https://github.com/Ze0ro99/Foresight-Paths/pull/71), squash commit `2dc4d838fa9c92505390c272b869bfad854aa496`. It changed `package-lock.json` only, was one commit ahead/zero behind, and its exact-head CI #511 and Vercel checks succeeded. The post-merge Testnet CI #512 and Vercel Production deployment `dpl_AzChNhj7UFH4NhRM4DgBo6KcZFTx` were building/pending at the time of this audit update.

The Vercel build-rate-limit events on Testnet PRs #65–#67 were not failed GitHub CI checks. No paid Vercel upgrade was made or requested.

## 6. Open issue register

### Mainnet

- [#423 Production public cache and freshness](https://github.com/Ze0ro99/Foresight-Paths-M/issues/423): Production schema/seed are already applied and scheduled refresh has completed multiple manifests; hazard public-read availability, source freshness/cooldowns and retention/capacity policy remain under review.
- [#420 consolidated Mainnet operations and recovery](https://github.com/Ze0ro99/Foresight-Paths-M/issues/420): single recovery/readiness coordination record; remains open.
- [#415 isolated D1 U2A emergency ledger](https://github.com/Ze0ro99/Foresight-Paths-M/issues/415): D1 payment/entitlement write path is not a verified replacement for Supabase; all Mainnet charging gates remain false.
- [#413 financial receipt/receivable/payable reconciliation](https://github.com/Ze0ro99/Foresight-Paths-M/issues/413): blocked on PostgreSQL recovery and backup; do not infer a cash receivable/payable from Horizon observations.
- [#412 free-tier ephemeral cloud agent](https://github.com/Ze0ro99/Foresight-Paths-M/issues/412): `/api/cloud-agent/run` remains fail-closed; Workers AI invocation is disabled and no free quota is confirmed.
- [#409 free public data plane/browser-local analytics](https://github.com/Ze0ro99/Foresight-Paths-M/issues/409): dedicated public D1 schema/seed exist; public API availability is partial and browser-local analytics remain separate. R2 is not enabled and no Queue is configured.
- [#318 single Pi session handoff for standalone portals](https://github.com/Ze0ro99/Foresight-Paths-M/issues/318): requires issuer/audience/nonce/replay/revocation enforcement and real cross-origin Pi Browser acceptance.
- [#257 nine independent portal repositories](https://github.com/Ze0ro99/Foresight-Paths-M/issues/257): repositories exist, but source snapshot synchronization remains blocked because `PORTAL_SYNC_READ_TOKEN` is not configured.
- [#321 model-backed Abu Saiden assistant](https://github.com/Ze0ro99/Foresight-Paths-M/issues/321): current consumer fallback is deterministic; provider free-tier availability is not confirmed, so no billable AI invocation was enabled.

### Testnet

- [#64 remove persisted Pi bearer tokens from browser host sessions](https://github.com/Ze0ro99/Foresight-Paths/issues/64): addressed in the open session-hardening PR #65; do not close until PR acceptance.
- [#59 Pi Testnet-native x402 adapter](https://github.com/Ze0ro99/Foresight-Paths/issues/59): discovery/design only; settlement remains disabled.
- [#13 AI Studio V1 reliability/security work packet](https://github.com/Ze0ro99/Foresight-Paths/issues/13): remains open and needs a separate scoped acceptance pass.

## 7. Other components and free-tier constraints

- Primary and Backup Workers share the same private Mainnet D1 data store. Worker redundancy does not make that D1 data independently backed up.
- The shared Durable Object limiter has been provisioned and has its own usage protections. Workers AI remains bound but disabled; no free-tier confirmation was established.
- Hermes MCP is a public, read-only data connector. It does not execute agents, contracts, subscriptions, transfers or payments.
- Hermes/SoloHost packages are local Pi Desktop packages; their device lifecycle and real hardware/resource behavior cannot be certified by cloud CI alone.
- SoloHost's deterministic compute worker is not connected to a verified official Pi distributed-computing coordinator. Do not represent it as active Pi network compute or rewards.
- No R2 bucket, Cloudflare Queue or Cloudflare plugin connection was created. R2 was previously unavailable for this account until enabled in Cloudflare's dashboard; no paid conversion was made.
- The Vercel Mainnet and Testnet projects and their Supabase targets remain separate. The old Vercel project `foresight-paths-m` is not the serving Mainnet project.

## 8. Actions in the companion code change

- Add a fail-closed check requiring all five dedicated public-cache application tables before the scheduled public D1 writer runs.
- Skip the refresh with a bounded diagnostic when the public cache schema is absent, partially initialized, malformed or unavailable.
- Exclude the Testnet Horizon source in the Dev PostgREST export and again in local snapshot processing.
- Add regression tests for missing/partial D1 schema, D1 query errors, Testnet source exclusion and scheduled-writer gating.
- Preserve existing Mainnet/Testnet separation and all payment, signing, A2U, transfer, entitlement and AI feature gates.

No secret values were read, written, copied or rotated. No Production D1 migration, Production data import, Supabase Mainnet write or paid resource was created by this change.

## 9. Release gates that remain external to this pull request

This PR can fix the known code-level safety defects, but it cannot force Supabase to resume PostgreSQL, recover provider storage, perform a verified full backup/restore, provide missing owner-held credentials, or complete interactive Pi Browser/Pi Desktop acceptance. Those are separately verifiable release gates and must remain open until their evidence exists.


### Additional exact-head review notes — 2026-12-27 17:25 UTC

- Latest PR #444 application/test head: `eb14fdcb08ca596b2b3f077c70918068461eb8346d0b9c769a11e372a1b2ec7d`; compare against production base `aaee61d3a0de7b79c971f6ff908d31e18fab78b3b717303dab00e2501f048060` reports 27 commits ahead and zero behind. It changes 12 files (+642/-21) and remains open/ready for review; no PR production deployment was requested.
- Additional Vercel-proxy regression fix accepts only the exact empty-evidence 503 envelope with a valid normalized D1 heartbeat. It returns zero activity rows, keeps `pioneerUidMapped=false` and `subscriptionEntitlementVerified=false`, and rejects a Testnet envelope, nonzero record count, malformed status, or any identity/entitlement claim. The normalizer accepts its own canonical output so the activity route can safely revalidate without dropping it. The public-data Next.js proxy also preserves only allowlisted HTTP 400 validation codes after an 8 KiB bounded parse and rebuilds the response locally; mismatched bodies, unknown codes and all D1/runtime errors remain generic 503 responses.
- Exact-head Mainnet CI #2862 completed successfully: dependency audit reported zero vulnerabilities; 1,425 unit tests passed; lint, PowerShell runtime fixtures, official SoloHost validator, TypeScript, Supabase Edge checks, Production build, OpenNext Worker build, local Worker artifact verification and Abu Saiden limiter bundle validation passed. Wrangler size measurement was skipped by a branch-specific workflow rule. Cloudflare Preview #1353 completed successfully at `https://pr-444-foresight-paths-m.kamelkadah910.workers.dev`; the exact Worker built, isolated Preview DB migrations applied, homepage, `/api/health` and all four read-only Public D1 datasets passed (empty Preview cache is valid; public-data import was intentionally skipped). Usage report recorded 595/100,000 account-wide daily requests (0.60%), 99,405 remaining, 607 subrequests and zero invocation errors; Primary Worker exception reporter returned no stored Production events for the previous 24 hours. Vercel Mainnet Prebuilt #2617 was skipped by design and no Vercel Preview or Production deployment was listed for this branch.
- A fresh Supabase Mainnet table-read attempt at this snapshot still failed with `57P03`; the provider-side database outage remains the blocking external incident.
- Testnet `main` is `2dc4d838fa9c92505390c272b869bfad854aa496`; exact CI run #512 passed after the Hono 4.13.28 lockfile security update. Testnet PR heads #65–#70 each also passed exact-head CI (runs #518, #517, #516, #514, #513 and #515). The six current Testnet PR heads #65–#70 also each completed CI successfully (runs #518, #517, #516, #514, #513 and #515 respectively); they remain open pending real Pi Browser session, cross-user, logout/revocation and provider-preview acceptance. None were merged as part of this Mainnet PR.
- The Mainnet Supabase Edge Function listing reports six active functions, each with `verify_jwt=false`. Their individual application-level controls differ. In particular, CISA/hazard/news refresh endpoints currently validate the project publishable API key and fixed-source/cadence behavior; a private scheduler HMAC/rate-limit layer is still a separate security task requiring caller-side secret provisioning and acceptance. Do not simply flip `verify_jwt` to true without replacing existing scheduler callers.


### Final Mainnet public cache check — 2026-12-27 17:38 UTC

- The latest live Mainnet public-cache check at 2026-12-27 17:38 UTC returned HTTP 200 / `ok` for news (5), hazards (5), KEV (5), and sources (4); all four source rows were fresh. `limit=10` remains invalid (supported maximum is 8); the current Production proxy still reports a generic 503 for that invalid input, while this PR adds sanitized HTTP 400 mapping for it after rollout.


## 10. Testnet and Dev reconciliation — 2026-12-27

This section supersedes the earlier Testnet PR inventory where its older rows still describe #67 and #70 as open.

**Current Testnet main:** `fdd86b435180f8a34821323cb0fa340de547e206`.

Merged during this audit:
- [PR #71](https://github.com/Ze0ro99/Foresight-Paths/pull/71): Hono 4.13.28 dependency lockfile security update; CI and Vercel checks passed, post-merge CI passed, Production deployment reached READY.
- [PR #67](https://github.com/Ze0ro99/Foresight-Paths/pull/67): least-privilege ACLs for public agent catalogue tables and Community helper functions; CI/Vercel passed, merged, then applied to the Dev database and privilege read-back verified.
- [PR #70](https://github.com/Ze0ro99/Foresight-Paths/pull/70): restores the Testnet hazard source normalization/refresh implementation in version control and adds strict Supabase project-host validation to news/hazard refresh code; CI/Vercel passed, merged, then deployed to Dev as `hazard-refresh` v3 and `news-refresh` v7. No Mainnet Edge Function deployment occurred.

**Supabase Dev ACL verification after migration `20261227172837`:**
- `anon` and `authenticated` can SELECT from `agent_catalog_templates` and `agent_catalog_counts`.
- Both client roles cannot INSERT, UPDATE or DELETE those catalog rows.
- PUBLIC/anon cannot EXECUTE `community_is_moderator()` or `community_moderate_message(uuid,text,text)`.
- `authenticated` and `service_role` retain EXECUTE.
- No catalog data was modified by the ACL migration.

**Current open Testnet PRs:** #65 HttpOnly host sessions, #66 the environment matrix update, #68 strict project/payment isolation, and #69 fail-closed workbench guard. Their branches were updated to include the latest Testnet main commit. Exact-head automated checks have been rerun after these updates; #65/#68/#69 still require real Pi Browser acceptance before merge. #66 is documentation-only and is being revalidated after the environment-matrix refresh.

**Edge Functions:** the Dev project currently reports `agent-workbench` v9, `news-refresh` v7 and `hazard-refresh` v3 as ACTIVE. News-refresh emitted POST HTTP 200 log entries after deployment. The sampled log window did not show a post-deployment hazard-refresh invocation; deployment success must not be described as an invocation smoke test. No database-local rows were found in Dev `cron.job` for these refresh functions; this does not rule out external/on-demand triggers.

**Network boundary:** these Testnet changes were applied to the Testnet repository and Supabase Dev project only. Mainnet Supabase, Mainnet payment ledger, wallet signing, A2U, outgoing transfers and x402 settings were not changed.


## 11. Final exact-head and provider recovery reconciliation — 2026-12-27 18:04 UTC

This section supersedes earlier point-in-time rows in this document where the PR head, Testnet main SHA, public-data endpoint state, branch inventory or PostgreSQL log totals differ.

### Exact Mainnet release and PR #444

- Mainnet `main` remains `aaee61d3a0de7b79c971f6ff908d31e18fab78b3b717303dab00e2501f048060`. GitHub reports its commit signature as verified.
- The latest PR #444 branch head at this reconciliation is `df226c58d389ba0f901ef1bb85a3e477752efe6a575ba6f311a448631f1a726f`, based on that exact Mainnet SHA. Compare reports 28 commits ahead and 0 behind. The PR is open, ready for review, and mergeable; it has not been merged or promoted.
- Exact-head Mainnet CI run `52147112297` completed successfully. Exact-head Cloudflare Worker Preview run `52147112237` completed successfully. The Vercel Mainnet Prebuilt workflow run `52147112227` was skipped by the configured branch/release allowlist; there was no Vercel PR Production deployment. The skipped Vercel workflow is not counted as a successful Preview deployment.
- The latest PR branch commit is a 64-character SHA-256 object ID, but GitHub reports that individual commit as unsigned. This is not a SHA-1/SHA-256 object-format mismatch. The Mainnet base commit remains signed and verified.
- PR #444 keeps the Mainnet database, payments, D1 Production schema, secrets and Worker Production settings unchanged. It is the consolidated code-level safety/observability PR; it cannot repair Supabase provider storage or complete owner-device acceptance.

### Current GitHub branch, PR and issue inventory

- The Mainnet repository returned 462 branches across five pages; the Testnet repository returned 69 branches. Every listed branch, including both `main` branches, reported `protected=false`. The GitHub rulesets endpoint returned an empty list for both repositories. The available connected GitHub operations in this workflow do not expose a branch-protection/ruleset write operation; an account administrator must configure required PR review and status checks in GitHub Settings. No branch was deleted or rewritten during this audit.
- Current open Mainnet PRs:
  - #444: 28 ahead / 0 behind; ready for review; exact-head Mainnet CI and Cloudflare Preview successful; Vercel PR Preview skipped by policy.
  - #436: 9 ahead / 7 behind; Draft and diverged. Rebase and exact-head review are required before any merge; do not merge the stale base directly.
  - #417: 28 ahead / 439 behind; Draft and heavily diverged. The encrypted PioneerVault code and Dev migration are not Mainnet-ready; PostgreSQL recovery and real two-device Pi Browser acceptance remain blockers.
  - #414: 96 ahead / 439 behind; Draft and heavily diverged. Do not merge this stale v2.1.0 candidate; historic payment claims/referral compensation still require backup, receipt reconciliation and owner-side acceptance.
- Current open Testnet PRs:
  - #65 HttpOnly Pi host sessions: 34 ahead / 0 behind; exact-head CI succeeded.
  - #66 Testnet environment matrix: 6 ahead / 0 behind; exact-head CI succeeded.
  - #68 strict Supabase/payment isolation: 12 ahead / 0 behind; exact-head CI succeeded.
  - #69 fail-closed workbench environment guard: 10 ahead / 0 behind; exact-head CI succeeded.
  - These remain separate Testnet changes and still need the stated Pi Browser/cross-user/logout acceptance. They are not merged by Mainnet PR #444.
- The live open-issue register contains nine non-PR Mainnet issues: #423 public D1 cache, #420 Mainnet operations/recovery, #415 isolated U2A ledger, #413 financial reconciliation, #412 ephemeral cloud agent, #409 public data/browser-local analytics, #321 model-backed Abu Saiden assistant, #318 single Pi session handoff, and #257 portal repositories. Testnet has three non-PR issues: #64 host-held Pi bearer tokens, #59 Testnet x402 adapter, and #13 V1 reliability/security packet. These remain tracked; an open issue is not an implemented feature.

### Live endpoint checks at final reconciliation

- Mainnet Vercel `/api/health`: HTTP 200, `operational_with_restricted_features`. The application is available, while private `dataBackend` and `paymentLedger` are `temporarily_unavailable`; payments, subscriptions, wallet signing, A2U, transfers and x402 remain disabled.
- Mainnet public-data proxy: news, hazards, KEV and sources each returned HTTP 200 with status `ok`; observed page sizes were 5, 5, 5 and 4 rows respectively. This confirms the public Cloudflare D1 plane is serving the four public datasets at this check, independently of private Supabase PostgreSQL.
- Mainnet `/api/pi/mainnet-activity`: HTTP 200 with a partial response. Mainnet `/api/pi/verified-chain-evidence`: HTTP 503 / `unavailable`. No chain record, payment receipt, Pioneer UID mapping or subscription entitlement is inferred from a heartbeat.
- Testnet `/api/health`: HTTP 200 in restricted mode. Its response explicitly reports payment execution and entitlement delivery disabled and keeps its Testnet-only project/network configuration.
- These HTTP probes are point-in-time endpoint checks. They do not prove interactive Pi Browser login, provider-side database recovery or historical receipt reconciliation.

### Newest Mainnet PostgreSQL log aggregation

A read-only unified-log query over the most recent 24 hours ending at approximately 2026-12-27 18:04 UTC returned:

| Log condition | Count | First seen | Last seen |
|---|---:|---|---|
| SQLSTATE `57P03` — database not accepting connections | 25,470 | 2026-12-26 18:05:11.658 UTC | 2026-12-27 18:04:34.919 UTC |
| WAL recovery `redo in progress` | 2,318 | 2026-12-26 18:05:05.321 UTC | 2026-12-27 18:04:25.603 UTC |
| SQLSTATE `53100` — no space writing `pg_wal/xlogtemp.*` | 31 | 2026-12-27 14:21:37.564 UTC | 2026-12-27 16:12:03.374 UTC |

The newest redo diagnostic reported an elapsed recovery duration of approximately 9,713 seconds and a current LSN of `2C/C6785718`. This is consistent with an ongoing PostgreSQL recovery path under earlier disk-exhaustion conditions. It does not prove data loss, but it is direct evidence that PostgreSQL is not ready for application SQL connections. The management API still reporting `ACTIVE_HEALTHY` does not override the SQL/log evidence.

The recovery boundary remains unchanged: no restart, restore, vacuum, WAL removal, migration, SQL write, project recreation, billing upgrade or payment enablement was attempted. Supabase Mainnet `list_migrations` and `list_tables` continue to fail with `57P03`; Mainnet security/performance advisors are unavailable rather than clean.

### Current Edge Functions and Dev advisories

- Mainnet has six active Edge Functions: `news-refresh` v12, `pi-mainnet-indexer` v11, `hermes-runtime` v2, `cisa-kev-refresh` v2, `agent-workbench` v15 and `hazard-refresh` v7. All six report `verify_jwt=false`; this metadata flag alone does not describe their application-level authentication. The indexer, Hermes and agent workbench have custom server-side boundaries. CISA/news/hazard fixed-source refresh endpoints currently rely on a project publishable key plus fixed-source and cadence guards; a private scheduler HMAC/rate-limiting design remains tracked in issue #420 and must be rolled out with a coordinated caller-secret update. Do not simply enable JWT verification and break existing scheduler callers.
- Dev has three active Edge Functions: `agent-workbench` v9, `news-refresh` v7 and `hazard-refresh` v3. Its current migration list reaches `20261227172837` (`restrict_public_catalog_and_community_rpc`). The Testnet/Dev ACL work remains separate from Mainnet.
- Current Dev linter findings are all informational: 18 RLS-enabled tables without policies, 10 unindexed foreign keys and 30 unused indexes. The RLS findings include private/server-only and ledger tables where no client policy is intentional; do not add broad policies to silence the linter. Review FK indexes by query usage and unused-index candidates before any change.
- Mainnet Supabase security/performance advisor checks remain unavailable due to the failed database connection. This is not a passing security assessment.

### Remaining blockers and explicit owner/provider actions

1. Supabase must recover PostgreSQL storage/WAL replay or provide a verified no-cost recovery path. After SQL is accepting connections, run read-only preflight, obtain an encrypted verified backup/checksum, test restore in an isolated target, and only then reconcile migrations, RLS, receipts and financial journals.
2. A repository administrator must enable branch protection/rulesets for both `main` branches with PR review and exact CI required checks. The connected tool set cannot perform that write.
3. Issue #420 must track the scheduler-HMAC/rate-limit rollout for source refresh Edge Functions without breaking Cron callers.
4. Testnet PRs #65/#66/#68/#69 require their remaining Pi Browser acceptance; Mainnet PRs #436/#417/#414 require rebase or continued draft/hold treatment as stated above.
5. Do not turn on Workers AI, paid providers, R2, Queues, or any non-free service without verifying its account tier and remaining quota. The current free-tier boundaries remain in force.

No additional production variables, secrets, migrations, ledger data or payment flags were changed during this reconciliation.
