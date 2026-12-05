# Cloudflare Workers backup deployment (Mainnet)

This is an optional secondary runtime for the Mainnet Next.js application. It does not replace Vercel or alter the Pi Developer Portal production domain.

## Architecture and safety

- Uses the Cloudflare-supported OpenNext adapter to preserve Next.js server rendering and Route Handlers; this is not a static export.
- GitHub Actions attempts the isolated backup after the exact Mainnet CI workflow succeeds, or after an owner manually dispatches the backup workflow.
- The deploy job validates Cloudflare, Vercel, and runtime secrets before any Cloudflare API write. Missing or invalid credentials fail closed; Vercel remains the production host.
- Wrangler deploys with `--keep-vars` so dashboard-managed non-secret runtime variables are not overwritten by the deployment; encrypted Worker secrets are retained by normal Wrangler deployments. Vercel environment variables are not automatically copied to Cloudflare.
- Vercel remains the primary production host. Do not point the registered Pi app domain at this backup until Pi Browser identity and every critical API route have been tested end-to-end on the backup origin.
- Cloudflare free Workers limits, adapter compatibility, app bundle size, and external API behavior must be validated before treating this as a production failover. A successful build/deploy is not by itself proof of feature parity.

## One-time account setup

1. Sign in to the Cloudflare account that will host the isolated backup Worker.
2. Create an API token scoped to the target account with Workers Scripts: Edit and only the minimum permissions required for deployment. Do not use the Global API Key.
3. In GitHub repository **Settings → Secrets and variables → Actions**, ensure these infrastructure credentials exist:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN` — account-scoped deployment token
   - `VERCEL_TOKEN` — token scoped to the Mainnet Vercel team/project
4. Keep application runtime secrets in the Vercel Mainnet project's **Production** environment. The workflow runs the secret-packaging script through `vercel env run --environment=production`, so Vercel passes the values directly to the protected runner process instead of exporting them in `.vercel/.env.production.local`. The helper masks values in GitHub logs and packages only the runtime keys Wrangler needs into a temporary file that is removed during cleanup.
5. GitHub Actions secrets named `PI_APP_SESSION_SECRET`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, and optional `PINETWORK_API_KEY` are supported only as fallbacks. They are not required when Vercel Production environment injection supplies those values. Configure only a missing fallback if the workflow explicitly reports one; never paste a value into chat or commit it.
6. After the infrastructure credentials and Vercel Production variables are available, the workflow attempts the backup automatically after successful Mainnet CI. A manual dispatch remains available for retries. Wrangler uploads encrypted secrets with the Worker deployment; a manual pre-entry in the Cloudflare dashboard is not required.

## Runtime configuration to migrate securely

Required/expected names from the Mainnet app include:

- `PI_NETWORK`
- `PI_MAINNET_APP_ENABLED`
- `PI_SANDBOX_MODE` = `false`
- `NEXT_PUBLIC_PI_SANDBOX_MODE` = `false`
- `PI_APP_SESSION_SECRET` (Vercel Production Secret; minimum 32 characters; GitHub Actions fallback supported)
- `PI_APP_VALIDATION_KEY` (Vercel Production Secret; single line; GitHub Actions fallback supported)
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
