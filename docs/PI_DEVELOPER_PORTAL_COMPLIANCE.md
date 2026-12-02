# Pi Developer Portal Compliance — Mainnet identity release

Audit date: 2026-12-01 (UTC)  
Repository: `Ze0ro99/Foresight-Paths-M`  
Scope: Mainnet app isolation, Pi SDK identity, validation endpoint, financial fail-closed behavior.

This is an engineering-to-documentation comparison. It is not Pi Core Team approval, a Mainnet listing approval, a security certification, or proof of live Pi Browser behavior.

## Mainnet implementation matrix

| Requirement | Code location | Assessment |
|---|---|---|
| Separate Mainnet app and repository | `Ze0ro99/Foresight-Paths-M` | Dedicated Mainnet codebase; exact Pi Portal domain still requires owner confirmation |
| Pi SDK v2 with Sandbox disabled | `lib/pi-sdk-client.ts`, `app/layout.tsx` | Configured with `sandbox: false` |
| Request minimum sign-in scope | `components/PiAppStudioSignIn.tsx` | Username-only sign-in |
| Verify user access token server-side | `lib/pi-appstudio-auth.mjs`, `app/api/pi/auth/route.ts` | Uses official Pi Platform API `GET /v2/me`; browser UID/username are ignored |
| Encrypt and protect app session | `lib/pi-appstudio-session.mjs`, `app/api/pi/auth/route.ts` | Server-side encryption and Secure, HttpOnly cookie |
| Serve app validation key | `app/validation-key.txt/route.ts` | Dynamic plain-text endpoint; requires `PI_APP_VALIDATION_KEY` |
| Isolate Mainnet Supabase | Vercel environment and Supabase project | Separate `foresight-paths-mainnet` project; eight migrations applied |
| Protect public database access | Supabase RLS policies | All public tables have RLS; no public write policies observed |
| Keep financial actions disabled | `app/api/pi/verify/route.ts`, `app/api/x402/mcp/route.ts`, Vercel flags | Identity-only; paid execution and settlement disabled |

## Current verified state

- The independent Supabase Mainnet project is active.
- Eight Mainnet migrations are applied.
- The `agent-workbench` and `news-refresh` Edge Functions are active.
- Security and health advisors returned no findings at the last check. Performance advisor findings are informational unused-index notices on newly created tables; do not drop the indexes before representative workload data exists.
- GitHub Actions passed lint, tests, TypeScript, Deno Edge Function checks, dependency audit, and production build on commit `cb20d6c53eb07f6b99122adb18eb66532cd226ac88485ab64ea1a9026e81e343`. Later documentation-only commits require their own exact-head run before being treated as verified.
- Vercel has no READY deployment for the current branch. Git-based deployments have failed during repository cloning; Vercel's free daily deployment API limit has also been reached. Do not use an older deployment as proof of current-head readiness.
- Pi Browser sign-in and validation-key delivery remain unverified until the Mainnet validation key and exact registered app domain are configured.

## Owner configuration still required

Set values directly in Vercel Project → Settings → Environment Variables; never paste them into chat or commit them:

1. `PI_APP_VALIDATION_KEY` — exact validation key from the separately registered Mainnet app.
2. `SUPABASE_SECRET_KEY` — elevated server-only key for private Vercel RPC/write paths, or the supported legacy service-role credential. Do not substitute the publishable key.
3. `GEMINI_API_KEY` — only if Gemini-backed analysis is to be enabled.
4. `PINETWORK_API_KEY` (also accepted as `PI_API_KEY`) — only for future server-side Pi Platform operations that require the app Server API Key; it is not required for user-token identity verification.
5. Optional OAuth client ID and redirect URI, copied only from the Mainnet app registration.

The `PI_APP_SESSION_SECRET` record is stored as a Vercel sensitive variable and is not readable through the environment listing API.

## Financial release boundary

Pi payments, A2U payouts, signing, transfers, subscription billing, paid entitlements, and x402 settlement are disabled. The Pi verification POST endpoint rejects financial operations. Do not enable any financial release flag without separate explicit owner approval, current official Pi documentation, server-verified payment state, idempotency/replay protection, reconciliation/refund handling, independent security review, and end-to-end Mainnet testing.

## Official references

- Pi Developer documentation: https://developers.minepi.com/docs/
- Pi Authentication: https://developers.minepi.com/docs/authenticate-user/Authentication
- Pi Platform API: https://developers.minepi.com/docs/api-reference/PlatformAPI
