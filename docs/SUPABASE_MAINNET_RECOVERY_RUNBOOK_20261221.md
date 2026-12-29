# Supabase Mainnet Recovery Runbook — 2026-12-21

## Current verified incident state

- Supabase project: foresight-paths-mainnet (zbnhrfndkonltgvwsiev), PostgreSQL 17.12.
- The Supabase Management API reports ACTIVE_HEALTHY, but direct SQL, table listing, extension listing and migration listing still fail with FATAL 57P03 / Hot standby mode is disabled.
- Unified logs in the 24-hour window report approximately 31,460 PostgreSQL 57P03 events and 33 disk/WAL-full errors; the latest observed `No space left on device` event is 2026-12-21 15:45:19 UTC. PostgREST and Auth continue to show database connection failures (HTTP 503 / PGRST000 / PGRST002).
- PostgreSQL recovery is actively replaying WAL: at 2026-12-21 17:19:56 UTC the log reported `redo in progress` at LSN `2C/C68E34C0`; at 17:22:46 UTC it reported LSN `2C/C6C831B8` (elapsed replay time 5,841 seconds). The direct SQL probe still fails with 57P03. Since the redo LSN is advancing and the last disk-full error is older than the latest replay messages, do not pause, restart, restore, or rewrite the database while this recovery attempt is making progress.
- Supabase Edge Functions are marked ACTIVE, but ACTIVE does not prove their database-backed work is healthy.
- Cloudflare Mainnet primary and backup Workers are deployed and use foresight-paths-mainnet-d1. D1 holds 17 Pi Horizon chain-evidence rows with 17 linked verification proofs and zero unlinked proofs. Payment intents, subscription payments, entitlements and wallet identity mappings in D1 are still empty.
- Vercel Mainnet activity now prefers non-empty direct D1 evidence and falls back to the fixed read-only Cloudflare Worker when the Vercel D1 binding is empty (main commit `33a2c3e`). PR #399 also updated the staged/post-promotion smoke gate to accept only an explicit news-cache timeout or HTTP 503 while health confirms the private ledger is unavailable and the feed is empty. A `READY` candidate is not the stable release until the official alias is verified.

## Isolated Development project observations (not Mainnet)

A read-only check of the separate `foresight-paths-dev` project succeeded, and an ephemeral temporary-table CRUD probe passed (INSERT, SELECT, UPDATE and DELETE within one transient probe; no persistent object was retained). This project is useful for safe tooling checks but is not a schema replica of Mainnet: its migration history does not align cleanly with the 77 repository migration files and includes development-only migration records. Never use it as the authority for Mainnet schema repair or type generation.

Development-only catalogue findings:

- 46 public tables; all 46 have RLS enabled.
- 46 public policies across 32 tables. There are zero write policies for `anon` or `public`. The broad `true` policies are service-role-only administrative policies, or SELECT-only policies for intentionally public datasets.
- 14 public tables and 3 private tables have RLS enabled but no client policies; this is default-deny, including `pi_economy_ledger`, `pi_economy_pfo_grants`, `pi_economy_reward_approvals`, `pi_service_payment_intents`, `treasury_buckets`, and `user_wallets`. Do not add client policies merely to make direct CRUD succeed.
- The Development project has zero Storage buckets and zero tables attached to the `supabase_realtime` publication. The application code has no direct `storage.from()`/bucket creation reference; its Realtime use is private Broadcast, not a request to publish sensitive tables.
- Development Advisors report 10 unindexed foreign keys and 30 unused indexes. These are informational only: some findings differ from newer checked-in migrations, and an index being unused in a low-activity development database is not proof it is safe to drop.

These results establish that the isolated Dev database can validate tools and access boundaries. They do not establish Mainnet RLS, Storage, Realtime, or schema state while the Mainnet database cannot be queried.

## Non-negotiable safety rules

1. Never run supabase db push, supabase migration up, SQL DDL, RLS changes, deletes, VACUUM FULL, index rebuilds or cron changes until the full database backup has been created and verified.
2. Do not drop or rewrite pi_subscription_*, user_wallets, private.pi_financial_*, or user_obsidian_vaults.
3. Do not treat the 17 Horizon records as 17 subscriptions. They contain 16 external inbound candidates and one self-transfer. Horizon evidence is not a Pi Platform payment ID or Pioneer UID.
4. Do not apply a blanket 48-hour cutoff. Preserve every verified receipt, payment-linked chain record, user record and intelligence record regardless of age.
5. Do not turn on checkout, A2U, wallet signing, x402 settlement, agent external actions or smart-contract deployment until the private receipt/entitlement ledger is restored and verified.
6. The database backup is sensitive. It is written under recovery-backups/, ignored by Git, and must not be uploaded to a public repository or sent to a third-party service.

## Tooling

Run from the repository root:

    .\scripts\windows\prepare-supabase-tools.ps1

To install the per-user tools using Scoop:

    .\scripts\windows\prepare-supabase-tools.ps1 -Install

This prepares the Supabase CLI, Deno, jq and PostgreSQL client tools. It never creates a Windows account or changes system permissions. Docker is inspected but not restarted unless -StartDocker is explicitly supplied.

The local Supabase stack is opt-in only:

    .\scripts\windows\prepare-supabase-tools.ps1 -StartLocalStack

Supabase's current documentation recommends at least 7 GB RAM for the full local stack. This device was previously reported as having 4 GB, so the script deliberately skips supabase start below that threshold. Remote diagnostics and backup do not require starting the full local stack.

