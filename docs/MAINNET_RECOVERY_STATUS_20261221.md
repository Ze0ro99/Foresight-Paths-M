# Mainnet Recovery Status and Cloudflare Cutover Plan — 2026-12-21

**Status: full recovery is not complete. PostgreSQL still rejects SQL connections with 57P03. A bounded emergency import has staged 17 verified Pi Horizon payment-operation records and 17 matching evidence hashes in Cloudflare D1. This is chain-evidence preservation only: no Pioneer UID, Pi Platform payment ID, subscription payment, or entitlement has been fabricated or activated.**

This document records verified incident findings plus a bounded, idempotent, evidence-only D1 import. It is not approval to alter Supabase, Worker production settings, Pi payment gates, or Mainnet deployments.

## 1. Verified incident snapshot

Verification date: 2026-12-21. The Supabase log query covered a 24-hour interval around 2026-12-20/21.

- Supabase Management API reports project `zbnhrfndkonltgvwsiev` as `ACTIVE_HEALTHY`, but a read-only SQL probe (`select 1`) fails with `FATAL 57P03: the database system is not accepting connections; Hot standby mode is disabled`.
- Unified logs show PostgreSQL `57P03` repeatedly (30,263 occurrences in the sampled 24-hour query; latest returned at 2026-12-21 10:57:21 UTC). Related Auth, Storage and workflow logs also contain 57P03.
- PostgreSQL `53100` occurred 58 times in the same query; the newest returned at 2026-12-21 07:15:15 UTC. Sample messages explicitly say PostgreSQL could not write to `pg_wal/xlogtemp.*` because there was `No space left on device`.
- This proves a PostgreSQL disk/WAL write failure. It is not merely a dashboard status issue.
- The 196.027 GB figure from the owner's Usage screenshot is **Logs Query bytes scanned**, across the `All projects` selector. It is not stored logs, WAL, or PostgreSQL database bytes. Deleting PostgreSQL rows cannot reverse historical Logs Query bytes scanned.
- The separate 500 MB Database Size and 2 GB physical Free-plan disk figures are different meters. A small logical database size does not prove physical WAL/system-file headroom.

Do not run SQL maintenance, retention, bulk deletes, `VACUUM FULL`, log polling loops, or Supabase pause/restore as a disk-cleanup shortcut while SQL returns 57P03.

## 2. What Cloudflare currently has

Existing Cloudflare resources were inspected without writes:

- Worker primary: `foresight-paths-m`.
- Worker backup: `foresight-paths-mainnet-backup`.
- Both Workers have a D1 binding to the same database: `foresight-paths-mainnet-d1` (`a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900`). The backup Worker is therefore not an independent database backup.
- D1 is in the EU jurisdiction. Its size was 376,832 bytes before the emergency evidence import and 385,024 bytes after it (about 0.37 MB), with read replication disabled.
- Before the emergency import, the core business tables were empty. After the import, the evidence tables contain 17 `pi_verified_chain_records` and 17 linked `pi_chain_record_verifications`; all 17 links read back successfully. Counts remain zero in `user_wallets`, `pi_payment_intents`, `pi_subscription_payments`, `pi_subscription_entitlements`, `pi_financial_transactions`, `pi_financial_entries`, `agent_execution_receipts`, `news_items`, `source_registry`, `user_agents`, `user_obsidian_notes`, and `hazard_events`.
- The D1 schema is an evidence/landing structure, not a recovered copy of Supabase user data or a populated subscription ledger.
- Primary and backup Worker observability both had logs enabled with 100% head sampling and persistence; traces were enabled and sampled at 10%; query strings were redacted. No production observability setting was changed.
- The current Worker configuration still contains the canonical Supabase URL, a required Supabase secret binding, and public Supabase client configuration. The presence of a D1 binding does not prove that all application routes have been migrated away from Supabase.
- Mainnet Pi payments, payment-ledger readiness and entitlement-ledger feature gates remain disabled. They must remain disabled until receipt reconciliation and the new ledger are independently verified.

## 3. Hard technical boundary

