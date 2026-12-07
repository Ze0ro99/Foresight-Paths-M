# Hermes local compute pilot — public readiness (7 December 2026)

## Release status

**Status: the community invitation has been published for a controlled installation/usability pilot. This is not a public SoloHost Discover launch or an operating distributed-compute network.**

The full CI run [#864](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700220065) for PR #117 completed successfully, including lint, unit tests, dependency audit, TypeScript, Supabase Edge Function checks, the Next.js production build, and the **authoritative SoloHost hosted validator**. The exact Hermes Compose and install-form files were independently revalidated by CI [#868](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700815120) and [#869](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700982474).

The validator confirms the package contract; it does not prove that the image is pullable on every device or that the real Pi Desktop UI works. The remaining release gate is a clean Pi Desktop/SoloHost lifecycle test: install, open the embedded dashboard, authenticate, run the selected provider, verify Foresight's read-only MCP tools, restart and confirm persistent workspace data, then update and uninstall/reinstall.

The canonical Foresight web app is live on Vercel Production at [foresight-paths-mainnet.vercel.app](https://foresight-paths-mainnet.vercel.app). The latest observed Production deployment is `dpl_3k6xpTRkBar5WJCgQFfRVVYvGR21`, state `READY`, for application commit `d7ea668f169ef1a8c47846c660c2aed24ff82f32591b9bc74c64d37ca824d84b` (7 December 2026 UTC).

## What this pilot does

This package runs the official Hermes Agent runtime **on the installer's own Pi Desktop device**. It provides a password-protected local dashboard, a persistent workspace, and a choice of:
- Docker Model Runner for local model inference on the user's device (requires Docker Model Runner and enough local CPU/RAM/GPU resources).
- The user's own Google Gemini API key.
- The user's own HTTPS OpenAI-compatible provider and API key.

Hermes connects outbound to Foresight Paths through the deployed public, read-only MCP endpoint:
`https://foresight-paths-mainnet.vercel.app/api/mcp`

The endpoint currently exposes exactly eight read-only tools for public news, hazards, risk/source information, scenario snapshots, fee previews, approved read-only templates, and draft catalogue metadata. The smoke runner proposed in the current GitHub change is designed to verify protocol initialization, ping, the eight-tool allowlist, and one source-status read. It does not write to Foresight, register a device, run hosted agents, approve a payment, sign a wallet transaction, or deploy a contract.

**Local compute is not pooled compute.** A device uses its own resources while its Hermes runtime and model are running. This package does not share idle CPU/GPU with a central scheduler, does not promise 24/7 background workloads, and does not submit independently verified compute receipts to Foresight. Installing it is not yet a contribution to a shared distributed-compute network.

## The actual Hermes SoloHost package

Use these repository files:
- [Hermes Compose file](../solohost/hermes/docker-compose.yml)
- [Hermes install form](../solohost/hermes/config_options.yml)
- [Hermes package README](../solohost/hermes/README.md)

The Compose file uses the versioned upstream image `nousresearch/hermes-agent:v0.23.6`, a loopback-only dashboard mapping `127.0.0.1:19119:9119`, persistent named volumes, and the required `pi.ui.primary: "true"` label. Hermes Agent v0.23.6 is an upstream stable release dated 1 December 2026: [official release](https://github.com/NousResearch/hermes-agent/releases/tag/v0.23.6).

Do not expose the local dashboard port to the public internet or place it behind an unauthenticated tunnel. Never enter Pi wallet seeds, signing keys, Pi Server API keys, Supabase service/secret keys, Vercel tokens, or browser session secrets into Hermes.

### Installation validation procedure

1. In Pi Desktop, open SoloHost and create a package draft.
2. Paste the exact Compose file and install form linked above. Do not substitute the separate Foresight web-app Compose file.
3. Choose one model provider. Set a unique strong dashboard password. Supply a provider API key only inside the local SoloHost form if that provider requires one.
4. Confirm that SoloHost's authoritative hosted validator reports **Result: OK** for the exact two files.
5. On a disposable Pi Desktop profile, install the package; open the embedded local dashboard; sign in; confirm the selected model responds; initialize the Foresight MCP connection and call only the read-only tools.
6. Create a harmless test file in `/workspace`, restart the container, and verify the file persists. Then test update and clean uninstall/reinstall.
7. Record the Pi Desktop/SoloHost version, provider choice, device resource profile, test result, and sanitized error messages. Never include credentials, tokens, wallet details, or private user information in the report.

### What is and is not available today

| Capability | Verified state |
|---|---|
| Hermes local package files | Present in the repository; static checks passed |
| Upstream Hermes image version | Versioned stable release tag v0.23.6 |
| Official SoloHost hosted validator | **Pass** — exact current Compose and install form passed CI [#869](https://github.com/Ze0ro99/Foresight-Paths-M/actions/runs/47700982474) |
| Vercel Production MCP endpoint | Deployed; automated smoke workflow is included in the current GitHub PR and has not yet completed a production run |
| Real Pi Desktop install/lifecycle test | Not yet verified |
| Hermes device enrollment or pairing | Not implemented; MCP connection alone does not register a device |
| Hosted cloud-agent execution | Disabled; `POST /api/cloud-agent/run` returns HTTP 503 `not_ready` |
| Catalogue | 30,000 draft templates, not 30,000 active agents |
| Registered Hermes devices | 0 at the 7 December 2026 audit |
| Runtime receipts / independent attestations | 0 / 0 at the 7 December 2026 audit |
| Hermes reward ledger entries | 0 at the 7 December 2026 audit |
| Reward program | Disabled; policy row says `program_enabled=false` and has no approval metadata |
| Public marketplace listings | 0 at the 7 December 2026 audit |

The counts above are an audit snapshot, not a promise that those values will remain unchanged.

## Why compute rewards are not enabled

The Supabase reward policy is currently disabled and has no approval record. The runtime-device, receipt, attestation, entitlement, and reward-ledger tables currently contain no registered devices or verified work. The receipt/settlement RPCs are restricted to `service_role`; anonymous and authenticated client roles cannot execute them.

A user-generated log, heartbeat, self-reported runtime duration, or generated file is not independent proof of useful compute. Do not promise PFOs, Pi, cash, subscription credits, or any other reward for installation, uptime, model calls, or pilot participation. **PFOs are internal app accounting units, not Pi cryptocurrency.**

Any future shared-compute release needs, at minimum:
- Device registration bound to a server-verified Pi identity, with revocation and device limits.
- A sandboxed, allowlisted task runner with CPU/RAM/time/output/network budgets and cancellation.
- Per-task challenge/nonce and replay protection, idempotency keys, signed receipts, and independent attestation of accepted work.
- Abuse controls, rate limits, monitoring, audit trails, and a tested failure/retry/reconciliation process.
- An approved reward policy, published eligibility/limits, and a reviewed PFO ledger settlement path.
- Independent security review and exact-head CI/production release evidence.

Until those gates exist, keep hosted agent execution and rewards disabled. Do not bypass the `503 not_ready` route to make the UI appear active.

## Public communication rules

Community posts may invite a **small group to validate local installation and usability**. State plainly that the Pi Desktop lifecycle test and public SoloHost Discover listing remain pending. Do not describe the app as a public Discover release until listing and device validation are confirmed.

Never claim:
- a 24/7 distributed compute network is online;
- 30,000 agents are running;
- user devices have registered as compute nodes;
- compute tasks are being scheduled or accepted by Foresight;
- PFO rewards or Pi payouts are available;
- generated agents or contracts automatically execute, sign, or deploy.

The Arabic community pilot instructions remain in [HERMES_COMMUNITY_PILOT_AR.md](./HERMES_COMMUNITY_PILOT_AR.md). This readiness page takes precedence for current release gates.