## Supabase CLI v3 safety boundary

The current Supabase CLI documentation describes v3 as the current major. Its database commands target the local stack by default; use `--remote=zbnhrfndkonltgvwsiev` explicitly for any hosted database operation. Hosted changes prompt for confirmation. Do not add `--yes` to an interactive recovery command; it is reserved for a reviewed, non-interactive automation step after its target and backup have been verified. The migration-list command below already uses the v3 `--remote` form.

This repository already contains `supabase/config.toml`. Do not run `supabase init` over the existing configuration. CLI v3 accepts an existing `config.toml`; the new-project default of `config.jsonc` is not a reason to replace this project's file. The current config has no legacy `[inbucket]` section, so no SMTP-key rename is required.

CLI commands such as `db pull`, `db push`, `db dump`, `migration list/fetch/repair`, and `gen types` must always be reviewed with their target explicit. In v3, the local stack is the default unless `--remote` is supplied. Hosted function deployment and secret/config changes are also hosted operations: do not deploy or change secrets during this incident while PostgreSQL remains unavailable.

## Recovery sequence

### 1. Preflight only

    npm run supabase:preflight

This checks tool versions, environment-variable presence without displaying values, Supabase Auth HTTP reachability, and a read-only PostgreSQL connection probe. It never performs a write.

### 2. Create and verify the database backup

Set DATABASE_URL or SUPABASE_DB_URL in the local environment (do not commit it), then run:

The recovery script accepts only the direct host `db.zbnhrfndkonltgvwsiev.supabase.co`, or a Supabase pooler host whose username is `postgres.zbnhrfndkonltgvwsiev`. It rejects other project endpoints before running preflight SQL, diagnostics, or `pg_dump`; this prevents a Development URL from being mislabeled as a Mainnet backup.



    npm run supabase:backup

The command requires `SUPABASE_BACKUP_ENCRYPTION_KEY` (64 hex characters encoding 32 random bytes) in addition to the secured Mainnet database URL. It streams `pg_dump` directly through AES-256-GCM into `backup_pre_agent.sql.enc`; no plaintext SQL file is written to disk. It then authenticates/decrypts the encrypted stream in memory, validates the PostgreSQL completion footer, computes separate plaintext and ciphertext SHA-256 hashes, and writes a manifest without storing the encryption key. A missing/invalid key, unsuccessful dump, bad authentication tag, missing footer, or failed integrity check aborts the backup and removes the incomplete encrypted artifact.

Keep the encryption key separately in an approved recovery vault. Store the encrypted database artifact and manifest only on an encrypted, access-controlled volume, and verify the ciphertext hash after the second copy. This is a logical database backup; object contents stored outside PostgreSQL and provider-level project configuration require separate backup procedures. The isolated restore drill remains a separate acceptance gate.

### 3. Read-only diagnostics

Only after a stable SQL connection is available:

    npm run supabase:diagnostics

The SQL script reports database size, WAL size, replication-slot retention, table sizes and dead-tuple estimates, financial/subscription table estimates, retention cron jobs, Auth/Storage counts, Storage policies and RLS coverage. It contains no INSERT, UPDATE, DELETE, DDL, VACUUM or scheduling statements.

### 4. Pause legacy retention safely

Migration 20261221160000_pause_mainnet_retention_until_backup.sql replaces the old 48-hour pruning function with a no-op and unschedules any cron job whose name or command invokes it. It deletes no rows. Apply it only after the verified backup and a reviewed migration diff.

### 5. Reconcile and clean only after evidence review

- Compare supabase migration list --remote=zbnhrfndkonltgvwsiev with the checked-in migration files.
- Inspect actual cron job state and table sizes.
- Export verified historical records and the full subscription/payment ledgers.
- Identify duplicates using canonical primary identifiers and preserve a complete audit mapping.
- Delete only proven duplicates, malformed/unverified noise, and explicitly approved expired operational telemetry in small batches.
- Run ANALYZE after batches. Do not run VACUUM FULL on large live tables unless the space/lock impact has been assessed.
- Reconcile D1 evidence against Pi Platform receipts and authenticated Pioneer UIDs before importing or granting entitlements.

## If 57P03 persists

The Management API status is not proof that PostgreSQL accepts SQL connections. Do not retry large SQL queries, migrations, cleanup or schema pushes while 57P03 continues. This workspace has no Supabase project restart action exposed through the connected management tool. The Supabase dashboard's project restart/recovery path or Supabase support is required if the managed database process remains unavailable; do not trigger a restore operation as a substitute for a restart without an identified recovery point.

## Auth, Storage, Realtime and Edge Functions

- Preserve the existing Auth configuration and all Auth users. Do not reinitialize the project or replace existing JWT/session settings.
- List Storage buckets and policies before creating anything; bucket names and object permissions must be derived from application code and existing data.
- Keep Edge Functions deployed as-is while PostgreSQL is unavailable. Their ACTIVE status is not evidence that database RPCs or PostgREST work.
- After SQL recovery, run the Supabase security/performance/health issues checks and regenerate TypeScript database types from the recovered schema.
- Confirm each protected route checks the authenticated user server-side, never trusts client-supplied pi_uid, and keeps server-only service credentials off the client.

## Official references

- https://supabase.com/docs/guides/local-development
- https://supabase.com/docs/reference/cli/introduction
- https://supabase.com/docs/reference/cli/supabase-db-dump
- https://supabase.com/docs/reference/cli/supabase-start
