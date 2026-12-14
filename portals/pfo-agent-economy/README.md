# PFO Agent Economy

**Workstream:** `portal/pfo-agent-economy`  
**Lifecycle:** Scaffold — existing code remains in the parent application.  
**Parent application:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `pfo-agent-economy` (not created)

## Purpose

Agent and contract catalog, creator metadata, reputation, sandbox and future Pi checkout contracts.

## Current source of truth

This folder is a stable extraction boundary only. It does not duplicate or claim to complete the portal. Current functionality remains in the parent app until a separately reviewed extraction is implemented.

- `components/AgentCatalogPage.tsx`
- `components/AgentMarketplacePanel.tsx`
- `components/AgentContractStudioPortal.tsx`
- `supabase/functions/agent-workbench/**`

## Integration lifecycle

- Work only on `portal/pfo-agent-economy`.
- Keep code under `portals/pfo-agent-economy/` and tests under `tests/portals/pfo-agent-economy/`.
- Push triggers path validation and CI. The exporter opens or updates a draft PR to `main` and requests a Cloudflare Preview for the exact branch SHA.
- Auto-merge and Production deployment are disabled. A maintainer must review the implementation, tests, security and accessibility before merging.

## Network and economy

- Pi Mainnet remains Production; Pi Testnet must use a separate app, credentials, backend project and synthetic data.
- Parent platform keeps Pi authentication, server-verified checkout, subscriptions and entitlements.
- Pi is the settlement currency where checkout is enabled. PFO/PFOs are internal, non-transferable application points.
- Do not change existing payment receipts, entitlements or wallet records. Do not sign or transfer funds, issue tokens, pay out marketplace proceeds, or deploy contracts.

## Guardrails

- Draft listings are not represented as tested products
- No marketplace payouts or PFO/PFOs settlement
- No agent execution without explicit review and permission scope

## Free-tier and later extraction

Use existing free resources, browser-native capabilities, local Hermes, caching, request budgets and deterministic fallbacks. Do not add paid dependencies or APIs. When a dedicated repository is eventually created, preserve the relevant Git history, license/provenance notices, reproducible tests and parent contract; never copy secrets, production credentials or user/payment rows.

> This folder is a development scaffold, not a standalone production portal.
