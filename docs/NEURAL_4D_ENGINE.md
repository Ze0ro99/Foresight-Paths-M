# 4D Neural Engine

## Purpose

The 4D Neural Engine is a browser-local visualization layer mounted in the Command Center. It reuses the Observatory telemetry model and does not introduce a second source of truth or a new hosted service.

## Axes and stages

- **X — causal flow:** Detection → Evidence audit → ACH investigation → Solution synthesis.
- **Y — priority:** bounded Rnext heuristic (the internal value is normalized from 0 to 1 and is displayed as a percentage).
- **Z — depth:** separation of observation, evidence, investigation, and proposed response layers.
- **T — temporal pulse:** local animation plus a same-origin, read-only snapshot of the latest Pi Mainnet index sample.

The four stages are connected by bounded filament geometry. The renderer uses WebGL directly, caps visual density, limits animation to 30 FPS, reduces pixel ratio on low-memory devices, pauses when the page is hidden or off-screen, and honors reduced-motion / Save-Data preferences. A Canvas 2D fallback is used if WebGL cannot be created or compiled. No Three.js package is required.

## Data and provenance

Source filaments are counted only for sources marked live or cached. Registered, unknown, and unavailable sources do not produce evidence filaments. The Pi activity panel reads the existing /api/pi/mainnet-activity route at a 60-second interval and displays the indexed sample count, latest indexed ledger, and newest indexed activity timestamp when returned. It does not inspect wallet secrets, Pioneer identifiers, or signing material.

The visual animation is generated locally. It is not a blockchain stream and must not be interpreted as a Pi transaction heartbeat. A transaction-level pulse requires an actual new indexed ledger record.

Hermes density is boosted only if the Observatory telemetry explicitly reports a paired device. The current Command Center telemetry builder still reports Hermes as unpaired; this UI does not infer pairing from Pi SDK sign-in or a running local dashboard. The local heartbeat client is separate and runs in the SoloHost container. A future status bridge must authenticate and verify server-side heartbeat records before setting the telemetry flag.

## Solution hand-off

Solution synthesis becomes eligible when normalized Rnext is at least 0.45 or telemetry explicitly reports a paired Hermes device. The action writes a bounded, schema-versioned draft to browser sessionStorage and opens the Agent & Contract Studio. The Studio validates and renders the local hand-off.

The draft contains a suggested agent role, a Soroban design concept, a heuristic readiness index, the trigger and a read-only Pi index context. It does not contain generated executable code, signing instructions, transaction credentials, or privileged data. It does not register an agent, create a contract, call Hermes, or submit a transaction. All output remains human-reviewed draft material.

## Obsidian export

The .canvas export starts from the existing Observatory JSON Canvas and appends the four stage nodes and their edges, then validates and serializes through the shared JSON Canvas serializer. The Markdown dossier records the axes, current snapshot and safety boundaries. Both files are generated and downloaded locally by the browser.

## Rental and PFO settlement boundary

Marketplace listing and rental preview paths remain available according to the existing feature state. Actual settlement remains fail-closed behind the server-only PFO_MARKETPLACE_SETTLEMENT_ENABLED flag. The production audit found no marketplace listings, rental intents, rental entitlements, sales, PFO ledger entries, or PFO grants to support a genuine production settlement test. No production rows or balances were created for testing. A controlled settlement test still requires a non-production database with explicit fixtures, deterministic funding, idempotency/replay tests, rollback/reconciliation checks, and a separately approved release.

## Post-quantum encryption boundary

The repository's server-side envelope primitive uses native ML-KEM-768, HKDF-SHA-256, and AES-256-GCM and fails closed if unavailable. This does not mean all wallet, session, governance, Pi credentials, or database records are post-quantum protected. Key custody, rotation, recovery, independent cryptographic review, and per-path migration remain prerequisites before expanding coverage. This feature does not generate or persist new production keys or re-encrypt existing user data.
