# Cloudflare Workers backup deployment (Mainnet)

This is an optional secondary runtime for the Mainnet Next.js application. It does not replace Vercel or alter the Pi Developer Portal production domain.

## Architecture and safety

- Uses the Cloudflare-supported OpenNext adapter to preserve Next.js server rendering and Route Handlers; this is not a static export.
- GitHub Actions attempts the isolated backup after the exact Mainnet CI workflow succeeds, or after an owner manually dispatches the backup workflow.
- The deploy job validates Cloudflare and Vercel credentials before any Cloudflare API write. Runtime credentials are injected directly from Vercel Production where supported; missing values fail closed unless a configured GitHub Actions fallback exists.
- Wrangler uses the committed `wrangler.mainnet-backup.jsonc` as the source of truth for non-secret runtime variables (`keep_vars: false`). Dashboard-only plaintext variables are not carried forward on deployment. Sensitive runtime values are packaged separately as encrypted Worker secrets from Vercel Production or approved GitHub Actions fallbacks; their values are never written into the Wrangler `vars` block. Vercel environment variables are not automatically copied to Cloudflare.
- Vercel remains the primary production host. Do not point the registered Pi app domain at this backup until Pi Browser identity and every critical API route have been tested end-to-end on the backup origin.
- Cloudflare free Workers limits, adapter compatibility, app bundle size, and external API behavior must be validated before treating this as a production failover. A successful build/deploy is not by itself proof of feature parity.

## One-time account setup

1. Sign in to the Cloudflare account that will host the isolated backup Worker.
2. Create an API token scoped to the target account with Workers Scripts: Edit and only the minimum permissions required for deployment. Do not use the Global API Key.
3. In GitHub repository **Settings → Secrets and variables → Actions**, ensure these infrastructure credentials exist:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN` — account-scoped deployment token
   - `VERCEL_TOKEN` — token scoped to the Mainnet Vercel team/project
4. Keep application runtime credentials in the Vercel Mainnet project's **Production** environment. The workflow uses `vercel env run --environment=production` to pass supported values directly to a protected runner process without writing their plaintext values to `.vercel/.env.production.local`. The helper masks them in GitHub logs and packages only the runtime keys needed by Wrangler into a temporary file that is removed during cleanup.
5. The Cloudflare backup runs on a separate `workers.dev` hostname. Pi app and OAuth cookies are host-only (no `Domain` attribute), so browsers do not send Vercel cookies to the backup hostname. Before each update, the workflow uses `wrangler secret list` to inspect secret **names only**—it never reads encrypted values. If `PI_APP_SESSION_SECRET` is absent, it generates a separate cryptographically random Worker-only key. If the name already exists, the workflow omits it from the upload and Wrangler preserves the existing encrypted value. The Vercel browser-session key is never copied or rotated.
6. GitHub Actions secrets `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, and optional `PINETWORK_API_KEY` are fallbacks only when direct Vercel injection does not provide a value. `PI_APP_SESSION_SECRET` is not required as a GitHub fallback. Never paste secret values into chat or commit them.
7. After infrastructure credentials and required Vercel Production variables are available, the workflow attempts the backup after successful Mainnet CI. The first deployment bootstraps the Worker; later deployments upload a candidate, smoke-test it, promote that exact version, and smoke-test the stable hostname.

## Runtime configuration to migrate securely

Required/expected names from the Mainnet app include:

- `PI_NETWORK`
- `PI_MAINNET_APP_ENABLED`
- `PI_SANDBOX_MODE` = `false`
- `NEXT_PUBLIC_PI_SANDBOX_MODE` = `false`
- `PI_APP_SESSION_SECRET` (generated only when the Worker secret-name inventory shows it is missing; otherwise the existing Cloudflare secret is preserved)
- `PI_APP_VALIDATION_KEY` (injected from Vercel Production where available; GitHub Actions fallback supported; single line)
- `PINETWORK_API_KEY` (optional Vercel Production Secret, with GitHub Actions fallback)
- `SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (GitHub Actions secret; server only)
- `GEMINI_API_KEY` (GitHub Actions secret; server only)
- `GEMINI_MODEL`
- `NEXT_PUBLIC_SITE_URL` — use the Cloudflare backup hostname for backup-only checks, but do not change Pi Developer Portal production URLs as part of this setup.

Do not copy Testnet credentials or activate payments, wallet signing, subscriptions, entitlements, A2U transfers, or x402 settlement. Those features remain disabled.

## Validation before failover

Check the Cloudflare deployment URL without changing the canonical Vercel alias:

- Home page and all six portal routes.
- `/api/health`
- `/api/news`
- `/api/global-sense`
- `/api/intelligence/overview`
- `/api/pi/verify` (identity-only; perform a real Pi Browser sign-in test only after the Mainnet app owner has confirmed the backup origin is permitted).
- `/validation-key.txt` — must match the exact owner-provided Mainnet validation key.

Check Cloudflare Worker bundle size and runtime errors against free-plan limits. If any API or auth route fails, leave Vercel as the only production host and use Cloudflare as an unapproved test/backup deployment until fixed.

## Important: Worker redundancy is not a database backup

The Primary and Backup Workers currently share the same private Mainnet D1 database binding and the same public-content cache binding. This provides shared runtime state between two Worker deployments, not an independent replica or a point-in-time recovery copy.

At the 2026-12-28 read-only audit, the private D1 schema included payment and financial-journal tables, but those tables contained no records. Only 17 verified chain records and 17 corresponding verification-evidence rows were present. The authoritative Supabase Mainnet database still held the verified subscription payment, payment-intent, entitlement, and private financial-journal rows.

Cloudflare R2 was not enabled in the account at that audit; the Cloudflare API returned error 10042 asking for R2 to be enabled through the Dashboard. No R2 archive was created. Do not mark database backup or recovery as complete based on a successful Worker deployment, a shared D1 binding, or the presence of D1 table definitions.

The required Supabase logical dump and isolated restore drill are documented in [SUPABASE_MAINNET_BACKUP_RESTORE_DRILL.md](./SUPABASE_MAINNET_BACKUP_RESTORE_DRILL.md). Keep the Mainnet chain indexer active and Mainnet retention disabled until those checks pass.


## Independent private D1 snapshot — read-only verification 2026-12-29

A read-only Cloudflare D1 audit confirmed that an independent private database already exists for the backup Worker:

- Primary private D1: `foresight-paths-mainnet-d1` (`a39c54b0-10a4-4d04-aa8f-ef4e1c8d4900`).
- Backup private D1 snapshot: `foresight-paths-mainnet-d1-independent-backup-20261226` (`21f95b0e-4895-482f-9977-1fb51e20ace5`).
- The backup candidate configuration now points to the independent private D1; the public-cache D1 remains shared intentionally.
- At audit time, the two private databases had matching table sets and migration ledgers. All 17 verified chain records and 17 evidence rows matched exactly. The private financial transactions, journal entries, payment intents, subscription payments and entitlements tables were empty in both databases.
- The primary indexer state was healthy at ledger 30,339,806 (last successful 2026-12-28 23:30:07 UTC). The backup database's indexer state was intentionally idle with cursor 0 and last updated 2026-12-26 01:31:43 UTC.

**Important:** this is an independent, bounded read-only snapshot, not continuous replication and not a full financial or Supabase backup. The backup indexer remains disabled to avoid duplicate ingestion. The backup snapshot may be stale compared with the current primary ledger and its coverage must be communicated as such. Supabase remains the authoritative payment/entitlement/financial system of record.

The repository binding change does not itself alter the deployed Backup Worker. The current Production Backup Worker keeps its existing binding until a separately reviewed manual `workflow_dispatch` completes the candidate smoke tests and promotes the exact Worker version. No production D1 migration, row copy, deletion, Cron or payment setting is changed by the configuration PR.

