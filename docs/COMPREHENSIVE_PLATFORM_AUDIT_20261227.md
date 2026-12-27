# Foresight Paths — comprehensive release and integration audit

**Snapshot:** 2026-12-27 UTC  
**Mainnet repository:** `Ze0ro99/Foresight-Paths-M`  
**Mainnet base SHA:** `aaee61d3a0de7b79c971f6ff908d31e18fab78b3b717303dab00e2501f048060`  
**Testnet repository:** `Ze0ro99/Foresight-Paths`  
**Testnet main SHA:** `24248260550a6655b70bb49096581e3bb391e2fe`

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

A successful management-plane status does not prove PostgreSQL is ready. Security/performance checks that cannot execute are unavailable checks, not a clean assessment.

The separate Dev project `mlrbbnjoczpfmbgewgrm` accepts SQL queries. It is not a Mainnet clone, backup, recovery point or failover database.

**No Mainnet schema migration, data write, restore, restart, vacuum, WAL cleanup, or project recreation was performed by this audit.** Such operations must wait for provider-side PostgreSQL recovery and a verified backup/restore path. Mainnet payments, subscriptions and historical receipt reconciliation remain blocked until then.

## 4. Public D1 data plane

The dedicated public cache is Cloudflare D1 database `foresight-mainnet-public-cache` (`78fb7912-0803-4cba-b562-79fb48ba75a2`), separate from private Mainnet D1 `foresight-paths-mainnet-d1` (`a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900`).

The public cache currently lacks its application schema; its state was previously observed with only Cloudflare's internal `_cf_KV` table. Consequently, `/api/public-data` can return HTTP 503. The intended public-only migration is `d1/public-cache-migrations/0001_public_content.sql`.

The public data export reads approved public columns from the fixed Dev project with a publishable/anon key and fetches the CISA CC0 catalogue separately. The Preview importer has explicit Preview database IDs and rejects the private Mainnet and Production public-cache IDs. It uses bounded, idempotent upserts and import manifests. This is not permission to copy the Preview database into Production.

The current Dev source registry contains `pi-testnet-horizon`. That source must not be exported to the Mainnet public dataset. The companion code change in this PR filters it in the PostgREST query and removes it again defensively before snapshot creation.

The Cloudflare Primary Cron is configured every 30 minutes, and the public refresh switch is enabled in the Primary configuration. Before this PR, it could invoke the public writer even when the dedicated public D1 schema had not been created. This PR adds a fail-closed runtime check for all five required public-cache tables. It skips the public write until the complete schema exists; it does not create or migrate Production tables.

The following remain explicit post-review Production steps:
1. Verify the public-cache D1 identity and permissions.
2. Take and verify a Cloudflare Time Travel/bookmark recovery point.
3. Apply only the public-content migration to the dedicated public-cache D1.
4. Run the approved public-only export and clean dry-run; require zero rejected rows and a passing privacy scan.
5. Import through an idempotent, bounded Production-only path.
6. Verify dataset row counts, source foreign keys, provenance hashes, freshness states and all four public read endpoints.

No private D1, Supabase Mainnet, identity, wallet, transaction, payment, receipt or entitlement records belong in this public data plane.

## 5. Branch and pull-request inventory

GitHub returned 461 Mainnet branches across five pages and 70 Testnet branches. Every listed branch, including both `main` branches, reported `protected=false` in the branch listing. This is a repository governance risk: main can be updated without a required review/status-check policy. The connected GitHub operations available in this workflow provide branch-protection/ruleset reads but not the corresponding protection-write operation, so this audit does not claim that branch rules were enabled.

### Mainnet open pull requests

