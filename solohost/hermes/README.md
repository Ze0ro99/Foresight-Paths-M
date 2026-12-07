# Foresight Paths — Hermes Agent (SoloHost)

This package installs the official Hermes Agent runtime and its built-in web dashboard on a Pi Desktop device through SoloHost.

## What it provides

- A local Hermes dashboard for creating and managing agent workspaces.
- A persistent named-volume workspace at `/workspace` for agent specs, Soroban contract source, tests, and reports.
- A password-protected dashboard available only through the local Pi Desktop/SoloHost port.
- A local Docker Model Runner option with no cloud API key.
- A native Google Gemini provider option using the Gemini API key entered in the SoloHost form.
- A custom HTTPS OpenAI-compatible provider option.
- A one-way, read-only MCP connection to Foresight Paths Mainnet public news, hazards, risk, scenario, source, fee previews, approved agent templates, and the 30,000-item draft blueprint catalogue.
- A local `foresight-agent-builder` skill for creating agent specifications, contract drafts, and subscription previews in `/workspace`.

## Install

1. Open SoloHost in Pi Desktop and create a new app.
2. Paste `docker-compose.yml` into the Compose field.
3. Paste `config_options.yml` into the install-form field.
4. Choose a model provider and set a unique dashboard password.
5. Install the package. The UI is published only on `127.0.0.1:19119`.

The dashboard authentication secret is generated on first start and stored in the persistent `hermes_home` volume. It is not printed or committed. The Foresight MCP URL is preconfigured; it requires no API key. The agent-builder skill is refreshed from this repository on startup.

## Model choices

- **Local Docker Model Runner:** no provider API key is needed, but Docker Model Runner must be enabled in Pi Desktop and the device must have enough CPU/RAM. The default model is a small starter model; change the hidden model identifier only to one that Docker Model Runner can pull.
- **Google Gemini:** uses Hermes' native Gemini provider and the `GEMINI_API_KEY` entered in the SoloHost form. This key is local to the SoloHost installation and is not copied from Vercel. Google free-tier quotas may be insufficient for long-running agent sessions.
- **Custom:** requires an HTTPS OpenAI-compatible endpoint, exact model ID, and provider key.

## Foresight MCP connection

Hermes connects outbound to `https://foresight-paths-mainnet.vercel.app/api/mcp` and can call the eight allowlisted read-only tools documented in `docs/HERMES_MCP_INTEGRATION.md`, including the Mainnet fee-preview tool. The `get_agent_catalog_drafts` tool exposes at most 30 public blueprints per request across the three catalog families. All entries remain drafts; Testnet and Mainnet execution flags stay disabled. It does not connect directly to Supabase, receive service-role credentials, or write data back to Foresight Paths. The hosted app does not call the local Hermes dashboard; no tunnel or public dashboard exposure is required.

The `foresight-agent-builder` skill uses public Foresight data to draft agent specs, Soroban contract concepts, and subscription previews under `/workspace`. These remain local drafts and are not registered, deployed, or charged automatically.

The Foresight MCP endpoint is already deployed on Vercel Production at the URL above. It uses Streamable HTTP POST; a GET request is expected to return HTTP 405. The MCP connection is public and read-only: it does not pair or register this device, submit runtime heartbeats or receipts, launch hosted agents, or create compute rewards. Device enrollment and independently attested shared-compute execution are not implemented. Do not treat MCP connectivity as proof that a device is a registered compute node.

## Security boundary

- Do not enter `PINETWORK_API_KEY`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, wallet seeds, signing keys, or payment credentials into Hermes.
- Agents may draft code and tests in the local workspace. Review generated code and test it before use.
- Mainnet signing, contract deployment, wallet actions, payments, A2U, and subscription processing are not enabled.
- The dashboard port is loopback-bound. Do not change the host binding to a public interface or expose it through an unauthenticated tunnel.

## Verification boundary

The image tags are pinned to the Hermes Agent `v0.23.6` release. The exact Compose and install-form files passed the authoritative SoloHost hosted validator in CI [#869](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700982474). A real Pi Desktop install has not yet been verified; install on a disposable profile and test login, model selection, MCP tool access, workspace persistence, restart, update, and uninstall.
