# Pi node + SmartContracts audit — 2027-01-01 (Phase 25E)

Read-only audit of `pi-node-docker` and `SmartContracts` (official repos and
the owner's forks) against Foresight Paths. Base: `main` 808f9069.
Companion code: `lib/pi-contract-readiness.mjs` (pure, fail-closed) and
`tests/phase25e-pi-contract-readiness.test.mjs`.

**No Docker, no node, no deployment, no signing, no payment was run for this
audit or this change. Zero cost. No data deleted.**

## Decisions

| Repository | Decision | Why |
|---|---|---|
| `PiCoreTeam/pi-node-docker` | **Defer — reference only** | Official but heavy; no benefit over public Horizon read-only access; the owner's 4 GB device is unfit; no LICENSE file found, so do not vendor code — official image/docs only if ever used. |
| `Ze0ro99/pi-node-docker` (fork) | **Reject for app use** | Diverged from upstream (own CI/dashboard commits), unaudited additions, same weight. At most a personal node experiment, never a Foresight dependency. |
| `PiNetwork/SmartContracts` | **Defer behind closed flag** | Official subscription contract is Soroban, **Testnet-only v1**, will be replaced before Mainnet (new address, re-register/resubscribe), external audit ongoing. Prepare readiness data and guard tests only. |
| `Ze0ro99/SmartContracts` (fork) | **Reject for app use** | Large unaudited extension surface (oracle quorum, economic settlement, …), LICENSE diverges from upstream, no proven benefit. Do not copy fork contracts into the app. |

## Evidence

- `Ze0ro99/pi-node-docker` head 201c45e5 (2026-11-09) vs
  `PiCoreTeam/pi-node-docker` head 911c0ca7 (2026-07-23, v1.0-p26.1.0,
  stellar-core 26.1.0 / horizon 26.0.0 / PostgreSQL 16 per README). No
  LICENSE file found in either.
- Official ports: host 31401→8000 Horizon, 31402 peer, 31403→1570 history
  archive. **Internal only, never expose publicly:** 5432 PostgreSQL,
  6060 Horizon admin, 11626 stellar-core HTTP.
- Node requirements (official Linux guidance): 4 vCPU, 4 GB RAM minimum
  **dedicated**, 150–300 GB disk. The owner's device has 4 GB RAM total, an
  HDD, and already freezes under Docker/Hermes/Pi Desktop. Running a full
  node for Foresight is rejected: it would starve the device and the app
  gains nothing — it already reads public Horizon/D1 read-only.
  `nodeSuitability(4)` in the companion module returns `unsuitable`.
- `Ze0ro99/SmartContracts` head 837bac65 (2026-11-18) vs
  `PiNetwork/SmartContracts` head 74c48c6d (2026-04-17, initial, only
  `contracts/subscription`). LICENSE present in both but with different
  SHAs (fork modified) — verify text before any copy; none is copied here.
- Official subscription contract: Soroban merchant pull-payment via
  allowance `transfer_from`, Testnet only, v1 replaced before Mainnet,
  external audit ongoing, max billing ~180 days. No Mainnet deployment
  claim exists, and none is made here.
- Foresight is already honest about this boundary:
  `lib/pi-protocol-readiness.mjs` keeps `sorobanTransactionBuilding: false`;
  guide/catalog are draft-only with Testnet/Mainnet execution disabled;
  Premium stays the one-time U2A pass (0.0001 Pi / 30 days, manual renewal).
  Native recurring billing stays disabled. A2U, x402, wallet signing, and
  Link Sentinel sale stay disabled.

## Flags (all closed)

`lib/pi-contract-readiness.mjs` exports frozen flags, every one `false`:

- `mainnetContractEnabled`
- `signingEnabled`
- `subscriptionV1MainnetAllowed`
- `testnetContractDeploymentEnabled`
- `selfHostedNodeRequired`
- `nativeRecurringBillingEnabled`

PFO/PFOs remain **internal in-app points only** — not Pi, not a blockchain
token, no on-chain settlement (`PFO_BOUNDARY`).

## Before any Testnet experiment

`TESTNET_READINESS_CHECKLIST` lists the gates (official Testnet address from
Pi docs, v1-replacement plan, audit status, dedicated Testnet-only wallet,
proven no-Mainnet-fallback, explicit owner approval). Every item starts
unsatisfied; satisfying one requires its own reviewed change. Nothing here
authorizes a contract deployment, signing, or a node.