Cloudflare Workers and D1 cannot remotely free the managed Supabase PostgreSQL filesystem or replay its private WAL. Cloudflare can serve as the replacement application/data layer, but it cannot extract records from a database that rejects connections unless one of these exists:

1. a valid existing export/backup that can be read independently; or
2. a provider-managed recovery that makes PostgreSQL readable long enough to produce a verified export.

A temporary Supabase recovery/restore may require the project to run while the export is taken. This is not the same as keeping Supabase as the long-term production database. If a no-cost provider-managed recovery/export is not available, do not claim that data has been recovered; locate an independently restorable backup or prior export first.

## 4. Safe recovery and migration sequence

### Gate A — preserve and recover the source

1. Keep the database unchanged while 57P03/53100 persist. Do not run retention or pruning.
2. Request/confirm a no-cost provider-managed disk/WAL recovery path, if offered for this Free project. Do not upgrade the plan or trigger a paid resize.
3. If PostgreSQL becomes readable, first perform only read-only health checks: connectivity, recovery state, logical DB size, and physical disk/WAL headroom.
4. Inspect the live `cron.job` inventory and relation-size metadata before touching any history table. The applied state of tracked migrations is not proof of live state.
5. Confirm a restorable backup/export and its timestamp before changing scheduled jobs or removing any rows.
6. If necessary, use the tracked low-temperature recovery procedure in `docs/MAINNET_WAL_FULL_RECOVERY_20261220.md` and `docs/DATABASE_RETENTION_MAINNET.md`. Verify migration history and job state first; do not run an older, larger-batch implementation.

### Gate B — produce a verifiable export

1. Export to an encrypted, access-controlled artifact outside the failing database.
2. Record the export timestamp, schema revision, table row counts, per-file SHA-256 hashes, and export completeness.
3. Separate data into at least four classes:
   - verified successful Pi chain receipts/payments;
   - pending/approved intents with no verified final receipt;
   - expired/cancelled/failed intents;
   - non-financial operational records (news, hazards, source registry, notes, agent metadata).
4. Never convert a pending intent into a successful payment, entitlement, wallet balance, or financial journal entry.
5. Validate Pi network, transaction hash, receiving wallet, amount in stroops, confirmation/finality evidence, and idempotency key against authoritative Pi chain/platform evidence before importing any successful financial record.

### Gate C — stage and import into D1

1. Use the isolated Preview D1 database first. Do not write a recovered export directly to the production D1 database.
2. Validate the export against the exact D1 schema. The current schema must be reviewed for a separate, explicit pending-intent state before importing records whose source state cannot map safely to the current constraints.
3. Import in bounded, restartable batches. Use deterministic idempotency keys and upserts only where the source identity is authoritative. Persist a batch checkpoint and source-file hash.
4. Respect D1 Free quotas: 5 million rows read/day, 100,000 rows written/day, 5 GB total account storage, and 10 databases. Usage limits reset at 00:00 UTC; a daily read/write cap can stop further queries until reset.
5. Reconcile every table: source count, accepted count, rejected count, duplicate count, and SHA-256/checksum evidence. Stop on any unexplained difference.
6. Keep financial imports disabled until every payment row is chain-verified and every entitlement has a matching verified payment. Preserve pending intents as pending; do not grant entitlements.
7. Only after a successful Preview comparison should a separate reviewed production cutover be proposed.

### Gate D — only then clean obsolete data

- Never delete the 196 GB Logs Query metric; it is scanned-volume accounting, not a stored table.
- PostgreSQL `cron.job_run_details` is a separate possible source of row bloat. Its size is currently unknown because SQL is unavailable.
- After verified export, verified import, and a clean reconciliation report, consider only bounded retention of explicitly eligible operational rows.
- Preserve payment, intent, transaction-hash, wallet, entitlement, private financial and audit records.
- Use ordinary `VACUUM`/statistics maintenance only after database recovery and disk headroom are confirmed. Do not use `VACUUM FULL` as emergency cleanup.

## 5. Workload distribution and free-tier guardrails

The current official Cloudflare limits retrieved for this plan are:

- Workers Free: 100,000 requests/day, 10 ms CPU per invocation, 128 MB memory, 50 external subrequests per request.
- D1 Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total account storage, 10 databases.

