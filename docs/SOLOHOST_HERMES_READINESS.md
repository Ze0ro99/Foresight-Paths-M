# SoloHost + Hermes Integration Readiness

Status (2026-12-21): **Foresight MCP production transport and nine-tool discovery are verified; public data availability remains degraded while Mainnet PostgreSQL returns 57P03. Source-status now reports temporary unavailability explicitly instead of claiming healthy empty data. Local Hermes container health and SoloHost validation are operator-reported, but dashboard authentication and local model inference still require acceptance testing.** Hermes connects outbound to the hosted public-data endpoint; the hosted app does not connect inbound to the local dashboard.

## Current verified boundary

- `app/api/cloud-agent/run/route.ts` intentionally returns HTTP 503 `not_ready`. No hosted arbitrary agent execution is enabled.
- The current Cloud Agents view remains preview-only. A UI selection is not an executed run.
- Pi payment approval/completion, entitlement delivery, x402 settlement, wallet signing, and Mainnet contract deployment remain gated.
- The public `pi-node/solohost` package contract requires a public pre-built image, `docker-compose.yml`, and `config_options.yml`; SoloHost pulls the image and does not build it.
- A standalone Hermes package now exists at `solohost/hermes/`. It uses the official `nousresearch/hermes-agent:v0.23.6` image and Hermes' built-in dashboard rather than a third-party Web UI image.
- The package's dashboard is mapped to `127.0.0.1:19119`, has a required local password, and generates a persistent dashboard signing secret in its named data volume.
- The package has a local Docker Model Runner mode, a native Gemini provider mode, and a custom HTTPS OpenAI-compatible provider mode.
- The SoloHost form does not request Pi Mainnet API credentials, Pi wallet seeds, signing keys, or Supabase elevated keys.
- The package connects to the hosted app only through `https://foresight-paths-mainnet.vercel.app/api/mcp`, a public read-only MCP endpoint. It has no direct Supabase connection and receives no elevated keys.
- The live endpoint completed a real Streamable HTTP POST initialize and tools/list test on 2026-12-21. Nine tools were returned, each with readOnlyHint=true and destructiveHint=false. When the source registry cannot be read, source-status returns an explicit temporary-unavailability result with zero records; the 4D snapshot is partial while the Mainnet database/indexer is unavailable. This is a degraded data state, not a fully data-ready MCP service.
- The Compose file declares Docker Model Runner through the Compose models integration (endpoint_var HERMES_DMR_URL and model_var HERMES_DMR_MODEL). These values are provided by Compose when the declared local model service is available; do not treat HERMES_DMR_URL as a missing plain-text form field.
- The MCP allowlist includes `get_agent_catalog_drafts`, which reads only public `available_draft` metadata from the 30,000-item catalogue, returns at most 30 items per call, and accepts only the three fixed blueprint-family filters. It cannot save private drafts or execute anything.

## Hermes image and provider references

- Hermes Agent release: https://github.com/NousResearch/hermes-agent/releases/tag/v0.23.6
- Hermes Docker guide: https://hermes-agent.nousresearch.com/docs/user-guide/docker
- Hermes dashboard guide: https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard
- Native Gemini provider: https://hermes-agent.nousresearch.com/docs/guides/google-gemini
- SoloHost package contract: https://github.com/pi-node/solohost/blob/main/SOLOHOST.md

Hermes' native Gemini provider uses `GEMINI_API_KEY` or `GOOGLE_API_KEY`; it does not require the OpenAI-compatible endpoint. The SoloHost install form asks for a Gemini key only when Gemini is selected. The key is entered locally and is not copied from Vercel. Hermes documentation warns that Google AI Studio free-tier quotas may be too small for long-running agent sessions.

## Package files

- `solohost/hermes/docker-compose.yml`
- `solohost/hermes/config_options.yml`
- `solohost/hermes/README.md`
- `solohost/hermes/skills/foresight-agent-builder/SKILL.md`

Static checks completed:
- Both YAML files parse.
- Exactly one service is marked `pi.ui.primary: "true"`.
- The UI port is loopback-bound as `127.0.0.1:19119:9119`.
- Every Compose `${VAR}` interpolation is declared in `config_options.yml` or `fixed_values`.
- The image tag is pinned to a released version.
- Only named volumes are used; no privileged mode, host networking, Docker socket, host bind mounts, or host devices are configured.

Local runtime acceptance still pending:
- The operator's Docker agent reports that the official Pi SoloHost validator passed, Compose/settings were copied into the Pi Desktop app directory, the existing Hermes containers and UI are responsive, and no restart/redeploy, .env change, or persistent-volume change was made. This result is operator-reported; the remote repository audit cannot independently inspect the host Docker daemon.
- The operator's Docker agent reports that Docker Model Runner and a local inference engine/model are not installed or available. No local inference has been verified.
- The dashboard password variable is missing. The running installation has not been redeployed; the operator does not have an existing password. Generate and store a high-entropy password locally in a protected secret store before any controlled redeploy; never disclose it in logs or reports. The generated .dashboard-auth-secret is an HMAC/session secret, not the dashboard login password.
- Verify dashboard authentication, local workspace persistence, and restart persistence only after a backup/preflight. Keep the dashboard bound to 127.0.0.1:19119 and preserve both named volumes.
- Docker is not installed in the remote audit environment, so local container/image/volume state remains dependent on the operator agent's report.
- Do not install or pull another model on the constrained 4 GB device until available RAM/storage and actual Docker Model Runner compatibility are checked.

## Target architecture

