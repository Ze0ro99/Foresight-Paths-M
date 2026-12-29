# Supabase source refresh scheduler authorization

## Scope

The Mainnet Edge Functions `news-refresh`, `hazard-refresh`, and `cisa-kev-refresh` perform bounded fetches from fixed public upstreams and then write to Supabase Mainnet public-source tables using a server-only credential. A project publishable/anon key is public by design and is not caller authorization.

PR #491 changes these handlers to require both:
1. The existing project publishable key in the `apikey` header; and
2. A valid HMAC-SHA-256 scheduler signature over the exact request method, path, timestamp, nonce, and body.

If `FORESIGHT_SCHEDULER_HMAC_SECRET` is missing or invalid, the new handlers fail closed before loading the server-side persistence credential or making any upstream request.

## Current live Mainnet scheduler state — read-only verification, 29 December 2026

Supabase Mainnet PostgreSQL 17.12 is accepting SQL connections and is not in recovery. The live `cron.job` read shows seven active jobs. Three source-refresh jobs are currently active and **do not** send any HMAC headers:

| Job | Schedule (UTC) | Last observed run | Caller |
|---|---|---|---|
| `foresight-mainnet-news-refresh` | `1-56/5 * * * *` | succeeded, 13:26 UTC | publishable API key only |
| `foresight-mainnet-hazard-refresh` | `13,28,43,58 * * * *` | succeeded, 13:13 UTC | publishable API key only |
| `foresight-mainnet-cisa-kev-refresh` | `8,23,38,53 * * * *` | succeeded, 13:23 UTC | publishable API key only |

The three jobs had no scheduler-signature or timestamp headers in their live command definitions. A fourth live job invokes the Pi Mainnet chain indexer; it is outside this change. The other three jobs cover public overview aggregation and bounded history pruning. At the inspection time, the seven jobs had 2,240 successful and zero non-successful executions over the prior 24 hours.

**Do not deploy the new Edge Function code while the three old source-refresh jobs are still the only callers.** After deployment, those old jobs will receive HTTP 401 because they send no HMAC signature. Do not assume their current successful run history proves they are ready for the new contract.

## Required secrets and repository configuration

Generate at least 32 random bytes (for example, `openssl rand -hex 32`). Keep the value private and set the exact same value in both locations:

- Supabase Edge Function secret: `FORESIGHT_SCHEDULER_HMAC_SECRET`
- GitHub Actions repository secret: `FORESIGHT_SCHEDULER_HMAC_SECRET`

Also configure the public project key as a GitHub Actions repository variable (not a secret):

- `SUPABASE_MAINNET_PUBLISHABLE_KEY`

The value is a publishable key, not a service-role credential. Never commit the HMAC value, place it in a browser bundle, expose it in logs, or paste it into issues or chat. Do not reuse a Pi, Supabase admin, Cloudflare, or GitHub credential as this HMAC secret.

## Signature format

The scheduler sends these headers:

- `x-foresight-scheduler-timestamp`: Unix timestamp in seconds (10 digits).
- `x-foresight-scheduler-nonce`: UUID v4 generated uniquely for each request.
- `x-foresight-scheduler-signature`: 64-character hex HMAC-SHA-256.

The UTF-8 message authenticated by HMAC is exactly:

```text
{timestamp}
{nonce}
{uppercase HTTP method}
{URL pathname}
{raw request body}
```

Each line is separated by a single LF character. The timestamp must be within 60 seconds of the Edge Function clock. The request body must be empty or `{}`; oversized or override-bearing bodies are rejected. The existing `claim_source_refresh` RPC enforces source cadence and duplicate-work protection. Hazard refreshes claim their cadence before any upstream feed fetch.

The repository helper `supabase/functions/_shared/scheduler-auth.mjs` exports `signSchedulerRequest()` for a trusted server-side caller and `authorizeScheduledRequest()` for Edge Functions. The Node runner `scripts/run-supabase-source-refresh.mjs` calls only the three fixed Mainnet source paths, uses a fresh timestamp and UUID nonce per request, and prints only sanitized status summaries.

## Controlled cutover plan

1. **Preserve current service while preparing.** The existing three cron jobs remain active while the currently deployed Edge Functions still accept their old publishable-key caller. Do not deploy PR #491's Edge Function changes yet.
2. **Prepare a verified backup.** Run the repository's Supabase recovery preflight and produce an encrypted backup plus SHA-256 manifest; verify the backup artifact and integrity before any cron or schema mutation.
3. **Configure the two HMAC secrets and the publishable-key repository variable.** Do not put their values in GitHub issues, commits, or chat.
4. **Prepare and review the caller transition.** The new GitHub workflow `.github/workflows/supabase-source-refresh-manual.yml` is intentionally `workflow_dispatch` only. It has no scheduled trigger, and it requires an explicit confirmation input. It is not a replacement recurring schedule yet.
5. **Coordinate the three source jobs.** After the backup and caller are ready, disable or replace only the three identified source-refresh cron jobs using a reviewed change. Leave the unrelated Pi chain indexer, public overview, and prune jobs untouched.
6. **Deploy all three Edge Functions with the HMAC verifier**, then run the signed manual workflow and verify one request to each endpoint. Check that the source registry records a legitimate success or cadence skip, and that missing/invalid signatures, expired timestamps, altered paths/bodies, and missing secrets are rejected.
7. **Only after the signed manual caller succeeds**, establish the reviewed recurring caller schedule and verify its cadence. Do not leave the three unsigned cron jobs active against the new handler version.

The source refresh cadence guard remains the durable duplicate-work protection during a controlled overlap. The manual workflow does not enable unattended schedule execution by itself.

## Production safety

PR #491 is code and Preview validation only. It has not deployed Supabase Edge Functions, set a Supabase secret, altered `verify_jwt`, changed any live cron job, applied a database migration, or modified source rows. The production cutover above remains a separate operational step requiring a verified backup and exact runtime evidence. Payment, receipt, entitlement, wallet, and financial-ledger paths are outside this change. Cloudflare's separate D1 public-cache scheduler is unaffected.