The migration and steady-state design must therefore:

- Cache public read-only news, source and hazard snapshots; avoid hitting PostgreSQL or D1 for every page render.
- Run refreshes on one shared cadence/lock, with backoff and jitter; never trigger multiple independent source crawlers for the same refresh window.
- Batch D1 writes and record a checkpoint; enforce idempotency and bounded retries.
- Reserve D1 write budget first for identity/financial reconciliation and verified entitlements; low-priority news refreshes must defer when quota is low.
- Keep expensive inference local on Hermes where feasible; cloud inference must remain opt-in and budget-gated.
- Sample diagnostic logs intentionally. Do not continuously query broad Supabase log windows; the query scan itself contributes to Logs Query bytes scanned.
- Treat the backup Worker as compute/route redundancy only until it has an independent data recovery strategy.

## 6. Atlassian, local collector, and SoloHost/Hermes

### Atlassian

The Atlassian connector returned an empty accessible-resource list during this verification. No Jira/Confluence site was available to create or synchronize work items. A successful Atlassian identity lookup alone does not establish site access.

After the user connects the intended Atlassian site, create an incident epic and linked tasks for: PostgreSQL recovery/export, D1 schema/import, receipt reconciliation, workload controls, Vercel cutover, and local SoloHost acceptance. A local computer startup does not automatically start a cloud Jira connector; local collection requires an installed and operator-authorized local agent/service.

### SoloHost/Hermes

The repository already contains a SoloHost Hermes package and readiness documentation. Its intended boundary is a local, user-controlled Hermes runtime with a public read-only Foresight MCP connection; it is not an autonomous production database administrator.

The current repository configuration still points Hermes pairing/heartbeat at the Supabase `hermes-runtime` Edge Function. That path must be moved to a reviewed Cloudflare Worker/D1 implementation before Hermes can be an independent collector during a Supabase outage.

The package should continue to follow Pi's SoloHost contract: immutable public image tags, `docker-compose.yml` plus `config_options.yml`, one `pi.ui.primary: "true"` UI service, loopback-only published UI port, named volumes, and no host bind mounts or privileged access. Verify the exact files with the authoritative SoloHost validator and then test install, login, selected model, read-only MCP, restart persistence, update and uninstall on the user's Pi Desktop device. Remote cloud tools cannot verify the local Docker daemon or start containers on the user's computer.

Keep Hermes read-only for public datasets and draft artifacts. Do not mount Pi API keys, wallet seeds, signing keys, Supabase secret/service keys, payment ledgers, or browser session tokens into Hermes. Local model use requires Docker Model Runner to be enabled on the host and sufficient memory; a package validator does not prove inference works on the actual device.

## 7. Tool applicability

- Coding Agent: suitable for implementation planning and bounded code review; it does not restore the remote database by itself.
- GitHub: use isolated branches and PRs; do not merge/deploy to Mainnet without separate approval.
- Cloudflare: suitable for the replacement Worker/D1 layer and observability, subject to free quotas.
- Vercel: keep the current application deployment separate from the database incident; the latest deployment was READY and the last 24-hour runtime-error query returned no errors.
- Atlassian: blocked until a site is connected to the connector.
- AJAXX Data Scrubber: a personal data-broker privacy/removal service, not a database-row scrubber, WAL cleanup tool, or ETL pipeline.
- Plugin Creator: no new plugin is required to perform the current recovery; creating one would not add database access or make local agents run at computer startup.

## 8. Completion criteria

Recovery is not complete until all of the following are evidenced:

- PostgreSQL either returns a verified export or an independent backup is restored/readable.
- Export metadata, row counts and hashes are retained.
- D1 Preview import passes schema, idempotency, count and checksum checks.
- Verified Pi receipts reconcile to payment rows and entitlements; pending intents remain separate.
- Production cutover passes read/write smoke tests with all financial gates still disabled until a separately reviewed activation.
- Supabase retention/log cleanup is bounded, source-backed and performed only after verified export and disk headroom.
- Worker/D1/Vercel quota monitors and backpressure tests pass under expected load.
- Jira/Confluence tasks synchronize only after the intended Atlassian site is accessible.
- SoloHost/Hermes completes a real local Pi Desktop lifecycle test.

