# Obsidian AI Brain — Foresight 4D Assistant

> Canonical product identity. This legacy filename and the implementation identifiers below remain compatibility paths, not product names. Preserve the existing route, environment bindings and Durable Object state until a versioned, state-preserving migration is validated.

## Scope and data boundary

Obsidian AI Brain is the multilingual in-app Foresight Paths guide. Its server endpoint is read-only and has no tools, browser access, wallet access, payment access, or write capabilities.

The prompt is grounded in the existing deterministic guide answer and a bounded aggregate snapshot sourced from the public 4D data surface for the active network: latest ledger metadata, operations/transactions indexer states, and a sampled enabled-source count (up to 30 public rows). The sample field is not represented as an exact total. The route labels the snapshot as Pi Testnet when the Worker is in sandbox mode, and Pi Mainnet otherwise; it never treats the Preview dataset as Mainnet. It does not receive Pi access tokens, UID, wallet data, payment or entitlement records, private database keys, individual transactions, private Hermes rows or raw source narratives. It cannot call Hermes, execute agents/contracts, sign, transfer, mutate records or deploy.

## Activation gates

The endpoint uses local deterministic answers unless all required gates are true:
- `ABU_SAIDEN_AI_ENABLED=true`
- For the preferred Cloudflare path: `ABU_SAIDEN_WORKERS_AI_ENABLED=true` and a Wrangler `AI` binding exists.
- For the optional Gemini path only: `GEMINI_FREE_TIER_CONFIRMED=true` and a server-side `GEMINI_API_KEY` exists.
- `ABU_SAIDEN_SHARED_LIMITER_READY=true` only after a shared limiter has been deployed and cross-worker/runtime-tested.
- a valid Pi application session is present and the encrypted session token is verified against Pi Platform `/me`.

All four feature gates (`ABU_SAIDEN_AI_ENABLED`, `ABU_SAIDEN_WORKERS_AI_ENABLED`, `GEMINI_FREE_TIER_CONFIRMED`, and `ABU_SAIDEN_SHARED_LIMITER_READY`) remain explicitly `false` in the primary Mainnet Worker, the separate Mainnet backup Worker, and the Testnet Preview configuration. Do not enable until the owner confirms the AI Studio project has no billing account or paid-tier attachment, checks that both models are eligible for that project's free tier, and records the active RPM/TPM/RPD quotas from AI Studio. Google says active limits are project/model-specific and visible in AI Studio; they are not guaranteed fixed public numbers. Never infer them from another project.

**Free-tier data warning:** Google states that content submitted through unpaid Gemini API quota may be used to improve Google products, and human reviewers may read or annotate inputs and outputs. Do not send personal, confidential, wallet, payment or account data. Redaction is a defense-in-depth measure, not a guarantee that every secret-like string will be detected. Review Google's current terms before enabling.

## Guardrails

- Request JSON limit: 4 KiB; question limit: 1,200 characters.
- Redacts common bearer/API credentials, Stellar secret-seed patterns, private-key hex strings, emails and UUID-like identifiers.
- Model output limit: 560 tokens and 8,000 characters. One generation request with one fallback attempt only for retryable provider errors; no search grounding or model tools.
- Provider abort after 9 seconds is a client-side cancellation; it does not prove Google stopped processing or avoid usage if the request was already received.
- Shared SQLite Durable Object quota: 3 requests/minute and 10/day per verified Pioneer, keyed by a SHA-256 pseudonym of the verified Pi UID. Primary and backup Workers bind to the same Mainnet class; Testnet Preview binds to a separate Testnet class. The API fails closed to the local guide with HTTP 503 if the binding/RPC is unavailable. `ABU_SAIDEN_SHARED_LIMITER_READY` remains false until cross-worker sharing and persistence tests pass.
- No raw prompt/response logging or server persistence. Browser conversation state is local to the page.
- Local deterministic response is returned when AI flags are off, the provider is unavailable, the quota is exhausted or the request fails.

## Verification gates

Run exact-head GitHub CI including tests, lint and production build. Test the Pi Browser and desktop web path with a verified Pi session, confirm free-tier model availability and quotas within AI Studio without enabling billing, test 429/403/timeouts and the local fallback, and complete a privacy/security review. All three flags must remain off until the shared limiter, free-tier eligibility, and these checks pass.


## Shared Durable Object status — 18 December 2026

The dedicated internal limiter Worker has been provisioned on the verified Cloudflare Workers Free account with separate SQLite namespaces for Mainnet and Testnet. The integration PR binds Primary and Backup to the same Mainnet namespace and the Preview configuration to the separate Testnet namespace. The route uses a SHA-256 pseudonym and the Durable Object `consume()` RPC; it no longer uses an in-memory per-isolate quota map.

The model gates remain false. A live Gemini response is not claimed. The shared-limiter readiness flag must not be enabled until exact-head CI/Preview, runtime RPC checks through both Mainnet Workers, Testnet separation and persistence checks have passed. The Workers AI binding and daily budget implementation are described in the later 19 December section; they do not activate the provider.


## Cloudflare Workers AI provider — 19 December 2026

Cloudflare Workers AI is the preferred optional provider for Obsidian AI Brain. The selected model is `@cf/zai-org/glm-4.7-flash`, verified with a real short Arabic inference against the connected Cloudflare account. The returned Arabic text was valid; the observed test call reported approximately 0.732 Neurons. This is an integration smoke test, not an end-user Pi Browser acceptance test.

Cloudflare currently documents:
- A Workers Free allocation of 10,000 Neurons per account per day, resetting at 00:00 UTC.
- GLM-4.7-Flash as a multilingual model available on Workers Free, with Zero Data Retention listed on the model page.
- Standard stateless Workers AI inference does not retain prompt or response content after processing and Cloudflare does not use Workers AI customer content to train models.

