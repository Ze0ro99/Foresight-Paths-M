# Pi Neural 4D Observatory

**Workstream:** `portal/pi-neural-4d-observatory`  
**Lifecycle:** Scaffold — existing code remains in the parent application.  
**Parent application:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `pi-neural-4d-observatory` (not created)

## Purpose

Pi Mainnet telemetry and provenance-aware 4D rendering with accessible 2D fallbacks.

## Current source of truth

This folder is a stable extraction boundary only. It does not duplicate or claim to complete the portal. Current functionality remains in the parent app until a separately reviewed extraction is implemented.

- `components/observatory/Neural4DEngine.tsx`
- `components/observatory/PiTransactionFlowGraph.tsx`
- `components/observatory/NeuralFilamentsCanvas.tsx`
- `supabase/functions/pi-mainnet-indexer/**`

## Integration lifecycle

- Work only on `portal/pi-neural-4d-observatory`.
- Keep code under `portals/pi-neural-4d-observatory/` and tests under `tests/portals/pi-neural-4d-observatory/`.
- Push triggers path validation and CI. The exporter opens or updates a draft PR to `main` and requests a Cloudflare Preview for the exact branch SHA.
- Auto-merge and Production deployment are disabled. A maintainer must review the implementation, tests, security and accessibility before merging.

## Network and economy

- Pi Mainnet remains Production; Pi Testnet must use a separate app, credentials, backend project and synthetic data.
- Parent platform keeps Pi authentication, server-verified checkout, subscriptions and entitlements.
- Pi is the settlement currency where checkout is enabled. PFO/PFOs are internal, non-transferable application points.
- Do not change existing payment receipts, entitlements or wallet records. Do not sign or transfer funds, issue tokens, pay out marketplace proceeds, or deploy contracts.

## Guardrails

- Unknown provenance stays neutral
- Heartbeat is not compute capacity
- No identity inference from wallet addresses

## Free-tier and later extraction

Use existing free resources, browser-native capabilities, local Hermes, caching, request budgets and deterministic fallbacks. Do not add paid dependencies or APIs. When a dedicated repository is eventually created, preserve the relevant Git history, license/provenance notices, reproducible tests and parent contract; never copy secrets, production credentials or user/payment rows.

> This folder is a development scaffold, not a standalone production portal.
