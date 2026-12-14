# Foresight Cyber Defense

**Workstream:** `portal/foresight-cyber-defense`  
**Lifecycle:** Scaffold — current code remains in the parent application.  
**Parent:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `foresight-cyber-defense` (not created)

## Purpose

Source-backed KEV monitoring, defensive playbooks, PQC readiness evidence and staged hosting designs.

## Current source of truth

This directory is a stable extraction boundary, not a completed standalone portal. Current application functionality remains in the parent app until separately extracted and reviewed.

- `components/CyberDefensePlaybooks.tsx`
- `supabase/functions/cisa-kev-refresh/**`

## Export process

Work only on `portal/foresight-cyber-defense`. Place implementation in `portals/foresight-cyber-defense/` and tests in `tests/portals/foresight-cyber-defense/`. Pushes validate scope, run CI, create or update a draft PR to `main`, and request an exact-SHA Cloudflare Preview. No auto-merge or Production deployment occurs from this branch.

## Network, economy and cost

Pi Mainnet is Production. Pi Testnet must use a separate Pi app, credentials, backend project and synthetic data. Parent application owns Pi auth, subscriptions, entitlements and server-verified checkout. PFO/PFOs are internal non-transferable points. Existing Mainnet receipts, entitlements, wallet history and balances remain unchanged. No token issuance, transfers, payouts, wallet signing or contract deployment is enabled. Use free tiers, local/browser-native capabilities and deterministic fallbacks only.

## Guardrails

- No unsupported quantum-safe claims
- No production contract deployment
- Least privilege and tenant isolation are mandatory

## Later extraction

When a dedicated repository is created in the future, preserve this branch history, test suite, license/provenance notices and reproducible parent integration contract. Never copy secrets or live records. This scaffold is not evidence of a complete production portal.
