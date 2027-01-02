# Pi Mainnet chain archive approval and prune runbook

**Status:** procedure only. This change has not run a backup, created an approval row, archived rows, staged identities, or deleted data.
**Scope:** `pi_chain_operations` and `pi_chain_transactions` only.
**Cost:** existing Supabase Mainnet project and local encrypted storage; no paid resource is introduced.

## Safety boundary

Do not run deletion until every gate below is complete.

- The #420 procedure in `docs/SUPABASE_MAINNET_BACKUP_RESTORE_DRILL.md` creates an AES-256-GCM encrypted **full PostgreSQL logical backup** and separately verifies restore to a disposable local PostgreSQL-compatible target. It does not encrypt this per-table JSONL archive.
- The per-table JSONL archive is stored on an encrypted, access-controlled volume (for Windows, a fixed drive whose BitLocker protection and NTFS ACLs have been confirmed by the operator). The CLI hashes that protected copy; it does not claim to encrypt the file itself.
- The approval and staging tables are private. `service_role` has no table privileges and cannot create or read approval rows. The database owner must insert an approval row manually only after checking evidence.
- The new RPC fingerprints the complete live identity set and stages eligible identities from one materialized SQL statement snapshot. A backfill committed after that snapshot cannot be staged, even if it uses an old `created_at`. Later backfilled rows are not selected by later batches.
- Payment-referenced hashes are excluded when staging and checked again at deletion time.
- The old 3-argument prune RPC is removed by the hardening migration; old CLI callers fail closed.

Never run this procedure as a substitute for the full #420 backup/restore drill. Do not include payment, subscription, entitlement, wallet, user, financial-journal or other application tables.

## 1. Preconditions — all mandatory

1. Confirm a fresh #420 Mainnet backup for project `zbnhrfndkonltgvwsiev` completed. Confirm AES-256-GCM authentication, PostgreSQL completion footer, plaintext/ciphertext hashes and a second protected copy.
2. Complete the separate #420 restore drill against a local/disposable PostgreSQL 17-compatible target. The drill must finish and the table-count, receipt, entitlement, journal and RLS checks in that runbook must pass. A valid GCM tag alone is not a restore proof.
3. Backfill `pi_chain_daily_totals` and `pi_chain_daily_operations` for the exact proposed archive range. Compare daily transaction/operation counts and native-payment stroop totals against raw rows; record the verification reference. A successful refresh RPC alone is not proof.
4. Confirm current provider disk headroom with Supabase. Staging identities temporarily consumes additional space; do not proceed if physical headroom is unknown or insufficient.
5. Keep the Mainnet indexer and cron jobs running while building and verifying the archive. Do not apply the pause migration automatically as part of this runbook.
6. The database owner reviews the manifest and verification evidence. No approval row may be created by the application/service role.

If any item is missing, stop. A CLI confirmation token cannot bypass the database approval.

## 2. Create the per-table JSONL archive

From an approved checkout on the secured operator machine, set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the local process environment. Do not paste these values in chat, commit them or print them. The script never prints the key.

Choose an output folder on the encrypted volume, for example D:\\ForesightArchive\\2027-01-02. Run one table at a time:

```powershell
node scripts/pi-chain-archive-prune.mjs archive --table=pi_chain_operations --retention-days=30 --out-dir="D:\\ForesightArchive\\2027-01-02"
node scripts/pi-chain-archive-prune.mjs archive --table=pi_chain_transactions --retention-days=30 --out-dir="D:\\ForesightArchive\\2027-01-02"
```

The command writes the JSONL and manifest only. It performs no writes to Supabase. Preserve both files on the encrypted volume, restrict NTFS ACLs and do not upload or commit them.

## 3. Hash the protected archive copy