**Current outcome: not recovered, not imported, not cleaned, and not cut over.** This status is intentionally explicit to prevent a schema-only D1 database or a green Preview from being mistaken for restored Mainnet data.


## 9. Backup-source discovery update — 2026-12-21 12:27 UTC

A second, explicit inventory was completed after the initial recovery report:

- The Supabase organization currently reports `plan=free` / `tier_free`. Supabase's current Free-plan guidance says automatic daily backups and PITR are not included. The Management API documents `GET /v1/projects/{ref}/database/backups`, but the connected Supabase toolset exposes no backup-list, backup-download, or restore-point action. Do not interpret `restore_project` as a database-backup restore API; it is a project restore operation, not a backup inventory/download endpoint.
- The linked Library was exhaustively paged: 107 files across two pages. No PostgreSQL dump/archive (`.dump`, `.backup`, `.pgdump`, `.pgcustom`, `.sql.gz`, or equivalent) was present. The similarly named recovery ZIPs were opened and contain Pi Horizon reconciliation CSV/JSON, a README, and an aggregate read-only entitlement-audit SQL file; they do not contain PostgreSQL schema/data.
- GitHub default-branch searches for `supabase db dump`, `pg_dump`, and `SUPABASE_DB_URL` did not find a database backup workflow or dump. The Actions artifact inventory returned six `github-pages` artifacts, not database archives.
- Cloudflare R2 bucket inventory returned API error `10042` (“Please enable R2 through the Cloudflare Dashboard”). R2 was not enabled. The existing Cloudflare D1 remains a separate schema-only landing database and is not a copy of Mainnet.
- A read-only local discovery script `Find-ForesightDbBackups.ps1` exists in the user's Library. It is a script, not a scan result. It currently searches selected standard folders and `C:\\ServerAutomation`; it does not exhaustively scan every fixed volume or all AppData locations. No output inventory from the Windows host was returned in this verification.
- A fresh read-only SQL probe at 2026-12-21 12:27 UTC still failed with `FATAL 57P03` / `Hot standby mode is disabled`.

**Conclusion:** no independently restorable Mainnet database backup has yet been found or verified. This is not proof that no local/off-site backup exists. The remaining no-cost discovery gate is an actual read-only inventory from the Windows host and any external/OneDrive/Drive backup location. Do not restore, overwrite, or import anything until a candidate is identified, its file type and timestamp are established, and its archive/schema integrity is checked.


## 10. Pi Mainnet 0.0001-Pi subscription reactivation review — 2026-12-21

A live recheck was performed against the configured app wallet's complete Horizon payments history, including the user's supplied transaction and the 16 external amount-match candidates in `pi_mainnet_payment_reconciliation_2026-12-20.csv`.

### Chain evidence

- The supplied transaction `94fae05a7b55913f052238d688474a2fb8e6d7206a42080fd14317849432b5ea` was fetched live from Pi Horizon. Its transaction is successful and its only operation is a native-Pi `payment` for `0.0001000` Pi, to the same recipient account seen in the candidate set.
- The complete account-history page contained 27 payment operations; its next-page cursor returned an empty page. Exact filter (successful native `payment`, destination equal to the app wallet, amount exactly `0.0001000` Pi) returns **17 operations**: **16 external inbound transfers** from **13 distinct source wallets**, plus **one self-transfer** from the app wallet back to itself. The 16 external transfers total `0.0016` Pi; the self-transfer is `0.0001` Pi and is not a customer-originating payment.
- Horizon transaction-detail read-backs confirmed all 17 transactions successful with one operation each. The 16 external transactions have distinct opaque 28-character memos. This proves the chain transfers reached the app wallet; it does not establish that any of the 16 was a valid app subscription purchase.

### App-level subscription requirements

