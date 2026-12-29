# Supabase Mainnet Backup and Restore Drill

**Target:** Supabase Mainnet project `zbnhrfndkonltgvwsiev`  
**PostgreSQL:** 17.x (the checked Mainnet server is 17.12)  
**Status at 2026-12-28:** SQL connectivity restored; no new backup or independent restore drill was completed in this audit.

## Purpose and safety boundary

This runbook covers a logical database backup and a separate isolated restore test. It is not a migration or cleanup procedure.

- Never run a test restore against Mainnet.
- Do not restore over the existing Development project: its schema is not a verified Mainnet replica.
- Do not apply pending migrations, disable retention jobs, run `VACUUM`, or delete data as part of this backup operation.
- The private database URL is a secret. Keep it in a local, access-controlled environment file or secure environment injection; never paste it into chat, GitHub, Jira, terminal transcripts, or logs.
- The backup file contains private user and financial records. Store it only on an encrypted, access-controlled volume. Do not commit or upload it to the repository.
- This logical dump does not include Supabase Storage object contents or provider-managed global configuration; those require separate backup procedures.

## 1. Pre-flight on the secured operator machine

Use a clean checkout of the approved Mainnet repository branch and inspect the recovery tooling before execution.

Required tools:

- Node.js supported by the repository.
- `pg_dump` and `psql` version 17 or later.
- `pg_restore` version 17 or later for format inspection if needed.
- A secure destination volume with sufficient free space for the dump and a second verification copy.

Create a local environment entry for `DATABASE_URL` or `SUPABASE_DB_URL` using the Supabase Mainnet direct database host or the project-specific session pooler username. The repository script rejects URLs that do not target Mainnet project `zbnhrfndkonltgvwsiev`. Set SSL mode to `require`. Do not use the public anon/publishable key as a database password.

From the repository root:

```powershell
node scripts/supabase-recovery.mjs --preflight
```

Confirm that the displayed project ref is exactly `zbnhrfndkonltgvwsiev`, PostgreSQL tools are present, and the connection result is `connected`. The script redacts database URLs in connection diagnostics. Stop on any target mismatch, `57P03`, `53100`, disk-full response, or connectivity failure.

Before dumping, confirm physical free disk with the Supabase dashboard/support and the destination volume. The SQL database-size and WAL-directory measurements are not a substitute for the provider's physical disk headroom. An earlier snapshot recorded a ~68 MB SQL size, a ~480 MiB WAL-directory measurement, and an unresolved historical ~1.3 GB size discrepancy. These are historical observations, not current physical free-space measurements. The read-only audit on 2026-12-28 at 18:18 UTC measured 98 MB of logical database size; physical disk headroom remains unverified. Reconcile the current size and disk headroom with Supabase Dashboard/support before assuming a small dump.

## 2. Create the encrypted logical Mainnet dump

Before creating a dump, `--backup` performs a fresh Mainnet `psql` readiness probe. It refuses to start `pg_dump` unless the project-specific connection succeeds, `pg_is_in_recovery() = false`, and `transaction_read_only` is `off`. Run `--preflight` first as an operator check, but do not rely on an earlier preflight alone.

### Encryption key

Generate a dedicated 32-byte random key locally:

```powershell
openssl rand -hex 32
```

Store the 64-character hexadecimal result in the secured operator environment as:

```text
SUPABASE_BACKUP_ENCRYPTION_KEY
```

Do not commit this key, store it beside the backup, upload it to the repository, or paste it into chat/issues. Keep a separate recovery copy in a password manager or encrypted key vault, with access restricted to the backup operators. Losing the key makes the backup unrecoverable.

### Create and verify

Run:

```powershell
node scripts/supabase-recovery.mjs --backup
```

The repository tool:

1. Validates `DATABASE_URL` / `SUPABASE_DB_URL` against the exact Mainnet project ref.
2. Requires `pg_dump` 17 or newer and verifies the server is not in recovery and is not read-only.
3. Requires a 32-byte `SUPABASE_BACKUP_ENCRYPTION_KEY` before starting the dump.
4. Streams PostgreSQL plain-format output directly from `pg_dump` through AES-256-GCM into `backup_pre_agent.sql.enc.partial`. It does not create an intermediate plaintext SQL file.
5. Appends the 128-bit GCM authentication tag and renames the encrypted file only after `pg_dump` exits successfully.
6. Streams the encrypted file back through the authenticated decryptor without writing plaintext to disk, verifying the GCM tag, PostgreSQL completion footer, decrypted byte count and plaintext SHA-256.
7. Computes a separate ciphertext SHA-256 and writes a manifest containing both hashes, encrypted and plaintext byte counts, algorithm, nonce/tag sizes, and the project ref. The encryption key itself is never stored in the manifest.

The encrypted output is `backup_pre_agent.sql.enc`. The manifest is `backup_manifest.json`. Both are placed in a timestamped directory under `recovery-backups`, or under `SUPABASE_BACKUP_DIR` when explicitly set. Restrictive file permissions are applied where supported.

The tool does not change the database. It does not run `VACUUM`, DDL, cleanup, cron changes, migrations or data writes. On any dump, encryption, authentication or footer failure, it removes the incomplete `.partial` artifact and stops.

On Windows, inspect the destination NTFS ACLs explicitly; POSIX mode bits alone are not a substitute for Windows ACL protection. Copy the encrypted dump and manifest to a second encrypted storage location. Verify the ciphertext SHA-256 after copying. Keep the encryption key separate from both copies.

This logical dump does not include Supabase Storage object contents or provider-managed global configuration; those require separate backup procedures.

### Windows PowerShell 5.1 operator helper

For a Windows operator workstation, run this helper from the approved repository checkout:

\`\`\`powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\run-supabase-mainnet-encrypted-backup.ps1
\`\`\`

The helper requires an existing folder on a local fixed drive whose volume encryption has been confirmed by the operator. It creates a unique per-run subdirectory with an explicit NTFS allowlist for the current Windows user, Local System, and local Administrators; it does not change the parent folder ACL. It requires at least the larger of 1 GiB or twice the live logical database size as free space.

It prompts for the exact Mainnet PostgreSQL URL and the separately stored 64-character encryption key using hidden secure input. It validates the Mainnet project host, runs the repository's fresh read-only \`--preflight\`, verifies \`pg_dump\` 17+, then invokes the encrypted streaming backup. It checks the resulting manifest, project ref, encryption/authentication flags, and ciphertext SHA-256 before reporting success. The connection URL and encryption key are never passed as process command-line arguments, written to a file, or printed by the helper. Process-scoped environment variables are cleared or restored when the helper exits.

The key is a separate recovery requirement: store it in an approved password manager or encrypted recovery vault, not inside the backup directory or beside the encrypted dump. The helper does not copy backups to a second device and does not run a restore drill. After it succeeds, copy the encrypted dump and manifest to a second encrypted location and verify the ciphertext SHA-256 there. The isolated restore drill remains mandatory.

This helper does not run automatically in GitHub Actions and does not modify the database. It only creates a backup when an operator explicitly launches it locally and supplies the required connection and key.

## 3. Isolated restore drill

The encrypted dump is not considered restore-verified until it has been restored to a separate disposable PostgreSQL 17 / Supabase-compatible environment.

- Use a local loopback PostgreSQL target only (`localhost`, `127.0.0.1`, or `::1`). The repository restore helper rejects all hosted targets, including both Mainnet and Dev Supabase URLs.
- Prepare an empty disposable database yourself before running the drill. The helper does not drop, create, reset, migrate or truncate the target.
- Ensure Supabase-specific roles, extensions, schemas and required platform objects are provisioned in the isolated test environment. A plain PostgreSQL container may require a documented compatibility setup; do not treat role/extension errors as evidence that the dump is corrupt.
- The tool first re-verifies the GCM authentication tag, completion footer and SHA-256, then decrypts the dump directly into local `psql` stdin. It does not write the plaintext SQL to disk or print it to the terminal.
- The target URL must use a loopback hostname. For a local PostgreSQL instance without TLS, include `sslmode=disable` explicitly.

Set these environment variables in the secured operator shell (do not put the password or encryption key in command history or commit them):

```powershell
$env:SUPABASE_ENCRYPTED_BACKUP_PATH = "D:\recovery-backups\[timestamp]\backup_pre_agent.sql.enc"
$env:SUPABASE_RESTORE_DATABASE_URL = "postgresql://postgres:[local-password]@127.0.0.1:5432/foresight_restore?sslmode=disable"
$env:SUPABASE_RESTORE_TARGET_ACK = "LOCAL_DISPOSABLE_DATABASE_ONLY"
npm run supabase:restore-drill
```

The same separately stored `SUPABASE_BACKUP_ENCRYPTION_KEY` must be available to the process. The restore runner refuses to start unless the explicit local-target acknowledgment is present. It uses `psql -X -v ON_ERROR_STOP=1 --no-password` and streams plaintext only through the process pipe. A restore failure is investigated on the isolated target only; discard/recreate that disposable target before another attempt. Never replay the dump into Mainnet or a hosted Dev project.

After restore, compare at minimum:

- All expected schemas, tables, views, functions, triggers, extensions and indexes.
- Row counts for subscription payments, payment intents, entitlements, wallets, private financial transactions, journal entries, chain operations/transactions/ledgers, news, hazards, CISA KEV and agent catalogue.
- Uniqueness of payment IDs and transaction IDs.
- Every entitlement's last-payment reference and owner linkage.
- Payment-to-private-ledger links by payment ID and txid.
- Debit/credit equality per financial transaction.
- RLS enabled state, policies, grants and service-only access on private payment and entitlement tables.
- Expected cron definitions in source versus the deliberately isolated restore policy. Do not enable restored scheduled jobs in the test environment.

Never publish UIDs, wallet addresses, payment IDs, transaction IDs, credential values or full restore logs.

## 4. Evidence required to mark the backup verified

Record privately, then publish only a redacted summary:

- Project ref and backup timestamp.
- Encrypted dump byte size and ciphertext SHA-256.
- Decrypted plaintext byte count and plaintext SHA-256, computed through authenticated streaming verification without saving plaintext.
- Confirmation that the AES-256-GCM authentication tag and PostgreSQL completion footer passed.
- Confirmation that the copied encrypted file's SHA-256 still matches.
- Confirmation that the 32-byte encryption key is stored separately in an approved recovery vault.
- Restore target identifier (non-production only), server version and restore result.
- Aggregate table-count comparison and financial-integrity checks.
- Any omitted objects or provider-managed data (Storage objects and global configuration are outside this logical dump).

An encrypted file with a valid authentication tag/footer and matching checksums is a verified encrypted logical dump, not proof that restore works. The isolated restore drill is a separate required gate.

## 5. Only after backup and restore pass

Reconcile physical disk headroom and the database-size discrepancy with Supabase. Review the measured WAL source: the 48-hour `public.prune_operational_chain_window()` retention function was the dominant statement-level WAL producer in the 2026-12-28 measurement window.

Then decide, in a separate reviewed change, whether to apply the pending retention pause migration or redesign it with smaller batches/lower frequency. Pausing retention preserves older operational chain history but can increase database growth. Do not choose blindly.

Keep Mainnet checkout disabled until the exact payment/entitlement ledger flags, Pi Platform approve/complete/read-back flow, receipt idempotency, actual Pi Browser acceptance, and current subscription-maintenance behavior have been separately verified and explicitly authorized.

## Operational backup boundary — 2026-12-28 audit

This section records a read-only operational snapshot. Recheck it before using it as a current status.

### Backup status

- No Mainnet logical dump was produced during this audit. There is no verified dump SHA-256, second-copy verification, or isolated restore transcript.
- The Cloudflare Worker backup is runtime redundancy only. Both the Primary and Backup Worker currently use the same private Mainnet D1 database and the same public-cache D1 database. A second Worker pointing at the same D1 database is not an independent database backup.
- The private D1 database has financial-table schemas, but those tables were empty at audit time: zero rows in `pi_financial_transactions`, `pi_financial_entries`, `pi_payment_intents`, `pi_subscription_payments`, and `pi_subscription_entitlements`. It held 17 verified chain records and 17 chain-record verification rows. It therefore cannot restore the Supabase payment, entitlement, or financial-journal records.
- Cloudflare R2 was not enabled for this account. The account API returned error 10042 ("Please enable R2 through the Cloudflare Dashboard"). No R2 bucket or object archive was created.

### Database and WAL observations

Read-only Mainnet SQL at 2026-12-28 18:18 UTC confirmed PostgreSQL 17.12 was accepting reads and writes and was not in recovery. Logical database size was 98 MB at that instant. This value does not measure provider physical disk headroom.

The WAL statistics counter had been reset at 11:16:55 UTC. Since that reset, `pg_stat_statements` attributed approximately 337 MB of WAL to `public.prune_operational_chain_window()` across 67 calls, approximately 97 MB to inserts into `public.pi_chain_operations`, and approximately 58 MB to inserts into `public.pi_chain_transactions`. These counters are cumulative and do not identify the timestamp of each call. The chain-retention cron job is now absent, and the current retention function is the documented no-op recovery guard. Do not infer that the previous WAL volume is still being generated at the same rate.

The PostgreSQL log sample for the preceding 24 hours contained one temporary-file write failure (`pgsql_tmp`, "No space left on device") at 11:34:21 UTC on 2026-12-28. The same sample contained no `57P03`, `53100`, explicit "disk full", or out-of-memory messages. A read-only `pg_stat_statements` inspection attributed about 51 MB of temporary blocks to the draft-proposal generator across 26 calls since the statistics reset; this is a cumulative observation, not proof that this function caused the specific failed write.

### Required recovery gates remain unchanged

1. Obtain an approved secure PostgreSQL connection on the operator machine and run the repository's `--preflight` and `--backup` procedure.
2. Store the dump only on an encrypted, access-controlled destination; verify its SHA-256 after making the second copy.
3. Restore it to a separate disposable PostgreSQL 17 / Supabase-compatible environment.
4. Compare payment, intent, entitlement, private financial, and chain-record counts and relationships, then verify balanced journal entries and RLS/grants.
5. Only after the restore drill passes should a separate reviewed change consider retention redesign or any external archive activation.

Until these gates pass, keep Mainnet retention disabled, keep the chain indexer active, preserve verified Pi payments and financial records, and do not describe D1 or the Worker backup as a complete Supabase backup.

## Retention / historical-chain audit — 2026-12-28

A later read-only Supabase audit found that the 48-hour retention policy had been active earlier on 2026-12-28:

- Cron job ID 12 ran `select public.prune_operational_chain_window();` successfully 50 times from 2026-12-28 11:45:00 UTC through 15:55:00 UTC, approximately once every five minutes.
- The previously applied retention function deleted unreferenced `pi_chain_operations` and `pi_chain_transactions` older than 48 hours in batches of up to 20,000 per call. It also removed old ledger rows beyond the rolling 48-hour window except the latest five, and old cron-run history. It deliberately excluded operation/transaction hashes referenced by subscription payments or payment intents.
- Production migration `20261228155556_pause_mainnet_retention_until_backup` is present in the applied migration list. It replaced that deletion function with a no-op recovery guard and unscheduled the retention job. The last recorded scheduled run preceded the migration: 15:55:00 UTC; the migration version time is 15:55:56. The chain indexer remains active.
- Current row-age profile at approximately 18:31 UTC: operations 25,320 total (9 older than 48 hours); transactions 18,502 total (17 older than 48 hours); ledgers 2,020 total (none older than 48 hours). Every one of the 9 older operations and all 17 older transactions currently present was independently matched to a subscription payment or payment intent.
- This confirms that the current Supabase chain tables no longer contain older-than-48-hour non-payment-linked operation/transaction history. Do not infer that this historical data is backed up by D1: the private D1 financial/payment tables are empty and it has only 17 chain verification records. A historical Horizon backfill or a verified external archive would be required to reconstruct any missing non-payment-linked chain history.
- The retained Cron run records contain only the status and `1 row` wrapper result, not the JSON deletion counts returned by the function. The database stats-reset timestamp returned `NULL`; consequently, the high `n_tup_del` table counters cannot be attributed to this specific 50-run window or treated as exact deleted-row totals. Do not quote those counters as an exact deletion count.
- The independent `private.pi_user_analysis_history` table is only 32 KB and contained zero rows at the same audit. Its scheduled daily task deletes only rows whose `expires_at` has passed. No change to that TTL schedule is justified by current storage evidence.

**Recovery requirement:** keep retention disabled and keep the one-minute Mainnet chain indexer running. Do not run a new retention cleanup. Before attempting to reconstruct the older chain history, preserve the current cursor/state and the payment-linked chain evidence, then design and validate a bounded read-only Horizon backfill into a separate archive. Reconcile counts, ledger ranges and transaction hashes before merging any recovered history into the live read model.

## D1 subscription-ledger activation boundary

The private D1 database includes an application subscription-ledger schema and its append-only receipt/journal validation triggers, but this is not a synchronized Supabase backup. The Worker runtime selects D1 only when both `PI_D1_PAYMENT_LEDGER_ENABLED=true` and `PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED=true` are set. The second gate is deliberately separate: until a reviewed one-time import has reconciled all legacy active entitlements and their payment/financial evidence, the selector remains disabled and Supabase remains the subscription source of truth. Table presence, a healthy Worker, or the 17 chain verification records do not satisfy this gate.

Do not enable either gate as part of backup preparation. First perform the independent database dump and restore drill above; only then plan a separate reviewed import with record-level read-back, payment/intent/entitlement reconciliation, balanced-journal checks and a controlled rollback path.

## Exact root cause of the temporary-file failure — 2026-12-28

PostgreSQL log correlation by backend process ID identified the statement responsible for the only observed `pgsql_tmp` "No space left on device" error at 2026-12-28 11:34:21.745 UTC:

- It occurred inside `public.prune_operational_chain_window()`, at the transaction cleanup statement.
- The failed CTE selected `ctid` values from `public.pi_chain_transactions`, filtered rows older than the 48-hour cutoff, excluded hashes referenced by subscription payments and payment intents, sorted candidates by `created_at`, then used `LIMIT 50000 FOR UPDATE SKIP LOCKED` before deleting those rows.
- The process logged PostgreSQL command tag `SELECT`, with the cleanup statement shown in the PL/pgSQL context. The temporary-file error was therefore produced by the old transaction-retention batch, not by the optional draft-proposal generator. The latter has separate cumulative temporary-block statistics and was not the source of this specific log event.

### Why the low-temp hardening did not protect production at the time

The repository contains `supabase/migrations/20261219172000_mainnet_retention_low_temp_batches.sql`. It replaces the sort-heavy candidate selection with a precomputed set of payment/intent-protected hashes, removes the large `ORDER BY` sort, and bounds the operation/transaction batches at 20,000 rows (with a smaller ledger batch).

However, the live Supabase `list_migrations` result at the audit did **not** include version `20261219172000`. It contained the earlier `mainnet_chain_retention_48h` migration (version `20261219165252`) followed by the 2026-12-28 pause migration. Thus the 20,000-row low-temp migration existed in the repository but had not been applied to Mainnet when the 50,000-row query failed.

The current production function has since been replaced by the no-op recovery guard and the chain-retention cron job is unscheduled. Keep it that way until the logical backup and independent restore drill pass. If a later reviewed decision ever resumes retention, it must not restore the old sort-heavy 50,000-row implementation; review and validate the low-temp design (or a new retention design) separately after the backup gate.

