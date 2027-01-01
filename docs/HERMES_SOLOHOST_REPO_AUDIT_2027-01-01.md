# Hermes / SoloHost repository audit — 2027-01-01 (phase 25d)

Scope, per the owner's instruction: only repositories/tools that actually
serve Foresight Paths. Read-only code/document review — nothing was forked,
no Docker image was pulled or run, and no repository was executed.
Foresight Paths main audited at `808f9069`.

## Decision table

| Repository | What it is | Usefulness for Foresight | Security / license / freshness | Decision |
|---|---|---|---|---|
| `Ze0ro99/Hermes-hosting` @ `a738513a` | Owner's foundation portal (Next.js, 3-line page) plus a Windows "home agent" PowerShell pair driven by GitHub issues | Low: duplicates the pairing/heartbeat Foresight already ships (`solohost/hermes` + Premium-gated workbench pairing, Ed25519, zero-compute heartbeats). Its one extra capability — remotely restarting a Hermes WebUI container and inventorying backups/logs over a GitHub-issue command channel — widens the host shell/Docker surface Foresight deliberately keeps read-only | No `LICENSE` file (all rights reserved by default — cannot vendor); no `package-lock.json`, so dependency/vulnerability state is not reproducible; exact-pinned deps (next 15.5.29, react 19.3.1) but unauditable without a lockfile; remote agent is allowlisted and fail-closed (owner-only issues, protocol/device/expiry checks, DPAPI token, local Docker contexts only, arbitrary shell permanently blocked) yet installs a hidden scheduled task with `-ExecutionPolicy Bypass` and a GitHub token on the host; last commit 2026-12-22 | **Reject for integration.** Do not copy code in (no license), do not run its agent alongside Foresight pairing. Revisit only if it gains a license + lockfile and a capability Foresight lacks |
| `pi-node/solohost` @ `e5bb52ed` | Official Pi SoloHost package skill + contract (`skills/solohost-package/references/contract.md`, v0) + hosted validator | High: it is the authoritative rule set both Foresight packages must satisfy to install and render in Pi Desktop | MIT license; maintained by Pi team accounts (`@minepi.com` committers), last commit 2026-10-27; validator is public, no token, free | **Use as the contract.** Pin reviews to a commit (this audit: `e5bb52ed`); re-fetch the contract before any future package change, as the skill itself instructs |
| `Ze0ro99` SoloHost fork | Searched all 33 public `Ze0ro99` repositories (2027-01-01) | — | No SoloHost/pi-node fork exists under the account; the only Hermes-related repository is `Hermes-hosting` above | **Nothing to use.** Recorded so the absence is evidence, not an assumption |
| `nousresearch/hermes-agent:v0.23.6` (image referenced by `solohost/hermes`) | Upstream Hermes runtime image, version-pinned | Already the runtime; owner device runs this version | Pinned tag (not `:latest`); the official SoloHost Hermes example now references a newer `v2026.8.31` two-service layout (agent + separate WebUI). Upgrading blind could break the dashboard entrypoint, DMR wiring and the 768 MiB low-memory profile on a 4 GB host | **Keep pinned.** Upgrade only as its own change with a disposable Pi Desktop install test (login, model select, persistence, restart, uninstall) |
| `node` official image (worker runtime) | Runtime for `solohost/foresight-compute-worker` | Already the runtime | Was floating on `node:24-alpine` (mutable major tag) | **Pin** to `node:24.24.0-alpine3.25` (tag verified on Docker Hub 2027-01-01); bump deliberately, it will not self-update |

## Findings against the official contract

Both packages passed the authoritative hosted validator
(`POST /api/apps/validate`, staging host from the official skill) before
and after this change: `Result: OK`. The validator is necessary but not
sufficient — the contract's install checklist covers rules it does not
enforce, and that is where the real defects were:

1. **Compute worker had no `pi.ui.primary: "true"` label.** Pi Desktop
   finds the UI service only through that label; without it the app tab
   renders blank ("Bound to"/"Serving on" empty) even though validation
   passes. Fixed: label added to the single service (its loopback port
   `127.0.0.1:19219:9219` was already correct).
2. **Compute worker image floated** on `node:24-alpine`. Fixed: pinned
   `node:24.24.0-alpine3.25`.
3. **Compute worker had no healthcheck**, so Desktop could open the tab
   before the worker listened. Fixed: `node -e fetch(127.0.0.1:9219/health)`
   healthcheck (no extra packages; the worker already serves `/health`
   without credentials and exposes no secrets there).
4. **Hermes compose used colons inside `${VAR:-default}`** for
   `HERMES_DMR_MODEL` (`ai/smollm2:360M-Q4_K_M`), `FORESIGHT_MCP_URL` and
   `FORESIGHT_HERMES_API_URL` (`https://…`). The contract warns SoloHost's
   variable parser mis-reads colon defaults and can report the variable
   undeclared at install. Fixed: plain `${VAR}` references; the defaults
   already live in `config_options.yml` (hidden/select field defaults),
   which is the contract's prescribed shape. The current validator
   accepted the old form, so this removes a documented install-time trap
   rather than a reproduced validator failure — stated plainly.
5. Already correct and left alone: exactly one loopback port per package,
   no `build:`/`privileged`/`cap_add`/`security_opt`/`devices`/host
   networking, named volumes only (no bind mounts, no `external:`/custom
   `name:`), every `${VAR}` declared as a field or `fixed_values` entry,
   `preserve_if_blank: true` on every password field, no
   `placeholder`/`min`/`max`, string defaults, DMR `models:` wiring with
   a literal `context_size: 2048`, resource caps (Hermes 768 MiB/0.75 CPU,
   worker 256 MiB/0.5 CPU) sized for a 4 GB host.

`tests/phase25d-solohost-contract.test.mjs` now enforces the checklist
rules above for both packages so they cannot silently regress.

## Honest status (no unproven claims)

- Neither package is published or listed on SoloHost/Discover, and this
  audit does not change that. They are installable package definitions in
  this repository; publishing is the owner's copy-paste action in Pi
  Desktop, followed by a real-device lifecycle test.
- Validator `Result: OK` proves the two files are well-formed, not that
  the app renders, logs in, or persists on a real device. That proof
  still requires the owner's Pi Desktop (Hermes pairing heartbeat remains
  owner-gated; remote execution stays disabled; Hermes is read-only
  against Foresight's public MCP).
- No A2U, x402 settlement, wallet signing/transfers, Link Sentinel sale,
  or Mainnet payment is involved in either package. Zero cost: the
  validator and both images are free; the optional Gemini/custom provider
  keys are the operator's own and are never required (local DMR default).
