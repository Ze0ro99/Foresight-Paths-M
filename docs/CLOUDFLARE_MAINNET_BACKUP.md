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

1. Create/sign into a Cloudflare account and open Workers & Pages.
2. Create an API token scoped to the target account with Workers Scripts: Edit and the minimum required permissions for deployment. Do not use the Global API Key.
3. In GitHub repository Settings → Secrets and variables → Actions, add these repository secrets:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN` — scoped deployment token.
   - `VERCEL_TOKEN` — token scoped to the Mainnet Vercel project/team.
   - `PI_APP_SESSION_SECRET`
   - `PI_APP_VALIDATION_KEY`
   - `SUPABASE_SECRET_KEY`
   - `GEMINI_API_KEY`
   - `PINETWORK_API_KEY` — optional, only when the app uses it.
4. Copy the sensitive values from the original secure source available to the owner directly into GitHub Actions secrets. Vercel variables created with the `sensitive` type are write-only and cannot be exported back into another provider by this workflow. Never paste secret values into chat, commit them, or place them in `NEXT_PUBLIC_*` variables.
5. After these secrets are configured, the GitHub Actions workflow **Cloudflare Workers Mainnet Backup Deploy** attempts the backup automatically after successful Mainnet CI. It validates secret names and formats, builds the OpenNext runtime, and only then creates or updates the separate backup Worker. A manual dispatch remains available for retries. Wrangler uploads the encrypted secrets with the Worker deployment; a manual pre-entry in the Cloudflare dashboard is not required.

## Runtime configuration to migrate securely

Required/expected names from the Mainnet app include:

- `PI_NETWORK`
- `PI_MAINNET_APP_ENABLED`
- `PI_SANDBOX_MODE` = `false`
- `NEXT_PUBLIC_PI_SANDBOX_MODE` = `false`
- `PI_APP_SESSION_SECRET` (GitHub Actions secret; minimum 32 characters)
- `PI_APP_VALIDATION_KEY` (GitHub Actions secret; single line)
- `PINETWORK_API_KEY` (optional GitHub Actions secret, if configured)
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
