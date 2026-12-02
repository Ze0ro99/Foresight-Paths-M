# Vercel Deployment Audit — Foresight Paths Mainnet

Audit date: 2026-12-01 (UTC)  
Repository: `https://github.com/Ze0ro99/Foresight-Paths-M`  
Vercel project: `foresight-paths-mainnet`  
Project ID: `prj_xgur8P6JD4PXgIpUO7BN8wlC5fd3`

## Project configuration

| Check | Observed state |
|---|---|
| Framework | Next.js |
| Node.js runtime | 24.x |
| Mainnet Supabase URL | Configured to the independent `foresight-paths-mainnet` project |
| Pi network | `PI_NETWORK=Pi Network` |
| Pi SDK Sandbox | Server and browser flags are both `false` |
| Payment release flags | Payments, payment ledger, entitlements, and Mainnet payment approval are all `false` |
| Preview protection | Vercel SSO protection remains enabled; do not disable it to make a test pass |
| Custom production domain | Not yet confirmed/registered in the Pi Developer Portal |
| Production deployment | Not verified; project metadata reports no live production deployment |

## Deployment blocker

- GitHub Actions passed the complete validation pipeline on the exact commit `cb20d6c53eb07f6b99122adb18eb66532cd226ac88485ab64ea1a9026e81e343` (lint, unit tests, TypeScript, Deno Edge Function checks, production dependency audit, and Next.js build).
- Git-based Vercel deployments for the Mainnet branch failed during repository cloning (`git_clone_failed`) before the application build started.
- An inline-source Preview deployment was prepared, but Vercel rejected creation because the free-tier daily deployment API limit was reached (`api-deployments-free-per-day`, retry window 24 hours).
- No deployment created from an older commit is accepted as evidence for the current head. Do not promote or merge while the exact-head Preview is unavailable.
- Re-check Vercel after the rate-limit window resets. Do not upgrade the plan, bypass SSO, or create repeated deployments to work around the limit.

## Environment configuration

Configured values include the Mainnet network selector, Mainnet enabled flag, Sandbox disabled flags, isolated Supabase URL and publishable key, and the Gemini model name. `PI_APP_SESSION_SECRET` exists as a Vercel sensitive variable; its value is intentionally not readable from environment metadata.

The following server-only variables are now configured for Production: `PI_APP_VALIDATION_KEY`, `PINETWORK_API_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, and `PI_APP_SESSION_SECRET`. The Supabase project URL and publishable key are configured for Preview, Production, and Development. Values are intentionally not disclosed here.

`PINETWORK_API_KEY` is recognized by the Mainnet readiness helper as an alias for `PI_API_KEY`. The Pi API key is not required for user-token identity verification; it is reserved for future Platform API operations that require the app Server API Key.

Never place these values in source control, browser variables, or chat. Supabase Edge Functions use Supabase's server-injected secret material inside their runtime; do not copy that internal value to the browser.

## Required next verification

1. Wait for Vercel's daily deployment limit to reset.
2. Obtain a READY Preview for the exact current GitHub head SHA.
3. Check `/api/health`, `/api/pi/verify`, `/api/news`, and `/api/global-sense` without bypassing SSO or exposing private preview access.
4. Configure the Mainnet validation key and verify `/validation-key.txt` returns the exact expected plain-text value.
5. Test Pi Browser authentication against the exact Mainnet app and registered domain.
6. Confirm Supabase security/performance advisors and runtime logs.
7. Have the owner review the exact production deployment before any promotion.

## Financial safety

Payments, A2U payouts, wallet signing, transfers, subscriptions, paid entitlements, and x402 settlement remain disabled. Do not enable any financial release flag as part of deployment troubleshooting.


## Git object-format compatibility investigation

The connected GitHub repository uses the SHA-256 Git object format: its commit/tree object IDs are 64 hexadecimal characters, and the CI checkout explicitly initializes with `git init --object-format=sha256`. Vercel's Git integration repeatedly fails before the build at the repository-clone stage (`git_clone_failed`). Vercel Community has a report with the matching symptom in its title: “Support Git SHA-256 object format repositories in Git integrations (clone step fails)” (June 24, 2026). This is a strong compatibility lead, not an official confirmation that SHA-256 is the sole cause.

### Safe resolution

- Keep this SHA-256 repository as the source/archive and preserve its PR history.
- Create a separate GitHub deployment mirror using the default SHA-1 object format (40-character commit IDs).
- Rewrite/transfer the source tree into that new repository using a format-aware export/import process; do not attempt a direct cross-format fetch or push.
- Reconnect the Vercel project to the SHA-1 mirror and verify a Preview for the exact mirror commit.
- Keep the current Vercel SSO and all Mainnet financial flags disabled.

The Git object format is selected when a repository is created; do not assume the existing repository can be switched in place.
