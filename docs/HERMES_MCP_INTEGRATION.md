# Foresight Paths Mainnet — Hermes MCP integration

Foresight Paths exposes a stateless, read-only MCP endpoint for Hermes and other compatible MCP clients:

`https://foresight-paths-mainnet.vercel.app/api/mcp`

The endpoint is deployed on Vercel Production. It uses Streamable HTTP POST requests; a GET request is expected to return HTTP 405 with an Allow header of `POST, OPTIONS`. The endpoint is a public data connector, not an account-pairing or compute-execution interface.

## Hermes configuration

Add this entry to Hermes `~/.hermes/config.yaml` (or let the SoloHost package add it):

```yaml
mcp_servers:
  foresight_paths:
    url: "https://foresight-paths-mainnet.vercel.app/api/mcp"
    timeout: 30
    connect_timeout: 15
    tools:
      include:
        - get_global_news
        - get_active_hazards
        - get_risk_assessments
        - get_source_status
        - get_scenario_forecasts
        - get_pi_mainnet_fee_quote
        - get_read_only_agent_templates
        - get_agent_catalog_drafts
```

## Exposed read-only tools

The production server exposes exactly eight allowlisted tools:

- `get_global_news` — recent public news, source metadata, and evidence class
- `get_active_hazards` — active public hazard records and coordinates
- `get_risk_assessments` — public assessment summaries and confidence labels
- `get_scenario_forecasts` — published scenario snapshots with horizon, impact, and evidence labels
- `get_source_status` — enabled source registry and last-reported refresh status
- `get_pi_mainnet_fee_quote` — read-only illustrative fee estimate from Pi Mainnet Horizon fee statistics; it does not create a payment
- `get_read_only_agent_templates` — approved Mainnet read-only agent templates
- `get_agent_catalog_drafts` — browse the public 30,000-item blueprint catalogue, filtered by family, paginated with a zero-based `offset`, and limited to 30 records per call

The `get_agent_catalog_drafts` tool reads only `public.agent_catalog_templates` rows whose status is `available_draft`. Its query uses a fixed table/column allowlist, accepts only the three catalog-family filters (`smart_contract_agent`, `smart_contract`, `ai_agent`), and caps each response at 30 items. The public view exposes draft metadata and use cases only; no owner workspace, device registration, runtime receipt, price approval, signing or reward ledger is exposed. Both network execution flags are false for every generated blueprint.

The endpoint reads only through the Supabase publishable key and public RLS-protected tables. It applies a best-effort per-instance limit of 60 tool calls per minute per client IP, caps each query at 30 records, supports bounded catalogue paging across the 30,000 draft rows, truncates long text fields, and times out Supabase requests. It never accepts a table name, URL, SQL fragment, service-role credential, or arbitrary query from the caller. Public risk and scenario datasets may return no records when there are no eligible published rows; empty results must not be replaced with invented data.

## Production MCP smoke verification

Run `npm run smoke:mcp` from the repository root to test the canonical production endpoint. The smoke script:
1. Validates the canonical HTTPS endpoint before making a request.
2. Negotiates protocol `2025-11-25`, sends the initialized notification, and checks `ping`.
3. Confirms the exact eight-tool allowlist and requires every tool to declare `readOnlyHint: true` and `destructiveHint: false`.
4. Calls only `get_source_status` with a one-record limit and validates the returned data shape.

The GitHub Actions workflow `Hermes Foresight MCP Production Smoke` is scheduled every six hours and can be dispatched manually after the workflow is merged. It requires no API key or other secret because it uses only the public read-only endpoint. A passing check proves the hosted MCP transport and tool contract at that time; it does not prove Hermes is installed on a Pioneer device, pair a device, submit a heartbeat, verify compute, or award rewards. The script never calls a write-capable tool.

## Operational boundary

The Hermes runtime is separate from the Vercel web application. The MCP endpoint does not create or execute agents, register devices, issue device credentials, submit runtime receipts, deploy contracts, start subscriptions, approve payments, sign transactions, transfer Pi, or perform x402 settlement. Any future write-capable/device tools must be designed separately with Pi identity verification, device-key binding, revocation, per-user authorization, explicit confirmation, rate limits, anti-replay protection and audit records.

## Official Pi developer MCP versus Foresight MCP

The repository also keeps the official Pi Developers MCP server under the exact name `pi-developers` in `.cursor/mcp.json`, using `https://developers.minepi.com/mcp`. Cursor must complete any authorization prompt in the user's own session. This is a developer-documentation/integration server, separate from the `foresight_paths` MCP server configured for Hermes. The Hermes runtime is deliberately limited to Foresight's public read-only datasets; it is not granted Pi app-registration, wallet, payment, or deployment tools.

## SoloHost package

The existing SoloHost package is in `solohost/hermes/`:

- `docker-compose.yml` — pinned official Hermes Agent image, built-in dashboard, loopback-only UI, and persistent named volumes
- `config_options.yml` — local Docker Model Runner, Gemini, and custom HTTPS provider choices
- `skills/foresight-agent-builder/SKILL.md` — local agent, contract-draft, and subscription-preview workflow
- `README.md` — install and safety notes

The package configures Hermes to connect outbound to this Foresight MCP endpoint. It does not reuse the Vercel `GEMINI_API_KEY`; the operator chooses a local model, supplies a dedicated Gemini key in SoloHost, or supplies a custom provider key. No Pi wallet or payment credentials are requested. The hosted app does not call the local dashboard, so no inbound tunnel is required.
