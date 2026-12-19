> Durable Object class and namespace names in this document remain internal compatibility identifiers. Do not rename or recreate them while quota state is in use.

# Obsidian AI Brain — Shared Rate Limiter (legacy internal bindings)

## Purpose and isolation

This dedicated Worker exports two SQLite-backed Durable Object classes and has no public Worker endpoint.

- AbuSaidenMainnetRateLimiter is shared by the Foresight Mainnet primary and backup Workers.
- AbuSaidenTestnetRateLimiter is a separate namespace for Testnet and Preview.

Each verified Pioneer is assigned a deterministic object name derived from a SHA-256 hash of the Pi UID. The raw UID is not sent in the RPC request and is not stored in SQLite. Each object persists one pseudonymous quota row with minute/day window counters and an update timestamp. The Durable Object name is derived from a one-way SHA-256 hash of the verified UID; it is not an anonymization guarantee and is never displayed or stored in the quota row. It stores no question, prompt, response, username, wallet address, receipt or payment data.

## Quota policy

- Three requests per minute per verified Pioneer.
- Ten requests per UTC day per verified Pioneer.
- Requests are serialized within the per-user Durable Object.
- Quota evaluation and SQLite upsert run synchronously without an await between the read and write.
- Rejected requests do not write a quota row.
- The RPC surface exposes consume() and a read-only health() result only.
- The default HTTP handler returns 404; workers.dev and version preview URLs are disabled. The classes are intended for internal Durable Object RPC bindings only.

## Free-plan constraints

SQLite-backed Durable Objects are available on Cloudflare Workers Free, subject to the current daily row-read and row-write limits. The published Free limits are 5 million row reads per day and 100,000 row writes per day, with up to 5 GB total SQLite storage. Daily limits reset at 00:00 UTC. Exceeding a Free limit can cause further operations to fail until the limit resets.

On 18 December 2026, the Cloudflare account usage/limit API returned `plan=free` and `status=normal`. The connection still lacks Billing Read permission, but the Workers Free plan was verified through that endpoint. The dedicated limiter Worker `foresight-abu-saiden-limiter` was uploaded through the authenticated Cloudflare Workers Script API. Cloudflare confirmed creation of both SQLite-backed namespaces:
- `AbuSaidenMainnetRateLimiter`
- `AbuSaidenTestnetRateLimiter`

The Worker has no public `workers.dev` endpoint, no Preview URL, and observability is disabled. No Worker usage model, subscription, spending limit or paid setting was changed.

## Deployment sequence

1. Run Mainnet CI and the isolated Preview checks for the source PR.
2. Verify the account is on Workers Free and review current daily usage.
3. [x] Confirm the account Workers Free plan and deploy the dedicated limiter Worker.
4. [x] Verify both SQLite class namespaces exist in the expected limiter Worker.
5. [x] Bind the Mainnet class to both Primary and Backup using the same external script name; bind only the isolated Testnet class in the Preview configuration.
6. Verify runtime RPC from Primary and Backup against the shared Mainnet quota, Testnet Preview against its separate quota, and persistence across restarts.
7. Keep `ABU_SAIDEN_SHARED_LIMITER_READY=false` until all cross-worker runtime tests pass. The provider gates remain independently disabled.

Gemini remains independently gated by project-specific Google AI Studio Free Tier eligibility, provider privacy review and Pi Browser/desktop acceptance tests. Provisioning a rate limiter does not enable the model.


## Runtime binding patch — 18 December 2026

The current integration PR imports the external namespace into the OpenNext route through `getCloudflareContext({ async: true })`. It hashes the verified Pi UID with SHA-256 before deriving the Durable Object name, then invokes only `consume()`. The Mainnet primary and backup use the same Mainnet class; the Worker Preview binds to the separate Testnet class. If the binding or RPC is unavailable, the API returns the local guide with HTTP 503 and does not invoke Gemini or fall back to an isolate-local limiter.

This patch does not set any provider readiness flag to true. Cross-worker runtime quota tests and persistence checks must pass first.