The current Mainnet subscription implementation in `lib/pi-mainnet-payments.mjs` requires all of the following from the authenticated Pi Platform PaymentDTO: a payment identifier, `user_uid` matching the authenticated Pi session, `direction=user_to_app`, `network=Pi Network`, exactly 1,000 stroops, the fixed memo `Foresight Paths Premium — 30 days`, matching app/plan/duration/schema metadata, no cancellation, and the configured receiving wallet.

The current `app/api/pi/subscriptions/complete/route.ts` also requires an existing server-approved payment intent for that verified UID/payment ID, then completes and re-reads the PaymentDTO and checks `developer_completed`, `transaction_verified`, `transaction.verified`, exact txid and recipient before invoking the subscription ledger RPC.

The 16 external Horizon candidate memos are distinct 28-character values, not the fixed subscription memo above. They do not disclose a Pioneer UID or Pi Platform payment ID. Therefore none should be promoted to a paid entitlement solely from amount, sender wallet, destination or Horizon memo.

### Current write-path readiness

- A fresh Supabase `SELECT 1` still fails with PostgreSQL `57P03` / `Hot standby mode is disabled`.
- Cloudflare D1 now contains 17 chain records and 17 linked Horizon proofs, with zero missing proof links. Counts remain zero for `pi_subscription_payments`, `pi_subscription_entitlements`, `user_wallets`, `pi_payment_intents`, and `entitlement_adjustments`. D1 preserves chain facts but cannot yet activate a subscription for any of these senders.
- The existing Mainnet migration `20261212100000_subscriber_outage_recovery_gift.sql` states that its idempotent 3-day extension was applied on 2026-12-12 to active, unexpired paid entitlements. The live per-user gift rows cannot be inspected while PostgreSQL rejects SQL connections.
- A new five-day outage compensation has **not** been applied. It must use a separate campaign key and auditable, idempotent adjustment records, avoid duplicating the earlier three-day gift, and update only entitlements tied to server-verified paid records.

### Recovery decision

No subscription was reactivated, no 30-day pass was replayed, and no five-day compensation was written. The 16 chain transfers remain candidates pending Pi Platform PaymentDTO / server ledger reconciliation and a working database. After recovery, reconcile payment IDs and txids to authenticated Pi UIDs, deduplicate by payment identity without discarding separate genuine renewals, preserve the original payment timestamps when reconstructing expiry, inspect the earlier gift audit rows, then apply the five-day campaign exactly once per eligible verified Pioneer.


## 11. Live payment/service gate recheck — 2026-12-21 13:07 UTC

The latest live verification resolves the receiving-wallet question but confirms that payment fulfillment is still blocked. The Horizon account history now resolves the count as 17 chain operations (16 external candidates plus one self-transfer), and those chain facts have been staged separately in D1:

- The Vercel Production `PI_APP_WALLET_ADDRESS` is `GB7EKKXHOCCMVN5SQNJ6IVILY53KSVH2DPMJ66P6272CWCJO7DUJMFVZ`. This exactly matches the destination (`to`) of the supplied transaction and the 16 Horizon candidate transfers. Therefore those chain transfers reached the currently configured Mainnet app receiving wallet.
- Vercel Production environment flags read back as: `PI_MAINNET_APP_ENABLED=true`, `PI_MAINNET_PAYMENTS_ENABLED=true`, `PI_PAYMENT_INTENT_LEDGER_READY=true`, `PI_ENTITLEMENT_LEDGER_ENABLED=true`, `PI_MAINNET_PAYMENTS_APPROVED=true`, `PI_SANDBOX_MODE=false`, and `NEXT_PUBLIC_PI_SANDBOX_MODE=false`. The separate compatibility flag `PI_PAYMENTS_ENABLED` remains `false`.
- Live `/api/pi/feature-readiness` reports the Mainnet U2A integration, server API key presence, receiving wallet and the four payment/approval/ledger flags as configured/enabled, but reports `ledgerAvailability=unavailable`, `ledgerSchemaReachable=false`, `paymentEvidenceStatus=unavailable`, `checkoutEnabled=false`, and `monthlySubscription.ledgerReady=false`. It explicitly says existing receipts and entitlements have not been assessed; this must not be mistaken for an empty ledger.
- Live Vercel `/api/health` reports `dataBackend=temporarily_unavailable`, `payments=ledger_unavailable`, and `subscriptions=ledger_unavailable`.
- Cloudflare primary and backup Worker settings both still target the same D1 database and Supabase Mainnet project. Both have `PI_PAYMENTS_ENABLED=false`, `PI_PAYMENT_INTENT_LEDGER_READY=false`, `PI_ENTITLEMENT_LEDGER_ENABLED=false`, and `PI_MAINNET_PAYMENTS_APPROVED=false`. Both public Worker `/api/health` endpoints report data backend temporarily unavailable and payments/subscriptions disabled. The Workers do not have an independent, populated subscription ledger; the D1 chain-evidence staging is not an entitlement ledger.
- The latest Vercel Production deployment remains `READY` for commit `9908410b87f282c1e8c8fd120eb06fa762f1c8f534c7f0f5145b2e20da603dae`; this is application deployment readiness, not payment ledger readiness.

