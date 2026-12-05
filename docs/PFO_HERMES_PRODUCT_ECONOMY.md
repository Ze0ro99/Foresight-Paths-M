# PFO & Hermes — Product Economy and Runtime Guide

## Product at a glance

Foresight Paths Observatory is a Pi Network-oriented application and developer workspace combining source-attributed global intelligence, geospatial awareness, evidence analysis, project inspection, reviewed agent templates, and a growing internal agent/asset marketplace. Production web app: https://foresight-paths-mainnet.vercel.app . Repository: https://github.com/Ze0ro99/Foresight-Paths-M .

The product aims to help users discover information, assess ideas, prepare agent specifications and contract drafts, and eventually acquire, build, rent, and trade digital work assets in a Pi-connected ecosystem. Generated code and contract drafts remain review-first; the app does not silently deploy code or execute arbitrary target websites.

## PFO is the internal utility unit — not Pi

PFO/PFOs are an internal application economy unit and must not be described as Pi cryptocurrency, a Pi Mainnet token, a stablecoin, or a free reward token.

The intended user journey:
1. User acquires PFOs through the app's purchase flow using Pi, subject to approved Pi payment integration and actual end-to-end verification.
2. Purchased PFO balance is recorded in the application's internal ledger.
3. User converts/allocates PFO balance to PFOs for internal use, including building agents, enabling agent capabilities, accessing compute/workflow features, and using marketplace services.
4. PFOs are consumed or accounted for by product rules, rather than being represented as a Pi wallet balance.
5. Any future PiDEX-related tokenization/mint commitment is a separate future milestone. It must follow the published rules and be implemented only when the PiDEX feature is actually available and verified.
6. Future PFO withdrawal/redemption is intended to be sourced from realized platform earnings—such as agent sales, agent rentals, smart-contract services, and subscriptions—not guaranteed by a fixed exchange rate, unconditional cash value, or promised yield.

Do not claim Pi purchase, on-chain mint, PiDEX listing, redemption, or cash-out is currently live unless the respective release gate has been completed and tested. The existing Mainnet Pi payment path is identity/readiness work and remains fail-closed pending app-wallet/U2A approval and a real Pi Browser transaction test.

## Hermes runtime and fair rewards

Hermes is intended to provide an efficient, long-running runtime/workflow layer. To keep services light and active around the clock:
- Heartbeats are liveness/health signals. They refresh device last-seen status but do not count as compute receipts, consume task receipt quota, consume compute units, or earn PFO.
- Task progress and task completion are separate auditable events. Only unique, independently verified compute/work segments can qualify for PFO accounting.
- A task completion flag is accepted only from a trusted external attestation provider; client self-reports and device signatures alone cannot authorize rewards.
- Idempotency keys, evidence digests, task IDs, unique work-segment IDs, daily abuse limits, and server-side verification protect against replay and duplicate awards.
- The configured 50 daily receipts and 1,000 compute units/device/day are safety limits for task/work receipts, not an uptime timer or heartbeat quota. If product load requires it, limits should be tuned from measured usage and abuse evidence; do not simply remove rate protection.
- Automatic reward settlement should occur only after the user opts into the runtime, the task is completed or a unique partial segment is verified, an approved attestor signs the evidence, and the reward policy is enabled with an owner approval recorded. Settlement must be transactional and idempotent.
- A heartbeat never enters the reward settlement function. It should not create a reward-ledger row.

Current backend gate: reward policy remains disabled until trusted external attestation integration and owner approval exist. This repository change separates heartbeat liveness from work quotas; it does not turn on PFO issuance.

## New marketplace and developer value

The long-term marketplace design opens product paths beyond a conventional app:
- Agent templates and generated specifications can be reviewed, improved, customized, and packaged as reusable digital services.
- Eligible user-owned saved agents can be offered for sale or rental under explicit creator-rights consent and platform rules.
- Agent capabilities can be metered and priced in internal PFO utility units.
- Developers and businesses can prepare service agents, workflow assistants, data analysis tools, customer support agents, and contract automation prototypes without starting each project from scratch.
- Marketplace activity can create circulation: buyers spend PFO for utility; creators earn platform-accounted value from sales/rentals; users may pay for subscriptions or compute; revenue may fund future approved redemption mechanisms.
- Smart-contract templates are drafts until deployed, verified, owned, and security-reviewed. A draft is not a tradable live contract.

## Why users and companies may join

For users: discover insights, test ideas, use reusable agents, and get a clear path from app features to practical digital services.

For developers: reduce repetitive scaffolding, explore reusable agent/contract patterns, and reach potential customers through a Pi-oriented audience and marketplace.

For companies: prototype internal workflows and customer-facing automation, evaluate agent offerings, and potentially rent or buy eligible digital assets rather than staffing every automation project from scratch. Enterprise adoption still depends on security review, data protection, uptime, support, and real-world validation.

For creators: package work into reusable products and monetize through actual sales, rentals, and subscriptions, subject to rights, platform rules, and payment availability.

## Network alignment and protection

- Pi SDK sign-in and Pi Mainnet identity configuration are separate from PFO accounting.
- Never represent PFO balances as Pi balances or use Pi branding to imply endorsement.
- Pi payments require the official app wallet, U2A approval, server-side verification, idempotent payment records, reconciliation, and end-to-end Pi Browser testing.
- No secrets, wallet seed phrases, private keys, or server API keys belong in client code, README examples, logs, or public repositories.
- Do not issue PFO for fabricated tasks, self-asserted compute, repeated receipts, heartbeats, or unverified code execution.
- Future token minting and redemption require explicit legal, economic, technical, and PiDEX readiness review; no fixed price or guaranteed yield is implied.
- Smart contracts require audit, deployment evidence, and clear owner rights before they can be listed as live marketplace assets.

## Current state / release gates

- The production web app is deployed at the canonical Vercel URL. Owner reports it is already accessible in Pi Browser on the registered domain; this repository does not substitute for a manual SDK/payment transaction test.
- PFO/Hermes schema and reward ledger exist, but automatic reward issuance is gated off.
- This change makes heartbeat receipts liveness-only and separates them from task receipt quota and reward ledger.
- Pi purchase/payment, PiDEX minting, future earnings-funded withdrawal, and real deployed smart-contract marketplace functions are staged concepts and must not be marketed as active before testing and release approval.

## Public links

- App: https://foresight-paths-mainnet.vercel.app
- GitHub: https://github.com/Ze0ro99/Foresight-Paths-M
- Pi Browser release guide: docs/PI_BROWSER_RELEASE.md
- Mainnet payment readiness: docs/MAINNET_PAYMENT_SUBSCRIPTION_READINESS.md
- Security and evidence gates: docs/SECURITY_AND_EVIDENCE_GATES.md
