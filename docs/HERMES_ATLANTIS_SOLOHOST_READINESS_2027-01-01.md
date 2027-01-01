# Hermes / Atlantis / AI agent / SoloHost readiness — 2027-01-01 (phase 30b)

Base: main `f2ad3dd` (#584). Scope: audit the current link and close the
largest safe gap in code. Nothing was installed, published, or connected;
remote execution stays disabled; no A2U/x402/Link Sentinel sale, signing,
or Mainnet payment is involved. Zero cost.

## Audit of what exists

| Surface | Verified in code | Honest state |
|---|---|---|
| Hermes portal `/portals/hermes` | Renders the full agent workbench; pairing was buried under reward counters with a raw English device status | Fixed in this phase (below) |
| Pairing / heartbeat | Premium-gated workbench actions (`hermes_pairing_code_create`, `hermes_rewards_status`, `hermes_device_revoke`); single-use 30-minute codes stored as SHA-256; Ed25519 device key stays in the local volume; signed heartbeat every 300s, zero compute units, no rewards | Works as designed; proof of a live device still needs the owner's Pi session + code on his device |
| `/api/hermes/status` | Owner-scoped, read-only, returns liveness only, `remoteExecution: false` | Now also returns `readinessState`, `pairedDeviceCount`, `live`, `nextAction`, `atlantis: "not_connected"`, MCP tool count |
| MCP read-only | 9 tools, all `readOnlyHint: true`, `destructiveHint: false`; public, no pairing or login | Available now |
| In-app AI agent | Saved agents, user-triggered read-only simulations; hosted arbitrary execution returns 503 `not_ready` | Available now as simulation only |
| SoloHost packages | `solohost/hermes` (768MiB/0.75 CPU, loopback 19119) and `solohost/foresight-compute-worker` (256MiB/0.5 CPU, loopback 19219); contract tests + official validator in CI | Package definitions only — not published/listed on SoloHost/Discover |
| Hermes image | Pinned `nousresearch/hermes-agent:v0.23.6` | Under published vulnerabilities: do not install, do not blindly upgrade. A newer build (owner context: v1.1.2) is tested on a separate device first |
| Atlantis | No code, route, or connection in this repository. Owner reports Atlantis/Hermes/AI tool live inside SoloHost in Pi Desktop | **Not connected to Foresight.** SoloHost remote gateway is not installed/verified and requires `TUNNEL_URL` on the owner's device |
| Hermes-hosting / pi-node-docker | Rejected in phase 25d audit (no license / not useful) | Not used; no installer added |

## Gap closed in this phase

The user could not tell what works now, what needs their device, and what
is not connected. Now:

- `lib/hermes-readiness.mjs` — one pure, fail-closed readiness model:
  `signed_out / checking / unavailable / unpaired / waiting_heartbeat /
  live / stale`. A failed status check is `unavailable`, never
  `unpaired`; paired (device record) is distinct from live (fresh signed
  heartbeat ≤ 11 minutes); stale/future heartbeats fail closed with a
  "check the device first" next action instead of blind re-pairing.
- `components/HermesReadinessPanel.tsx` — plain-language (Arabic/English)
  state banner + next action, "works now" cards (read-only MCP, in-app
  AI simulation), honest package/Atlantis cards with resource caps and
  the `TUNNEL_URL`/remote-gateway gate, and the exact six pairing steps
  (Pi sign-in + Premium → one-time 30-minute code, max 3 devices →
  enter code + `sb_publishable_` key only in SoloHost, never secret /
  `service_role` / wallet passphrase → restart package → wait for
  heartbeat → clear the code).
- Clock-skew bug fixed in `lib/obsidian/hermes-liveness.mjs`: the
  allowance compared milliseconds against `60` (60ms) instead of 60s, so
  a heartbeat 30s ahead of the server clock read as stale. Boundary is
  now 60s in both helpers and covered by tests.
- Device list no longer prints the raw `active`/`revoked` status string.

## Owner-only gates (not done, not claimed)

1. Pi Browser session + active Premium on the owner's account to create
   a pairing code.
2. Entering the code in Pi Desktop → SoloHost → Hermes settings on his
   device, restarting the package, and confirming a fresh heartbeat.
3. Pi Desktop / SoloHost remote gateway installation and `TUNNEL_URL`
   setup if Atlantis remote access is ever wanted — a personal device
   step; this phase does not enable remote execution.
4. Testing any newer Hermes build (owner context: v1.1.2) on a separate
   device before touching the pinned v0.23.6 package, which stays
   install-blocked pending that security review.
5. Publishing either SoloHost package (owner copy-paste in Pi Desktop)
   plus a real-device lifecycle test.

## Validation

- `tests/phase30b-hermes-atlantis-readiness.test.mjs` covers the state
  machine, clock-skew boundary, capability honesty (Atlantis
  `not_connected`, every `remoteExecution: false`), and panel copy.
- Official SoloHost validator (pinned `pi-node/solohost` commit from CI)
  re-run against both packages on 2027-01-01 without installing
  anything: `Result: OK` for both `solohost/hermes` and
  `solohost/foresight-compute-worker`. Validator OK proves package shape only — not that
  an app renders, logs in, or persists on a real device.