| PR | Status | Current relationship to Mainnet | Assessment |
|---|---|---|---|
| [#436 D1 Horizon heartbeat](https://github.com/Ze0ro99/Foresight-Paths-M/pull/436) | Draft | 9 commits ahead, 7 behind; diverged | Its diagnostic area partly overlaps the merged #443 fix. Rebase/review its additional route and library changes before any merge. |
| [#417 encrypted PioneerVault cloud copy](https://github.com/Ze0ro99/Foresight-Paths-M/pull/417) | Draft | 28 commits ahead, 439 behind; diverged | Dev migration and schema checks exist; Mainnet migration and real two-device Pi Browser acceptance are blocked. |
| [#414 v2.1.0 integration candidate](https://github.com/Ze0ro99/Foresight-Paths-M/pull/414) | Draft | 96 commits ahead, 439 behind; diverged | Includes referral compensation and historic paid claims. Requires a recovered DB, verified backup, receipt reconciliation, owner claim configuration and Pi Browser acceptance. Do not merge the stale branch as-is. |

The current heads of these three Mainnet PRs did not return exact-head workflow-run evidence during this audit. Older successful runs documented inside their PR descriptions do not certify the newer PR heads.

### Testnet open pull requests

| PR | Exact-head CI | Vercel status | Remaining work |
|---|---|---|---|
| [#71 Hono 4.13.28 dependency update](https://github.com/Ze0ro99/Foresight-Paths/pull/71) | Success | Success | Review and merge independently; it is not part of the Mainnet PR |
| [#69 fail-closed workbench environment guard](https://github.com/Ze0ro99/Foresight-Paths/pull/69) | Success | Success | Real Pi Browser acceptance |
| [#68 strict Supabase/payment isolation](https://github.com/Ze0ro99/Foresight-Paths/pull/68) | Success | Success | Pi Browser, ownership and cross-user acceptance |
| [#70 restore Testnet hazard source boundary](https://github.com/Ze0ro99/Foresight-Paths/pull/70) | Success | Success | Review recovered source provenance; no function redeploy yet |
| [#67 public catalogue/community RPC ACLs](https://github.com/Ze0ro99/Foresight-Paths/pull/67) | Success | Build-rate limit | Review migration; apply only in Testnet after exact ACL/read-flow checks |
| [#66 Testnet environment matrix](https://github.com/Ze0ro99/Foresight-Paths/pull/66) | Success | Build-rate limit | Validate Pi Portal SSO evidence and exact current metadata |
| [#65 unified HttpOnly Pi host session](https://github.com/Ze0ro99/Foresight-Paths/pull/65) | Success | Build-rate limit | Real Pi Browser session, reauthentication, logout/revocation and cross-user acceptance |

The Vercel failures on Testnet PRs #65–#67 were reported as the Hobby build-rate limit, not as failed GitHub CI. No paid Vercel upgrade was made or requested.

## 6. Open issue register

### Mainnet

- [#423 Production public cache migration/seed](https://github.com/Ze0ro99/Foresight-Paths-M/issues/423): public-cache schema and verified public-only import still outstanding.
- [#420 consolidated Mainnet operations and recovery](https://github.com/Ze0ro99/Foresight-Paths-M/issues/420): single recovery/readiness coordination record; remains open.
- [#415 isolated D1 U2A emergency ledger](https://github.com/Ze0ro99/Foresight-Paths-M/issues/415): D1 payment/entitlement write path is not a verified replacement for Supabase; all Mainnet charging gates remain false.
- [#413 financial receipt/receivable/payable reconciliation](https://github.com/Ze0ro99/Foresight-Paths-M/issues/413): blocked on PostgreSQL recovery and backup; do not infer a cash receivable/payable from Horizon observations.
- [#412 free-tier ephemeral cloud agent](https://github.com/Ze0ro99/Foresight-Paths-M/issues/412): `/api/cloud-agent/run` remains fail-closed; Workers AI invocation is disabled and no free quota is confirmed.
- [#409 free public data plane/browser-local analytics](https://github.com/Ze0ro99/Foresight-Paths-M/issues/409): public cache setup remains incomplete; R2 is not enabled and no Queue is configured.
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
