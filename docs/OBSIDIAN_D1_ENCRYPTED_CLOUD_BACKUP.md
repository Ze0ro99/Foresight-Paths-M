# Encrypted PioneerVault cloud copy on private Mainnet D1

## Purpose

This is an optional, manual, no-subscription cloud copy for PioneerVault while Supabase PostgreSQL is unavailable. It does not replace the browser-local vault or the local encrypted export.

## Security boundary

- The browser creates an AES-256-GCM envelope using PBKDF2-SHA256 with 600,000 iterations.
- The passphrase and decrypted Markdown never leave the browser.
- The server receives only the validated encrypted envelope.
- The Vercel API route accepts same-origin requests, validates the HttpOnly Pi session, and forwards the Pi access token server-to-server.
- The Cloudflare Worker verifies that token again against the official Pi Platform API and derives the owner from the returned `uid`. Client-supplied `pi_uid` is not accepted.
- Only one encrypted row is stored per verified Pi UID. A revision compare-and-swap prevents a stale device from silently overwriting a newer copy.
- The encrypted payload is kept in a dedicated D1 table, separate from `user_obsidian_notes` and its full-text search triggers. No plaintext note or wallet address is stored in this table.
- No automatic or scheduled sync runs. The user must manually upload or download the encrypted copy.
- No Supabase, service-role key, payment, entitlement, signing, transfer, or settlement path is used.

## Free-tier safeguards

- Maximum stored envelope: 1,500,000 bytes per Pi UID.
- Encrypted vault backups are allocated at most 100 MiB total in the private D1 database, leaving at least 400 MiB below the 500 MiB Free per-database limit for the rest of the application.
- The route sums only the dedicated encrypted-backup table and refuses writes that exceed that allocation. If that usage cannot be measured, it fails closed.
- The existing local encrypted export/import remains available for larger vaults and does not depend on cloud backup availability.

## Mainnet rollout state

The additive migration `0007_pioneer_vault_encrypted_d1_sync.sql` has been applied by itself to the private Mainnet D1 database and recorded in `d1_migrations` as entry 5. The table schema was read back and verified; it started with 0 rows and 0 encrypted bytes. No older pending migration was run.

The deployment change enables `PI_OBSIDIAN_D1_SYNC_ENABLED=true` for the Primary and Backup Mainnet Workers only. The primary Testnet environment remains `false`. All Pi payment, subscription, entitlement, signing, A2U, transfer and settlement flags remain disabled. Cloud backup is free and requires Pi sign-in, explicit user-triggered upload/download, and the passphrase held by the user in the browser.

The production D1 export archive and an earlier cold snapshot exist, but a restore/integrity test has not been completed and there is no offsite D1 replica. The new table is additive and empty at rollout; it does not alter or delete existing application, wallet, payment, or transaction rows.

Do not run the generic pending-migrations workflow while migrations `0004` and `0005` remain unrecorded; those migrations affect the payment ledger and require a separate schema/history reconciliation. Automatic Production D1 migrations remain disabled.