**Action taken:** no payment, entitlement, wallet, Worker, Vercel, Supabase, AI, agent, or service gate was changed. Reopening U2A checkout while the private ledger is unreachable risks taking new payments without durable intent/completion records or subscription fulfillment. Enabling the Worker-side flags would not repair this: D1 subscription, payment-intent, and user tables remain empty, and Worker bindings still point to the failing Supabase backend. The 17 staged Horizon rows are chain evidence only. A2U, outgoing transfers, signing, x402, autonomous external agent actions, and smart-contract execution remain disabled. No paid update or resource upgrade was initiated.

**Next activation gate:** recover read access to the existing Supabase ledger or produce and validate an independent export; reconcile the 16 external wallet-to-app transactions to Pi Platform payment identifiers, UIDs and completed/verified receipts; apply the separate five-day compensating entitlement adjustment once per verified eligible Pioneer; then perform the Pi Browser U2A smoke test and enable checkout only after successful server-side approval, completion, read-back and durable entitlement write.


## 12. Emergency Pi Horizon evidence intake to Cloudflare D1 — 2026-12-21 13:40 UTC

This bounded fallback used the independent public Horizon API and Cloudflare D1; it did not start or restore Supabase.

- Retrieved the live Pi Mainnet Horizon root. It declares network passphrase `Pi Network`, protocol version 28, and indexed ledger `30,385,155` at the time of verification.
- Retrieved the configured app wallet's full `/accounts/{wallet}/payments?limit=200&order=desc` page. It returned 27 operations. The supplied next-page cursor returned zero records, so there were no additional older operations in the account history.
- Exact filter: successful `payment` operation, native Pi asset, destination equal to the configured app wallet, amount exactly `0.0001000` Pi. Result: **17 operations**.
- Breakdown: **16 external inbound transfers** from **13 distinct source wallets**, totaling **0.0016 Pi**, plus **one self-transfer** from the app wallet to itself, totaling **0.0001 Pi**. The self-transfer is a real chain operation, but not a customer payment. All 17 amounts sum to 0.0017 Pi in operation records.
- Fetched all 17 transaction-detail records from Horizon. Each transaction was successful and had one operation. The 16 external transactions each had a distinct opaque 28-character memo; none was treated as a UID or Platform payment ID.
- Imported all 17 chain facts into `pi_verified_chain_records` and all 17 matching evidence fingerprints into `pi_chain_record_verifications`. Each proof records `pi_horizon_mainnet`, `Pi Network`, exact transaction URL, ledger sequence and SHA-256 evidence fingerprint. Inserts are idempotent via `ON CONFLICT(txid) DO NOTHING`.
- Post-import read-back: **17 chain records**, **17 linked proof records**, **0 missing proof links**, **16 external transfers**, **1 self-transfer**. D1 Studio returned all 17 joined rows.
- No rows were inserted into `user_wallets`, `pi_payment_intents`, `pi_subscription_payments`, `pi_subscription_entitlements`, or `entitlement_adjustments`; all remain at zero. No expiry or status changed.
- Supabase Management API still reports the project `ACTIVE_HEALTHY`, but its SQL probe still fails with `57P03` / `Hot standby mode is disabled`. The existing `pi-mainnet-indexer` Edge Function was inspected: it writes chain records to Supabase PostgREST and requires a private scheduler credential plus a database RPC; it does not provide a D1 import path while PostgreSQL rejects connections.
- No Supabase project start/restore, Supabase database write, Worker/Vercel setting change, payment-gate change, wallet action, outgoing transaction, paid upgrade, or production deployment was performed.

