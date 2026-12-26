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

## Rollout gate

The new table is additive and uses migration `0007_pioneer_vault_encrypted_d1_sync.sql`. Production migrations are manual-only through the reviewed Mainnet D1 migration workflow (`workflow_dispatch` with `apply_d1_migrations=true`). The Worker flag `PI_OBSIDIAN_D1_SYNC_ENABLED` is explicitly `false` in Primary and Backup config until the Preview migration, tests, independent backup check and one-time Production migration are approved.

Do not enable the flag if the migration has not been applied. Automatic Production D1 migrations remain disabled.
