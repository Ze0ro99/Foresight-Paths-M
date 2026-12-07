# SoloHost + Hermes Integration Readiness

Status: **Hermes is packaged for controlled community installation validation, and the read-only Foresight MCP endpoint is live on Vercel Production.** The remaining gates are a real Pi Desktop/SoloHost lifecycle test and any future separately reviewed device-enrollment/compute bridge.

## Current verified boundary

- `app/api/cloud-agent/run/route.ts` intentionally returns HTTP 503 `not_ready`. No hosted arbitrary agent execution is enabled.
- The current Cloud Agents view remains preview-only. A UI selection is not an executed run.
- Pi payment approval/completion, entitlement delivery, x402 settlement, wallet signing, and Mainnet contract deployment remain gated except for the separately documented Premium U2A pass. Hermes does not initiate or settle any of those flows.
- The public `pi-node/solohost` package contract requires a public pre-built image, `docker-compose.yml`, and `config_options.yml`; SoloHost pulls the image and does not build it.
- A standalone Hermes package exists at `solohost/hermes/`. It uses the official `nousresearch/hermes-agent:v0.23.6` image and Hermes' built-in dashboard rather than a third-party Web UI image.
- The package dashboard is mapped to `127.0.0.1:19119`, requires a local password, and generates a persistent dashboard signing secret in its named data volume.
- The package has a local Docker Model Runner mode, a native Gemini provider mode, and a custom HTTPS OpenAI-compatible provider mode.
- The SoloHost form does not request Pi Mainnet API credentials, Pi wallet seeds, signing keys, or Supabase elevated keys.
- The package connects outbound only to `https://foresight-paths-mainnet.vercel.app/api/mcp`, now deployed on Vercel Production. It has no direct Supabase connection and receives no elevated keys.
- The production MCP endpoint exposes exactly eight read-only tools. A GitHub Actions smoke workflow is defined in this branch; after it is merged to main and run, it will validate initialization, protocol negotiation, ping, the exact tool allowlist and one harmless source-status read. It does not enroll a device, prove local Hermes execution, or test Pi Desktop.
- No device-pairing/enrollment endpoint is exposed to this SoloHost package. A successful MCP request is not a registered Hermes compute device, heartbeat, task receipt, compute attestation, or reward.
- The MCP catalog tool reads only public `available_draft` metadata from the 30,000-item catalogue, returns at most 30 items per call, and accepts only three fixed blueprint-family filters. It cannot save private drafts or execute anything.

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
- Every Compose interpolation is declared in `config_options.yml` or `fixed_values`.
- The image tag is pinned to a released version.
- Only named volumes are used; no privileged mode, host networking, Docker socket, host bind mounts, or host devices are configured.
- The exact package Compose and install form passed the authoritative SoloHost hosted validator in CI run [#869](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700982474).

Not completed:
- Pi Desktop installation, embedded dashboard login, model execution, MCP use from the Hermes UI, persistence after restart, update, uninstall, and reinstall have not yet been verified on a real device.
- A real device has not paired with Foresight or submitted a heartbeat or receipt.

## Target architecture

1. **Foresight Paths web app** remains the user-facing research interface and source-attributed read-only data surface.
2. **Hermes on SoloHost** is a separately isolated, device-local assistant for drafting agent specifications, Soroban contract source, tests, and technical reports.
3. **Hosted cloud-agent API** remains fail-closed until an authenticated, bounded, audited execution service is implemented and independently tested.
4. **Hermes data connection** is outbound-only: local Hermes calls the hosted Foresight read-only MCP endpoint. The hosted Vercel app does not call the user's localhost dashboard, and no private tunnel is required. Do not expose the local dashboard publicly or bypass its authentication.
5. **Pi payments and contract deployment** are separate concerns. A Hermes session, generated source file, successful local test, or SoloHost installation never implies a payment, settlement, subscription, entitlement, or Mainnet deployment.

## Hermes operating modes

- **Local Docker Model Runner:** no provider API key is needed, but Docker Model Runner must be enabled in Pi Desktop and the device must have sufficient CPU/RAM. The package uses the small `ai/smollm2` starter model by default.
- **Google Gemini:** uses Hermes' native Gemini provider and the key entered in the SoloHost install form. This is cloud inference and may exhaust free-tier quotas during long-running agent sessions.
- **Custom HTTPS endpoint:** requires an operator-supplied HTTPS OpenAI-compatible endpoint, exact model ID, and API key.

For all modes, use Hermes for draft generation and bounded local testing. Do not mount Foresight Paths service-role keys, Pi API keys, payment ledgers, or browser session tokens into Hermes. Mainnet signing, wallet actions, A2U, x402 settlement, and contract deployment are not enabled through Hermes.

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

1. Run the production smoke workflow after it is merged, or dispatch it manually from the GitHub Actions tab. A pass confirms only the production MCP HTTP transport and current read-only tool contract.
2. Install the published package on a disposable Pi Desktop profile and verify the dashboard login, selected model provider, workspace write/read, restart persistence, update, and clean uninstall/reinstall.
3. Confirm that Docker Model Runner is enabled before choosing the local model; otherwise choose Gemini or a verified custom provider.
4. From Hermes itself, initialize the Foresight MCP connection, list the tools and call the read-only source-status tool. Compare this device test with the automated endpoint smoke result.
5. Keep `POST /api/cloud-agent/run` returning 503 until server-side authentication, allowlisted capabilities, rate limits, idempotency, cancellation, durable audit records, and security tests exist.
6. Keep Mainnet wallet operations, Hermes-linked payments, rewards, signing, A2U, x402 settlement, and contract deployment disabled until a trusted design, independent security review, official Pi requirements, and explicit owner approval are complete.

## Security rules

- Never enter `PINETWORK_API_KEY`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, wallet seeds, signing keys, payment credentials, or Vercel session secrets into Hermes.
- Do not expose the dashboard on a public host or through an unauthenticated tunnel.
- Do not put secrets in prompts, generated source, GitHub, logs, exported artifacts, or browser responses.
- Review generated contracts and agent code; compile and test them before use. No generated code is deployed automatically.
