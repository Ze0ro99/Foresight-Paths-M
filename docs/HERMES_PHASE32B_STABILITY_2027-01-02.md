# Hermes/SoloHost stability — phase32b (2027-01-02)

Local-only changes in `phase30b-work` (uncommitted). Nothing published,
installed, or redeployed on the owner's device; no volumes touched;
image stays pinned `nousresearch/hermes-agent:v0.23.6` (install-blocked
pending security review — no new install, no blind upgrade).

## Applied (phase31 proposals)
- Default provider `dmr` (local LLM) -> `gemini` (cloud) in
  `config_options.yml`, compose env default, and the embedded config
  generator fallback. DMR remains explicit opt-in only. Install now
  requires the owner's own Gemini key (free-tier quota) or a custom
  HTTPS provider; without a key the container fails closed instead of
  freezing a 4 GB host with local inference.
- Context 2048 -> 16384 for cloud providers (gemini/custom
  `context_length`, `HERMES_CONTEXT_LENGTH/SIZE`). The opt-in DMR branch
  is hard-capped at 2048 (`min(...,2048)`) and the DMR `models:`
  declaration keeps `context_size: 2048`, so local KV memory cannot grow.
- `agent.disabled_toolsets: [browser, terminal, code_execution, cronjob]`
  merged into the generated `config.yaml` (operator entries preserved).
  Key per Hermes toolsets reference; cronjob included because per-job
  toolset overrides can bypass disabled_toolsets. Inert on builds
  without toolset support — real-device proof still pending.
- Caps unchanged: Hermes 768M RAM / 0.75 CPU / 256 pids / no swap beyond
  cap; worker 256M / 0.5 CPU. On-demand = Stop the SoloHost app when
  idle (manual stop persists across reboot under `unless-stopped`);
  never `down -v` / volume prune.

## Atlantis
Resolved as Atlassian MCP. No Jira/Confluence in this project, so
nothing is installed or connected. Foresight state stays
`atlantis: "not_connected"`; SoloHost remote gateway still needs
`TUNNEL_URL` on the owner's device.

## Verified locally
- Official SoloHost validator (pinned pi-node/solohost e5bb52ed, hosted
  authoritative endpoint): `Result: OK` for both packages after edits.
  Proves package shape only, not device rendering/login/persistence.
- Node tests: solohost-hermes-package (incl. new phase32b test),
  phase26i, phase25d, compute-worker, phase30b readiness — 40/40 pass.
- Embedded config generator simulated: default -> gemini/16384 +
  disabled toolsets; DMR opt-in -> context capped 2048 + same disables.

## Owner gates (not done, not claimed)
1. Redeploy updated package in Pi Desktop -> SoloHost (paste compose +
   config_options) and enter own Gemini key; confirm dashboard login.
2. Pairing: Pi session + Premium -> one-time 30-min code + only
   `sb_publishable_` key in SoloHost -> restart -> fresh signed
   heartbeat (<=11 min) in Workbench; then clear the code.
3. Confirm on device that browser/terminal tools are actually absent
   in a Hermes session (v0.23.6 toolset support unproven on device).
4. `TUNNEL_URL` / remote gateway only if remote access is wanted;
   remote execution stays disabled regardless.
5. Any newer Hermes build tested on a separate device first.
