# Cloudflare D1 migration — staged Mainnet foundation

## Scope and safety

This change introduces a normalized Cloudflare D1 schema and a validated adapter. It does not move production traffic, import private records, enable Pi payments, or activate AI execution. The D1 binding is staged in both Wrangler configurations; the application remains fail-closed until each data domain has a verified importer and route-level authorization review.

The existing Pi U2A journal is double-entry receipt accounting. It is not a spendable wallet, token balance, Pi transfer authorization, or signing service. D1 must preserve that distinction. The schema deliberately has no spendable `available_stroops` or `locked_stroops` balances.

## Database

- Name: `foresight-paths-mainnet-d1`
- Jurisdiction: `eu`
- Database ID: `a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900`
- Schema migration: `d1/migrations/0001_verified_only_mainnet_core.sql`
- Preview database: `foresight-paths-d1-preview` (`893fbc23-93d0-4342-838b-b9c7480fe8cc`), also isolated in the EU jurisdiction.

Both Worker configurations bind `DB` to the Mainnet database and set Wrangler's `preview_database_id` to the isolated Preview database. The same migration is applied to both; Preview cannot write to the Mainnet database.

The migrations are data-free. The baseline creates normalized news, hazard, CISA KEV, chain-verification, Pi payment-intent, verified subscription receipt, double-entry accounting, user-agent receipt, and Obsidian note/FTS5 tables. The second migration adds immutable, independently referenced evidence for hazards and Mainnet chain records, plus verified-only read views. Unique keys and CHECK constraints reject malformed and duplicate identifiers. User data remains empty until authenticated import and row-level ownership rules are implemented.

## D1 free-tier constraints

Cloudflare currently documents 5 GB total account storage, with a 500 MB per-database ceiling on Workers Free, 5 million rows read per day, and 100,000 rows written per day. Exceeding daily limits blocks queries until the UTC reset. These are hard quotas, not a production availability guarantee. Monitor row metrics, database size, and error rates before any wider rollout.

## Verified-only ingestion

Use `lib/db/d1-client.mjs` only in server-side code. Source URLs must be HTTPS and match the configured source allowlist. News and hazards are deduplicated by database uniqueness constraints; CISA KEV items are normalized by CVE ID. Hazard and Pi chain writes fail closed unless the server injects a trusted verifier. A verified event/transaction and its independent evidence hash/reference are written in the same atomic D1 batch; read paths join against the evidence table. Pi chain evidence must match Mainnet Horizon txid, ledger sequence, successful status, and network. No client-supplied `verified=true` field or JSON envelope is sufficient on its own.

The adapter writes through D1 `batch()` in bounded groups. It stores selected normalized fields, not redundant upstream raw JSON payloads. The FTS5 table indexes note titles and content; searches must always be scoped to the authenticated Pi UID.

## Migration sequence

1. Apply and verify the schema in D1.
2. Bind D1 to both Workers in the staged Wrangler configuration.
3. Add/verify server-side D1 reads for public datasets, with an empty-cache fail-closed response.
4. Port one public ingestion source at a time; validate source provenance, dedupe, and freshness.
5. Import private identities, vaults, receipts, and entitlements only from a recovered authoritative source with row counts and reconciliation evidence.
6. Reimplement authentication and ownership checks before serving user-specific D1 records.
7. Keep Pi payments, settlement, subscription enforcement, and cloud-agent execution disabled until independently verified end-to-end tests prove correct receipt validation, atomic accounting, idempotency, and recovery.
8. Observe production quota metrics before gradually routing traffic.

## Explicitly out of scope

- Recreating Supabase Auth/JWT issuance/RLS by merely attaching D1.
- Moving Supabase secrets, payment intents, or user vaults through a public export.
- Converting receipt journals into spendable balances.
- Automatically granting outage compensation before the active entitlement source is imported and reconciled.
- Activating Pi payments, AI providers, or agent execution in this foundation PR.