Foresight applies additional limits:
- A 7,000-Neuron daily app budget, preserving at least 3,000 of the published Free allocation for other account workloads.
- 50 Neurons reserved per inference attempt in one SQLite-backed singleton object per Pi network.
- Mainnet Primary and Backup use the same Mainnet Durable Object namespace and deterministic global budget object; Testnet Preview uses its separate Testnet namespace.
- Existing per-user limit remains 3 requests/minute and 10/day per verified Pioneer.
- Requests are non-streaming, limited to 360 output tokens, use `enable_thinking=false`, and have no function tools or external actions. Reservation is deliberately conservative and is not refunded on failed inference.
- No prompt or response is stored in the budget table. It holds only UTC day, reserved neuron count and update timestamp.

The Worker AI binding is added to Primary and Backup Wrangler configurations. The `ABU_SAIDEN_WORKERS_AI_ENABLED` gate is explicitly false in Mainnet, Backup and Testnet Preview. The master assistant and shared-limiter readiness gates are also still false. Therefore deploying this code does not turn on model responses; the user-facing route still returns the truthful local guide until the runtime RPC, Pi Browser and desktop acceptance gates are complete.

Gemini remains a separately gated alternative and is not silently used as an over-quota fallback for Workers AI. No paid plan, paid gateway, paid API key or billing setting is enabled.


## Mainnet deployment verification — v2.0.46 — 19 December 2026

- Cloudflare deployed the internal `foresight-abu-saiden-limiter` Worker (version `dc90edde-e801-4a73-9f4b-1791d3c8e28a`). It has no public endpoint or workers.dev target, with logs, traces and Preview URLs disabled.
- Cloudflare API and the provisioning workflow verified the separate SQLite Durable Object classes `AbuSaidenMainnetRateLimiter` and `AbuSaidenTestnetRateLimiter`.
- Mainnet Primary and Backup bind the same Mainnet limiter class/namespace; the Testnet Preview configuration binds the separate Testnet class.
- The global `abu_saiden_ai_budget` table is initialized on the first budget reservation and stores only UTC day, reserved Neurons and an update timestamp. No UID, question, prompt or response is stored in this table.
- The four provider/limiter activation flags remain explicitly false in Mainnet Primary, Backup and Testnet Preview. Therefore the model-backed route is not enabled for end users; deterministic local fallback remains the active response.
- Cross-worker runtime RPC, SQLite persistence after Durable Object restart, and verified-Pi-session acceptance in Pi Browser/desktop are still required before setting `ABU_SAIDEN_SHARED_LIMITER_READY=true` or enabling Workers AI.
- The account-level Arabic Workers AI inference smoke test is evidence that the selected model responds, not proof of authenticated application integration or user acceptance.

## Shared limiter health probe — 28 December 2026

Opsaeden's Pi-authenticated, no-store operations overview now probes the shared
Durable Object used for the network-wide Workers AI budget. The probe calls
only the read-only `health()` RPC and verifies the SQLite quota table is
present. It also reports whether the shared AI-budget table has already been
initialized. That budget table remains lazy: it is created only by the budget
reservation method on first AI inference, not once for each per-Pioneer DO.
The health probe does not initialize it, insert quota rows or reserve Neurons.

The probe uses the same deterministic singleton object name as the AI budget
and resolves the network-isolated namespace from the runtime's explicit
`PI_NETWORK` and `PI_SANDBOX_MODE` values. Mainnet Primary/Backup therefore
target the shared Mainnet namespace, while Testnet Preview stays isolated.

The result proves only that the current serving Worker can reach that
Durable Object and that the per-Pioneer quota table exists. The AI-budget
table may correctly remain absent until the first inference. It is not by itself proof
of Primary-to-Backup failover, per-Pioneer quota consumption, restart
persistence, an end-user Pi Browser session, or provider free-tier capacity.
Keep `ABU_SAIDEN_SHARED_LIMITER_READY`, `ABU_SAIDEN_AI_ENABLED`, and
`ABU_SAIDEN_WORKERS_AI_ENABLED` false until those remaining acceptance checks
are completed. The health call never invokes `consume()` or
`reserveAiBudget()`, so it spends no Pioneer request allowance and reserves
no Workers AI Neurons.

## Authenticated local-mode Neural 4D handoff

When a Pioneer opens **Obsidian AI Brain** through `/guide?from=neural4d`, the first assistant request may ask for one current operational snapshot using the explicit `include4DSnapshot: true` request field.

- The local snapshot path is considered only for that explicit handoff, in local-guide mode and with an exact same-origin `Origin` header.
- The server opens the canonical encrypted HttpOnly Pi session cookie, revalidates its Pi access token with Pi Platform, and compares the verified UID with the cookie session UID.
- Only after identity verification does it resolve the active network's fixed Supabase mapping. Before any telemetry read it also requires `ABU_SAIDEN_SHARED_LIMITER_READY=true`, resolves the network-isolated Durable Object namespace, and consumes the shared per-Pioneer quota (3 requests/minute and 10/day).
- If the limiter flag, namespace/RPC, identity check or quota is unavailable, no Supabase telemetry read occurs. The deterministic guide remains available and the snapshot status is explicit (`not_loaded`, `unavailable` or `rate_limited`).
- The response is localized in Arabic, English, French, Indonesian and Vietnamese. It labels the snapshot read-only, caps the enabled-source sample at 30, marks missing values as unavailable (never zero), and does not claim causality or a calibrated Rnext forecast.
- No Pi token, UID, wallet address, payment record, secret or private database row is returned. This path makes no model call, database write, wallet action or agent execution.

This handoff does not enable Workers AI or Gemini. The current provider/limiter gates remain disabled until separate acceptance and owner approval.
