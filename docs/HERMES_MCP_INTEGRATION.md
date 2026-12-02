# Foresight Paths Mainnet — Hermes MCP integration

Foresight Paths exposes a stateless, read-only MCP endpoint for Hermes and other compatible MCP clients:

`https://foresight-paths-mainnet.vercel.app/api/mcp`

## Hermes configuration

Add this entry to Hermes `~/.hermes/config.yaml` (or let the SoloHost package add it):

```yaml
mcp_servers:
  foresight_paths:
    url: "https://foresight-paths-mainnet.vercel.app/api/mcp"
    timeout: 30
    connect_timeout: 15
    tools:
      resources: false
      prompts: false
```

## Exposed read-only tools

- `get_global_news` — recent public news, source metadata, and evidence class
- `get_active_hazards` — active public hazard records and coordinates
- `get_risk_assessments` — public assessment summaries and confidence labels
- `get_scenario_forecasts` — published scenario snapshots with horizon, impact, and evidence labels
- `get_source_status` — enabled source registry and refresh status
- `get_read_only_agent_templates` — approved Mainnet read-only agent templates

The endpoint reads only through the Supabase publishable key and public RLS-protected tables. At the time this integration was prepared, the public `scenario_snapshots` and `risk_assessments` tables contained no published rows, so their tools may return empty results until the app saves reviewed forecasts. It also applies a best-effort per-instance limit of 60 tool calls per minute per client IP, caps each query at 30 records, truncates long text fields, and times out Supabase requests. It never accepts a table name, URL, SQL fragment, service-role credential, or arbitrary query from the caller.

It does not create or execute agents, deploy contracts, start subscriptions, approve payments, sign transactions, transfer Pi, or perform x402 settlement. Risk scores and forecasts remain explicitly provisional; returned records include provenance fields where available.

## Operational boundary

The Hermes runtime is separate from the Vercel web application. The MCP endpoint is a public data connector, not an execution bridge. Any future write-capable tools must be added separately with Pi identity verification, per-user authorization, explicit confirmation, rate limits, and audit records.


## SoloHost package

The companion package is in `solohost/hermes-agent/`:

- `docker-compose.yml` — pinned Hermes Agent and Hermes WebUI containers, loopback-only UI, persistent named volumes
- `config_options.yml` — install form for a local WebUI password and a dedicated Gemini API key
- `README.md` — install and safety notes

The package configures Hermes to connect to this Foresight MCP endpoint. It does not reuse the Vercel `GEMINI_API_KEY`; the operator supplies a dedicated key in SoloHost. No Pi wallet or payment credentials are requested.