Keep the JSONL file and its manifest on the encrypted volume (or copy them to a second encrypted volume). Verify the copy and hash the protected file and manifest:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath "D:\\ForesightArchive\\2027-01-02\\pi_chain_operations-before-[date].jsonl"
Get-FileHash -Algorithm SHA256 -LiteralPath "D:\\ForesightArchive\\2027-01-02\\pi_chain_operations-manifest.json"
```

Use the exact cutoff, row count, archiveSha256 and identityAggregateSha256 from the manifest. The manifest SHA-256 is the hash of the exact manifest file bytes. The protected_copy_sha256 is the hash of the copy stored on the encrypted volume and **must equal archiveSha256 exactly**, because the protected copy must be byte-identical to the archived JSONL. The CLI and SQL both reject a mismatch.

Do not reformat or change the manifest after hashing it. If the archive or manifest changes, create a new copy and repeat the evidence/approval process.

## 4. Database-owner approval — manual, per table, short-lived

Only after steps 1–3 pass, the project database owner uses Supabase SQL Editor on the Mainnet project to insert a row into public.pi_chain_archive_approvals. Use the exact verified values:

```sql
insert into public.pi_chain_archive_approvals (
  table_name, cutoff, manifest_sha256, archive_sha256,
  protected_copy_sha256, archive_row_count, identity_aggregate_sha256,
  backup_restore_verified_at, aggregates_verified_at,
  backup_restore_reference, aggregates_verification_reference,
  approved_by, expires_at
)
values (
  'pi_chain_operations',
  '<exact manifest cutoff with timezone>',
  '<64-char SHA-256 of exact manifest file>',
  '<archiveSha256 from manifest>',
  '<same 64-char SHA-256 as archiveSha256; protected JSONL copy is byte-identical>',
  <manifest rowCount>,
  '<identityAggregateSha256 from manifest>',
  '<UTC timestamp of successful #420 isolated restore proof>',
  '<UTC timestamp of daily aggregate reconciliation>',
  '<private evidence reference for #420 restore/integrity checks>',
  '<private evidence reference for daily raw-vs-aggregate comparison>',
  '<database owner/operator identity>',
  now() + interval '24 hours'
)
returning approval_id;
```

The returned UUID is the --approval-id. Keep it with private operator evidence. The approval expires after 24 hours. The table grants no access to anon, authenticated or service_role; do not add such grants or expose the table through an API.

The manual insert is the owner action. A service-role request, CLI boolean flag, GitHub CI result or approval for another table does not create an approval.

## 5. Delete only after the hardening migration is separately reviewed and applied

Merging code does not activate deletion. The owner must separately review and apply 20270102120300_pi_chain_archive_approval_gated_prune.sql only after confirming the #420 and aggregate gates. This change does not apply it.

Then run the delete command for one approved table only:

```powershell
node scripts/pi-chain-archive-prune.mjs delete --table=pi_chain_operations --retention-days=30 --manifest="D:\\ForesightArchive\\2027-01-02\\pi_chain_operations-manifest.json" --protected-copy="D:\\ForesightArchive\\2027-01-02\\pi_chain_operations-before-[date].jsonl" --approval-id="<UUID returned by SQL Editor>" --backup-420-verified --aggregates-verified --confirm=DELETE_ARCHIVED_PI_CHAIN_ROWS
```

Repeat for pi_chain_transactions only after creating a separate owner approval for that table.

The CLI verifies the manifest and local archive, hashes the protected copy using streaming I/O, then calls the new RPC. The database checks the exact approval fields, recomputes the live identity count/fingerprint, stages only the approved archive's unreferenced identities and processes bounded batches. If the live identity set differs, approval is missing/expired, a batch makes no progress or a response is unexpected, the script stops.

The result reports deleted, skipped_or_missing, remaining and completed. Payment-linked rows are never deleted. No row outside the staged archive identity list can be selected by later batches.

## 6. After a completed run

- Preserve the full #420 encrypted backup, restore evidence, manifest, JSONL archive and protected copy in their encrypted locations.
- Verify raw row counts, daily aggregate continuity, and the RPC's deleted/skipped/remaining totals.
- Confirm pi_chain_archive_approval_items is empty for the completed approval and completed_at is populated.
- Do not run VACUUM automatically. Reassess disk headroom and schedule any maintenance-window action separately.
- Do not prune ledger, payment, subscription, entitlement, wallet, financial or user tables under this procedure.

## Current production status at authoring

The #593 code is merged, but its three migrations were not present in the live migration history at the last audit. The deployed indexer was still v13 and both chain cron jobs were active. No archive, staging, prune or delete operation was run. This document is a future operator procedure, not evidence of an executed backup or cleanup.