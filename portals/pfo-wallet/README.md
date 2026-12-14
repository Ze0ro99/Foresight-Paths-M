# PFO Wallet

**Workstream:** `portal/pfo-wallet`  
**Lifecycle:** Scaffold — existing functionality remains in the parent source paths listed below.  
**Parent application:** `Ze0ro99/Foresight-Paths-M`  
**Future repository candidate:** `pfo-wallet` (not created yet)

## Purpose

Read-only wallet views, verified Pi receipt provenance and internal PFO/PFOs point accounting.

## Source of truth and current implementation

This directory is the stable extraction boundary for the PFO Wallet workstream. It does **not** duplicate, replace, or claim to complete the existing source code. The current implementation remains owned by the parent application on `main` until the module has been safely extracted, integrated, tested and reviewed.

- `components/WalletCenter.tsx`
- `components/PiMicroEconomyPanel.tsx`
- `app/api/pi/**`

## Update and export process

1. Make changes for this portal only on `portal/pfo-wallet`.
2. Keep implementation under `portals/pfo-wallet/` and its tests under `tests/portals/pfo-wallet/`.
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

- No seed phrases or private-key custody
- No signing, A2U, transfers, settlement or token issuance
- Existing Mainnet receipts and entitlements remain immutable

## Free-tier policy

Use existing free capacity, browser-native features, local Hermes where available, bounded requests, caching and deterministic fallbacks. Do not introduce paid APIs, paid dependencies or plan upgrades. Degrade gracefully when a free source is unavailable.

## Later repository extraction

When a dedicated GitHub repository is provisioned, move this module and its tests with path-filtered history/provenance, license notices, reproducible configuration and an explicit parent integration contract. Preserve this branch and its PR history until the extraction is verified. Do not copy secrets, production credentials or live database rows.

> This is an integration scaffold, not a production-ready standalone portal.
