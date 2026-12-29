# Supabase source refresh scheduler authorization

## Scope

The Mainnet Edge Functions `news-refresh`, `hazard-refresh`, and `cisa-kev-refresh` perform bounded fetches from fixed public upstreams and then write to the Supabase Mainnet public-source tables using a server-only credential. A project publishable/anon key is public by design and is not caller authorization.

These handlers now require both:
1. The existing project publishable key in the `apikey` header; and
2. A valid HMAC-SHA-256 scheduler signature over the exact request method, path, timestamp, nonce, and body.

If `FORESIGHT_SCHEDULER_HMAC_SECRET` is missing or invalid, the handlers fail closed before loading the server-side persistence credential or making any upstream request.

## Required Edge Function secret

Generate at least 32 random bytes (for example, `openssl rand -hex 32`) and store the resulting value only in the Supabase Edge Function secret store under:

```text
FORESIGHT_SCHEDULER_HMAC_SECRET
```

Never commit the value, place it in a browser bundle, expose it in logs, or paste it into issues or chat. Do not reuse a Pi, Supabase, Cloudflare, or GitHub credential as this secret.

## Signature format

The scheduler sends these headers:

- `x-foresight-scheduler-timestamp`: Unix timestamp in seconds (10 digits).
- `x-foresight-scheduler-nonce`: UUID v4 generated uniquely for each request.
- `x-foresight-scheduler-signature`: lowercase or uppercase 64-character hex HMAC-SHA-256.

The UTF-8 message authenticated by HMAC is exactly:

```text
{timestamp}
{nonce}
{uppercase HTTP method}
{URL pathname}
{raw request body}
```

Each line is separated by a single LF character. The timestamp must be within 60 seconds of the Edge Function clock. The request body must be empty or `{}`; oversized or override-bearing bodies are rejected. The existing `claim_source_refresh` RPC enforces the per-source cadence and duplicate-work guard. Hazard refreshes now claim their cadence before requesting any upstream feed.

The repository helper `supabase/functions/_shared/scheduler-auth.mjs` exports `signSchedulerRequest()` for a trusted server-side caller and `authorizeScheduledRequest()` for Edge Functions. Do not bundle or expose the secret in public client code.

## Rollout sequence

1. Keep the existing Supabase scheduled jobs paused while PostgreSQL Mainnet continues to report SQLSTATE 57P03 / WAL recovery or lacks verified disk headroom.
2. After PostgreSQL accepts a read-only SQL connection, inspect the actual `cron.job` state and current source-run cadence; do not infer live status from old migration files.
3. Configure the Edge Function secret in Supabase, then prepare a trusted scheduler caller that signs each request. A caller that currently sends only `apikey` is intentionally rejected.
4. Update the scheduler caller and validate one request per function in a controlled environment. Confirm bad signatures, expired timestamps, altered paths/bodies, and missing secrets are rejected; confirm valid requests respect source cadence and record bounded error codes.
5. Review the exact caller, credentials, and migration change before any Mainnet schedule is re-enabled. Do not deploy an unsigned compatibility fallback.

## Production safety

This change does not enable or reschedule Supabase `pg_cron`, change `verify_jwt`, apply a schema migration, alter source records, or modify payment/receipt/entitlement/wallet data. Because the database recovery status and actual live cron state must be independently verified first, the existing SQL cron jobs must remain paused until their caller is upgraded to send HMAC headers. Cloudflare's separate D1 public-cache scheduler is unaffected.
