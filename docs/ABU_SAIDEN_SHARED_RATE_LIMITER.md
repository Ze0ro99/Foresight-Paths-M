# Abu Saiden Shared Rate Limiter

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

The current Cloudflare connection can inspect Worker usage models and Durable Object namespaces, but does not have Billing Read permission to confirm the account's subscription plan. For this reason, the limiter provisioning workflow is manual-only and requires the operator to confirm that the account is on the Workers Free plan. Do not dispatch the workflow with the confirmation set to true until this is verified in the Cloudflare dashboard.

No Worker usage model, subscription, spending limit or paid setting is changed by these files.

## Deployment sequence

1. Run Mainnet CI and the isolated Preview checks for the source PR.
2. Verify the account is on Workers Free and review current daily usage.
3. Dispatch the Cloudflare Abu Saiden Shared Limiter Provisioning workflow from main with the Free-plan confirmation enabled.
4. Verify that both SQLite class namespaces exist in the expected limiter Worker.
5. Add the Mainnet class binding to both the Primary and Backup Workers, referencing the same external script name. Add only the Testnet class binding to Preview, pointing at the separate Testnet class in the limiter Worker.
6. Verify that requests through Primary and Backup share the same Mainnet quota, while Preview uses only the independent Testnet quota. Confirm persistence across Worker restarts.
7. Keep the shared-limiter readiness flag false until every cross-worker test passes.

Gemini remains independently gated by project-specific Google AI Studio Free Tier eligibility, provider privacy review and Pi Browser/desktop acceptance tests. Provisioning a rate limiter does not enable the model.
