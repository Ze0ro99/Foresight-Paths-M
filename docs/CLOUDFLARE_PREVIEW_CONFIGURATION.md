# Cloudflare Worker Preview configuration

The root `wrangler.jsonc` is the deployment configuration for the existing
`foresight-paths-mainnet-backup` Worker. Keep that name unchanged: the
Mainnet backup workflow and its self-service binding target that Worker.

Worker Previews do not inherit production variables or secrets. The
`previews.vars` block therefore points public Supabase configuration at the
separate `foresight-paths-dev` project, sets Pi SDK sandbox mode consistently,
and keeps Mainnet payments, payment-intent ledger readiness, entitlement
ledger writes, and Mainnet approval disabled.

`NEXT_PUBLIC_SITE_URL=https://preview.invalid` is a reserved, non-routable
metadata base for preview builds. The application currently uses this value
only for Next.js metadata URL construction; it must not be treated as an
application hostname or OAuth callback.

Runtime secrets are not stored in this file. Cloudflare's **Previews Base**
configuration must receive separate non-production values where those
features are required: `PI_APP_SESSION_SECRET`,
`PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, and `GEMINI_API_KEY`.
Never copy the Production values into Preview Base. The development
Supabase project is `foresight-paths-dev`; use its own server-only secret key.
