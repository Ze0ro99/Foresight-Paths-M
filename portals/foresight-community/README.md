# Foresight Community

**Workstream:** `portal/foresight-community`  
**Lifecycle:** Planned — no live module is claimed.  
**Parent:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `foresight-community` (not created)

## Purpose

Community spaces, original-preserving translation, teams, moderation and transparent contribution snapshots.

## Current source of truth

This directory is a stable extraction boundary, not a completed standalone portal. Current application functionality remains in the parent app until separately extracted and reviewed.

- No production source paths are mapped yet; this workstream is planned.

## Export process

Work only on `portal/foresight-community`. Place implementation in `portals/foresight-community/` and tests in `tests/portals/foresight-community/`. Pushes validate scope, run CI, create or update a draft PR to `main`, and request an exact-SHA Cloudflare Preview. No auto-merge or Production deployment occurs from this branch.

## Network, economy and cost

Pi Mainnet is Production. Pi Testnet must use a separate Pi app, credentials, backend project and synthetic data. Parent application owns Pi auth, subscriptions, entitlements and server-verified checkout. PFO/PFOs are internal non-transferable points. Existing Mainnet receipts, entitlements, wallet history and balances remain unchanged. No token issuance, transfers, payouts, wallet signing or contract deployment is enabled. Use free tiers, local/browser-native capabilities and deterministic fallbacks only.

## Guardrails

- No public chat before moderation and policy gates pass
- Translation remains a separate optional product proposal
- No private data in public rankings or revenue snapshots
- Community chat and teams are planned work; do not claim they are live until moderation, privacy, translation and team-revenue controls are implemented and tested.

## Later extraction

When a dedicated repository is created in the future, preserve this branch history, test suite, license/provenance notices and reproducible parent integration contract. Never copy secrets or live records. This scaffold is not evidence of a complete production portal.