1. **Foresight Paths web app** remains the user-facing research interface and source-attributed read-only data surface.
2. **Hermes on SoloHost** is a separately isolated, device-local assistant for drafting agent specifications, Soroban contract source, tests, and technical reports.
3. **Hosted cloud-agent API** remains fail-closed until an authenticated, bounded, audited execution service is implemented and independently tested.
4. **Hermes data connection** is outbound-only: the local Hermes runtime calls the hosted Foresight read-only MCP endpoint. The hosted Vercel app does not call the user's localhost dashboard, and no private tunnel is required. Do not expose the local dashboard publicly or bypass its authentication.
5. **Pi payments and contract deployment** are separate concerns. A Hermes session, generated source file, successful local test, or SoloHost installation never implies a payment, settlement, subscription, entitlement, or Mainnet deployment.

## Hermes operating modes

- **Local Docker Model Runner:** no provider API key is needed, but Docker Model Runner must be enabled in Pi Desktop and the device must have sufficient CPU/RAM. The package uses the small `ai/smollm2` starter model by default.
- **Google Gemini:** uses Hermes' native Gemini provider and the key entered in the SoloHost install form. This is cloud inference and may exhaust free-tier quotas during long-running agent sessions.
- **Custom HTTPS endpoint:** requires an operator-supplied HTTPS OpenAI-compatible endpoint, exact model ID, and API key.

For all modes, use Hermes for draft generation and bounded local testing. Do not mount Foresight Paths service-role keys, Pi API keys, payment ledgers, or browser session tokens into Hermes. Mainnet signing, wallet actions, payments, A2U, x402 settlement, and contract deployment are not enabled.

## Safe feature scope

Allowed after the local package is installed and verified:

- Generate source-attributed summaries from explicitly selected, non-sensitive research records.
- Draft agent definitions and contract source in the persistent local workspace.
- Run local static checks and unit tests inside the isolated container workspace.
- Produce dry-run plans and reports for manual review.

Not enabled:

- Scheduled or unattended agent loops.
- Arbitrary remote tool execution, external account changes, or autonomous remediation from the hosted app.
- Agent-triggered payments, A2U, wallet signing, x402 settlement, paid entitlements, or Mainnet deployment.
- Automatic access to the hosted Supabase database or private Vercel environment variables.

## Remaining release gates

1. Submit the exact package files to SoloHost's authoritative validator and fix any reported issues.
2. Install on a disposable Pi Desktop profile and verify the dashboard login, selected model provider, workspace write/read, restart persistence, and clean uninstall.
3. Confirm that the device has Docker Model Runner enabled before choosing the local model option; otherwise choose Gemini or a verified custom provider.
4. Verify Hermes can initialize the Foresight MCP connection, list the seven allowed tools, and call each read-only tool after the production MCP endpoint is deployed. Keep the local dashboard loopback-bound and authenticated.
5. Keep `POST /api/cloud-agent/run` returning 503 until server-side authentication, allowlisted capabilities, rate limits, idempotency, cancellation, durable audit records, and security tests exist.
6. Keep Mainnet wallet operations, payments, subscriptions, x402 settlement, signing, A2U, and contract deployment disabled until the separate official Pi release and owner approval.

## Security rules

- Never enter `PINETWORK_API_KEY`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, wallet seeds, signing keys, payment credentials, or Vercel session secrets into Hermes.
- Do not expose the dashboard on a public host or through an unauthenticated tunnel.
- Do not put secrets in prompts, generated source, GitHub, logs, exported artifacts, or browser responses.
- Review generated contracts and agent code; compile and test them before use. No generated code is deployed automatically.


## Latest cloud-side verification — 31 December 2026

This section supersedes earlier operator reports wherever later cloud evidence differs.

- [Hermes MCP Production Smoke #52848245091](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/52848245091) passed on main SHA `8f1e856a2e31ab4993becfdd1217eb2e687463a76e35cb8c79c64262c5aeeb2f`. The production smoke completed Streamable HTTP `initialize`, initialized notification, `ping`, `tools/list`, a source-status call and a 4D snapshot call. It verified nine fixed tools, all read-only and non-destructive.
- MCP smoke data was degraded: ledger available, activity windows deferred, indexer status available, source registry available; the response included `degraded=true` and `dataReadiness=degraded`. This is not complete data readiness.
- Public health returned HTTP 200 / `operational_with_restricted_features`.
- Unauthenticated `GET /api/hermes/status` returned HTTP 401 `signed_out`; owner-scoped status was not inspected because no Pi Browser session was supplied to this audit.
- Read-only Supabase aggregate: `hermes_runtime_devices=0`, `hermes_runtime_receipts=0`, `hermes_runtime_attestations=0`; maximum device `last_seen_at` was null. No paired-device heartbeat is recorded in Mainnet Supabase at the time of this check.
- The official SoloHost validator passed on the current PR's CI run for YAML/compose package-contract validation only. It does not prove the local Docker containers or local inference are running.
- The owner reported launching Hermes/SoloHost on the local PC. The remote cloud audit has no Docker Desktop/Windows host connection, so container health, UI login, volumes, model selection, local inference and MCP connection from the local agent remain operator-side checks, not independently verified facts.

**Pairing acceptance:** use the Pi Browser owner session to complete device pairing and then confirm a fresh signed heartbeat appears in the owner-scoped Hermes status. Keep the dashboard loopback-only at `127.0.0.1:19119`; do not send the password, cookies, tokens or private keys into GitHub issues, chat, logs or MCP prompts. Do not enable unattended execution, wallet operations, payment actions, A2U, x402 or contract signing.

