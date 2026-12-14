# Foresight Intelligence

**Workstream:** `portal/foresight-intelligence`  
**Lifecycle:** Scaffold — existing functionality remains in the parent source paths listed below.  
**Parent application:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `foresight-intelligence` (not created yet)

## Purpose

Evidence-linked global map, source freshness, market indicators and explicitly uncalibrated scenario analysis.

## Source of truth and current implementation

This directory is the stable extraction boundary for the Foresight Intelligence workstream. It does **not** duplicate, replace, or claim to complete the existing source code. The current implementation remains owned by the parent application on `main` until the module has been safely extracted, integrated, tested and reviewed.

- `components/FullScreenMapCanvas.tsx`
- `components/MapLibreCanvas.tsx`
- `components/MarketIndicatorsPanel.tsx`
- `app/api/global-sense/**`
- `app/api/news/**`
- `app/api/market-indicators/**`

## Update and export process

1. Make changes for this portal only on `portal/foresight-intelligence`.
2. Keep implementation under `portals/foresight-intelligence/` and its tests under `tests/portals/foresight-intelligence/`.
3. The branch push runs scope validation and the repository CI pipeline.
4. A tracked **draft pull request** exports the exact branch head to `main`; Cloudflare Preview verifies that exact commit.
5. Keep the PR in draft until functionality, accessibility, localization, security, data ownership and tests are complete. Auto-merge and automatic Production deployment are disabled.

## Environment and economy contract

- Pi Mainnet is the Production environment. Pi Testnet uses separate app registration, credentials, backend project and synthetic data.
- Shared Pi authentication, checkout, subscription and entitlement authority remain in the parent application.
- Pi is the settlement currency only through the central, server-verified checkout path where enabled.
- PFO/PFOs are internal, non-transferable application points. This portal does not issue tokens, convert points, transfer funds, pay creators, or alter existing payment records.
- Never include wallet secrets, API keys, production environment files or user/payment identifiers in this module.

## Workstream guardrails

- Observed facts, hypotheses and forecasts stay distinct
- No invented sentiment index or calibrated probabilities
- Every signal retains source and observation time

## Free-tier policy

Use existing free capacity, browser-native features, local Hermes where available, bounded requests, caching and deterministic fallbacks. Do not introduce paid APIs, paid dependencies or plan upgrades. Degrade gracefully when a free source is unavailable.

## Later repository extraction

When a dedicated GitHub repository is provisioned, move this module and its tests with path-filtered history/provenance, license notices, reproducible configuration and an explicit parent integration contract. Preserve this branch and its PR history until the extraction is verified. Do not copy secrets, production credentials or live database rows.

> This is an integration scaffold, not a production-ready standalone portal.
