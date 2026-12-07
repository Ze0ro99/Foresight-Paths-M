# Pi Network alignment and compute-resource boundaries

Audit baseline: 2026-12-07. This document is an architecture contract for Foresight Paths, Hermes and future agent/contract execution.

## Non-negotiable distinction

Pi Mainnet is the identity, payment and verifiable-settlement layer for this product. Pi blockchain consensus and smart-contract execution are not a general-purpose GPU pool or an LLM inference API. A payment recorded on Pi does not prove that inference ran on Pi hardware.

Pi's official Node description says Nodes currently validate ledger state and submit transactions, while broader collective computation, storage and bandwidth are described as a future expansion. Pi's official RPC announcement described the RPC endpoint as Testnet-only at release, with Mainnet availability conditional on Testnet performance and reliability. Pi's developer platform provides Pioneer identity, app distribution and payment integration; these are real Pi-native resources, but they are not model-inference compute.

Official references:
- https://minepi.com/pi-node/
- https://minepi.com/blog/rpc-server/
- https://minepi.com/roadmap/
- https://minepi.com/pi-next/
- https://minepi.com/blog/dev-capabilities-documentation/

## Current implementation boundary

- Pi SDK / Pi Platform API: Pioneer authentication and verified U2A payment lifecycle.
- Pi Horizon: read-only Mainnet ledger and fee observations; not an execution scheduler.
- Supabase: application metadata, private ownership, quotas, receipts and audit records.
- Vercel: web/API hosting; not Pi-provided compute.
- Hermes on SoloHost: device-local agent runtime. Docker Model Runner uses the Pioneer device's CPU/GPU/RAM and incurs no per-token provider charge; it is not a Pi Node workload.
- Hosted cloud-agent execution remains disabled until a separately authenticated and bounded worker service exists.
- Catalogue entries and imported bundles are drafts/references; they are not running agents or deployed contracts.

## Resource policy for models and agents

1. Prefer local inference on an opted-in Pioneer device (Docker Model Runner or another explicitly configured local OpenAI-compatible runtime). No prompt or private workspace data should be sent to a cloud provider in this mode.
2. Keep the default model small for constrained devices. Offer larger models only as explicit choices; users must select according to available memory. Use an 8,192-token context baseline until device benchmarking justifies a larger value.
3. Cloud inference is optional and must be separately disclosed, quota-limited and user-configured. A free tier is not a permanent availability or zero-cost guarantee.
4. Use deterministic code for calculations, fee arithmetic, entitlement checks, policy enforcement and contract validation. Do not spend model tokens on tasks that can be handled deterministically.
5. Cache source data and reusable model outputs with freshness and provenance metadata. Do not cache private user data across owners.
6. Bound every agent task by timeout, maximum tool calls, input/output size, resource quota, cancellation and idempotency key.
7. Record actual device/runtime, model identifier, prompt/output token counts when available, wall time, and measured compute evidence. Never infer compute from a heartbeat or user-submitted counter.
8. Only independently verified, unique work segments can qualify for future PFO accounting. Heartbeats are liveness only. Rewards stay disabled until an independent attestation provider, abuse controls, transactional settlement and owner-approved reward policy are live.

## Pi-native integration policy

- Authenticate Pioneers through the official Pi Platform API; derive UID server-side.
- Charge for app services only through a verified Pi payment lifecycle: server-side approval, Pioneer signature, completion, read-back, exact destination/amount/network checks, and idempotent ledger reconciliation.
- Use Pi smart contracts only for deterministic state transitions, escrow/entitlements/marketplace settlement where the relevant Pi Mainnet contract capability and RPC are officially available and independently tested.
- Keep model inference off-chain. A future compute marketplace may use Pi for orders, escrow and settlement, while the opted-in worker performs inference on its own hardware. That is Pi-connected distributed compute, not computation performed by blockchain consensus.
- Never submit LLM prompts, model weights, arbitrary agent loops or large artifacts to a smart contract.
- Do not advertise Pi Node hardware as available compute until Pi publishes and enables an official opt-in compute/storage/bandwidth protocol with discoverable worker registration, task dispatch, attestation, pricing and dispute handling.

## Release gates before distributed compute

1. Official Pi compute-resource API/protocol is publicly documented and available on the target network.
2. Worker enrollment is opt-in, authenticated and bound to a verified Pioneer/device identity.
3. A scheduler can dispatch bounded jobs and validate model/runtime compatibility and available resources.
4. Independent attestation binds task ID, worker identity, model digest, input/output digests, resource measurements and unique work-segment ID.
5. Worker sandboxing prevents arbitrary host access, secret exfiltration and cross-user data access.
6. Payment/escrow settlement is tested on the appropriate Pi network; Mainnet settlement remains disabled until official support and owner approval.
7. Reproducible benchmarks, fault handling, abuse controls, cancellation and dispute resolution pass CI and a controlled pilot.

Until all gates pass, the product must label Hermes as local device compute, cloud model calls as external provider inference, and Pi as the identity/payment/settlement network.