**Reconciliation conclusion:** the expected 17-operation count is now represented in D1 as chain evidence. It is **not 17 subscriptions**. The 16 external payments remain subscription candidates until each can be mapped through Pi Platform server-side payment records to a real payment ID, authenticated Pioneer UID, and the original approved/completed receipt. The current subscription completion route requires that Platform/API evidence and a server-approved intent; Horizon alone cannot satisfy that route.

**Companion export:** the JSON and CSV audit files contain all 17 records, including memo, source/destination, amount, ledger, operation ID, tx hash, self-transfer classification, Horizon link, and evidence fingerprint. They are chain-evidence exports, not entitlement import files.


## 13. Cloudflare D1 read-only fallback for Pi Observatory activity — 2026-12-21

A focused application-code recovery change was added on the same draft recovery branch:

- Added `lib/pi-mainnet-d1-fallback.mjs` to normalize only records with provider `pi_horizon_mainnet`, network `Pi Network`, valid account/hash/operation/ledger fields, the exact official Horizon transaction URL, and a 64-character SHA-256 evidence fingerprint. Stroops are formatted using integer arithmetic; no floating-point monetary conversion is used.
- Updated `GET /api/pi/mainnet-activity` to read `DB` through the Cloudflare runtime context in parallel with the existing Supabase requests, and merge/deduplicate verified D1 rows into the existing `data.recent` and `data.flow` properties consumed by the Observatory UI.
- The response adds a separate `chainEvidence` block and explicitly returns `pioneerUidMapped=false` and `subscriptionEntitlementVerified=false`. The D1 fallback does not alter `/api/pi/feature-readiness`, checkout, payment intents, entitlements, or any payment feature flag.
- Existing Observatory components already consume `data.flow` for the transaction-flow graph and `data.recent` for recent activity; no separate UI rewrite was required.
- Added unit tests for exact stroops formatting, verified-record normalization, self-transfer classification, rejection of invalid provider/network/URLs/hashes/amounts/accounts, and the separation between activity evidence and subscription readiness. The four targeted helper tests passed locally; the full GitHub CI Unit tests and TypeScript type check also passed.
- GitHub CI run `50812256212` completed with `success`, including dependency audit, lint, unit tests, type check, production build and local OpenNext artifact build/validation. Cloudflare Preview run `50812255957` completed with `success`; the Preview workflow applied D1 migrations only to its isolated Preview database and smoke-tested the homepage and `/api/health`.
- The Preview `GET /api/pi/mainnet-activity` endpoint returned HTTP 200 with the new response structure. Its isolated Preview D1 returned zero evidence rows, so `chainEvidence.recordCount=0` there. This is expected for a newly created Preview database and must not be confused with the production D1 database, which holds the 17 imported evidence rows.
- The Vercel Mainnet Prebuilt Deploy workflow `50812255969` was `skipped`; no Vercel production build or promotion was performed. The PR remains open and Draft; no merge to `main` or production Worker deployment was performed.

**Deployment boundary:** the D1 activity fallback is implemented and Preview-tested, but it is not yet active on the production application until the reviewed code is merged and the intended Cloudflare Worker release is deployed. The separate production D1 evidence rows are already staged, but the currently deployed app code does not yet expose them.

**Payment-reconciliation boundary:** the fallback displays only public chain activity. It does not prove that an operation is a valid U2A subscription or identify its Pioneer. The Pi Platform API's documented read endpoint is `GET /payments/{payment_id}`; the documented incomplete-server-payment listing is specifically for A2U server payments. No documented API endpoint provides reverse lookup from a Horizon `txid` to a U2A `payment_id`. A legitimate entitlement restoration therefore still requires the Platform payment identifier and its matching server-side PaymentDTO/UID evidence.
