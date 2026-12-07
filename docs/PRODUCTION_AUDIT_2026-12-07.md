# Production and Runtime Audit — 7 December 2026

Audit scope: the merged Mainnet release at `6d1b29ed0c69a51e640a4e39c27052b72182b07012bc553ddfd84626231e61be`.

This is an evidence snapshot, not a claim that every external provider, Pi Browser flow, local device, or payment path has been exercised end to end.

## Release and hosting

- PR #151 is merged into `main`: https://github.com/Ze0ro99/Foresight-Paths-M/pull/151
- Mainnet CI #1006 completed successfully: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47911419179
- Vercel prebuilt staged deployment #831 completed successfully: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47911680918
- Production deployment `dpl_CNFwApXhgeDzBTNJfgja5McPt23X` is `READY`, targets the exact merge commit above, and has the canonical alias `https://foresight-paths-mainnet.vercel.app`.
- Vercel's project-domain record reports the canonical domain as verified. Its current deployment alias list includes the canonical hostname.
- The Vercel runtime-error summary returned no runtime errors in its selected 24-hour window. The Hobby-plan runtime-log query could not return the requested one-hour window because the retention window was exceeded; that query failure is not evidence that no request logs exist.
- The deployed Vercel file tree includes `out/api/mcp` and `out/portals/command-center`. The MCP entry is present in the production deployment output, but file presence alone does not prove a live protocol exchange.

## MCP production boundary

The deployed source defines a stateless Streamable HTTP POST endpoint at `/api/mcp`. It advertises exactly eight read-only tools:

- `get_global_news`
- `get_active_hazards`
- `get_risk_assessments`
- `get_scenario_forecasts`
- `get_source_status`
- `get_pi_mainnet_fee_quote`
- `get_agent_catalog_drafts`
- `get_read_only_agent_templates`

The route reads public Supabase datasets using the publishable key, limits request bodies, rate-limits tool calls, and explicitly states that payments, signing, transfers, agent execution, and contract deployment are not available through MCP.

**Live smoke status in this audit: not independently confirmed.** The repository contains a scheduled, secretless smoke workflow and `npm run smoke:mcp`; the script negotiates the MCP protocol, pings the server, checks the exact eight-tool allowlist and read-only annotations, then calls `get_source_status`. In this execution session, direct POST verification could not complete because the network resolver returned a DNS resolution error. No successful current scheduled-run record was obtained through the available GitHub read interface. Do not report the live MCP smoke as passing until that workflow or an equivalent external POST test reports success.

Workflow definition: `.github/workflows/hermes-mcp-production-smoke.yml`.

## Supabase health and source freshness

- Project `zbnhrfndkonltgvwsiev` reports `ACTIVE_HEALTHY` (PostgreSQL 17.12).
- Supabase security, performance, and health checks completed with `issues=[]` for the warning-severity query.
- All five deployed Edge Functions are active: `news-refresh` v5, `hazard-refresh` v4, `cisa-kev-refresh` v1, `agent-workbench` v11, and `hermes-runtime` v1.
- Recent source-registry reads show successful refreshes for BBC News RSS, CISA KEV, NASA EONET, USGS earthquakes, WHO Disease Outbreak News, and NASA/JPL CNEOS.
- Two provider limitations were visible at audit time: GDELT DOC had no recorded successful refresh and its latest error was `GDELT_TimeoutError`; GDACS had a recent successful refresh followed by a timeout. These are source availability/freshness limitations, not reasons to fabricate replacement records.
- The last-24-hour Edge Function request-log aggregate contained 974 HTTP 200 responses and three HTTP 503 responses across the queried function endpoints. The 503s were two `news-refresh` calls and one `cisa-kev-refresh` call; later source-registry successes indicate recovery for those refresh paths. Continue monitoring provider timeouts.

## Hermes device and reward safety

The live policy row reports:

- `program_enabled=false`
- `pfo_per_compute_unit=1`
- `max_receipts_per_device_daily=50`
- `max_compute_units_per_device_daily=1000`
- `minimum_tasks_for_three_months=100`
- `subscription_months=3`

Live row counts at audit time were zero for:

- `hermes_runtime_devices`
- `hermes_runtime_receipts`
- `hermes_runtime_attestations`
- `hermes_reward_ledger`
- `hermes_device_pairing_codes`
- `pi_economy_reward_approvals`

The pairing, heartbeat, receipt, settlement, and approved-reward database functions are executable by `service_role` and PostgreSQL only; `anon` and `authenticated` execution privileges are false. RLS is enabled on the inspected pairing/device/receipt/reward tables. The attestation and approval tables have no client-facing policies in the inspected policy list.

The deployed `hermes-runtime` function supports one-time code pairing and signed liveness heartbeats. Heartbeats are explicitly non-rewardable and contribute zero compute units. The settlement function blocks when the reward policy is disabled and requires an independently verified external attestation before any PFO credit.

**Do not enable rewards or represent Hermes as a live distributed-compute network from this state.** There are no registered devices, accepted work receipts, independent attestations, or reward ledger entries. The current package is a local runtime pilot, not pooled compute.

## Owner-side and device-side gates not completed by this audit

1. In Pi Developer Portal, confirm the existing registered Mainnet app uses `https://foresight-paths-mainnet.vercel.app`. Do not create a duplicate app.
2. Compare the deployed root `/validation-key.txt` response with the private validation key issued in the existing Portal. CI confirmed route availability in the deployment smoke flow, not equality with the owner's Portal value.
3. Open the app in Pi Browser and test native Pi sign-in, sign-out, mobile layout, Arabic RTL, Command Center interactions, and Canvas/Markdown exports.
4. On a disposable Pi Desktop profile, validate the exact Hermes SoloHost package lifecycle: install, local dashboard authentication, provider response, Foresight MCP connection, workspace persistence after restart, uninstall, and reinstall. Prior package-validator CI does not replace this real device test.
5. Obtain a green current live MCP smoke run before describing the production MCP exchange as verified.

The Pi Browser and SoloHost steps require the owner's Pi account/device and cannot be completed from this server-side audit session.

## Explicitly unchanged boundaries

- Hosted arbitrary cloud-agent execution remains fail-closed; the cloud-agent route is not an enabled general execution service.
- Hermes rewards remain disabled until independent attestation, abuse controls, owner approval, and a reviewed settlement path are operational.
- The 30,000 catalogue entries are draft blueprints, not 30,000 running agents.
- PFO/PFOs are internal application accounting units, not Pi cryptocurrency. Do not imply a Pi wallet balance or cash redemption.
- The Cloudflare backup Worker is not the canonical Pi app URL and its payment flags are disabled; it is not a payment-ready failover.
- Package version remains `2.0.13`; this audit does not create a new release or tag.

## Evidence links

- PR #151: https://github.com/Ze0ro99/Foresight-Paths-M/pull/151
- Mainnet CI #1006: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47911419179
- Vercel deployment workflow #831: https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47911680918
- Production app: https://foresight-paths-mainnet.vercel.app
- Command Center: https://foresight-paths-mainnet.vercel.app/portals/command-center
- Hermes pilot readiness: https://github.com/Ze0ro99/Foresight-Paths-M/blob/main/docs/HERMES_PUBLIC_PILOT_READINESS_AR.md
