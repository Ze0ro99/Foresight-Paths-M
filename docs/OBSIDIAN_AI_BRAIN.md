# Obsidian AI Brain

**Canonical product name:** Obsidian AI Brain  
**Current route:** `/guide`  
**Status:** deterministic local guide is available; model-backed inference remains disabled on Mainnet and Testnet Preview until all acceptance gates pass.

## Purpose

Obsidian AI Brain is the multilingual, read-only assistant surface for Foresight Paths. It explains existing application capabilities and may use a bounded, aggregate Neural 4D Observatory snapshot when the authenticated, explicitly requested snapshot path is accepted.

The guide is informational. It does not have tools, browser automation, wallet access, payment access, signing, transfers, database writes, deployment permissions, Hermes command execution or autonomous agent execution.

## Current operating mode

- The deterministic local guide remains the active response mode while provider gates are false or providers are unavailable.
- Workers AI and Gemini are separate optional providers. Neither is enabled for end users by this document.
- A real account-level provider smoke test is not equivalent to authenticated Pi Browser or desktop acceptance.
- Missing, stale or unknown observatory values remain unavailable; they must not be converted into zero or presented as live data.
- A Neural 4D handoff passes only a fixed source marker in the URL. It must not serialize Pi identity, wallet addresses, payments, receipts, session tokens or raw telemetry.

## Privacy and authorization boundary

- A model-backed request requires a same-origin request, a valid encrypted Pi application session and successful server-side verification of the Pi identity.
- The requested 4D snapshot is limited to allowlisted aggregate ledger/indexer metadata for the active network.
- The application must redact common secret-like patterns before provider submission, bound prompt/output size and log neither raw prompts nor responses.
- Provider calls remain disabled until the shared limiter is proven across Primary and Backup, persistence survives Durable Object restart, Testnet remains isolated, provider free-tier terms are verified and Pi Browser/desktop acceptance passes.
- No personal, wallet, payment, confidential or authentication data should be submitted.

## Legacy implementation compatibility

Several internal identifiers still use the former implementation namespace: `/api/abu-saiden`, `ABU_SAIDEN_*` environment keys, legacy source filenames, and the existing Durable Object binding/classes. These are **not public product names**. They are retained temporarily to preserve route compatibility and existing SQLite quota state.

Do not rename or recreate the Durable Object namespace as a standalone configuration change. Any future migration must use an explicit dual-binding/versioned compatibility plan, prove that existing quota rows remain addressable, verify Primary/Backup use the same Mainnet state and verify Testnet uses a separate namespace before retiring legacy identifiers.

## Acceptance before provider activation

1. Exact-head CI, lint, type checks, unit tests, Deno/Edge Function checks and production build succeed.
2. Pi Browser and desktop acceptance use a verified non-payment session and prove same-origin checks, session hydration, logout and identity revalidation.
3. Primary and Backup consume the same persisted Mainnet quota across workers and after a Durable Object restart.
4. Testnet Preview is proven to use a separate quota namespace.
5. Limits, daily budget, privacy review, provider free-tier eligibility and failure fallback are verified.
6. Only then may the owner separately approve the minimum required activation flags. Payments, wallet operations, payouts and external execution remain outside this feature.

## Localization

The current guide UI provides English, Arabic, French, Indonesian and Vietnamese labels. Arabic uses RTL for assistant messages. Additional languages and complete locale coverage are follow-up work and must not be claimed as complete until all UI, assistant guidance, error states and accessibility flows are translated and tested.

## Neural 4D local snapshot handoff

The `/guide?from=neural4d` entry point may request one sanitized, read-only aggregate snapshot using `include4DSnapshot: true`. The client clears this flag in `finally`, including after network errors.

Before telemetry is read, the server requires same-origin traffic, a valid encrypted HttpOnly Pi session, successful Pi Platform identity revalidation, UID equality, an enabled shared limiter, the active network's isolated Durable Object namespace and an allowed shared quota reservation. If any gate fails, no Supabase telemetry query runs and the deterministic local guide still responds.

The response is localized in Arabic, English, French, Indonesian and Vietnamese; source samples are capped at 30, missing values remain unavailable rather than zero, and the answer does not claim causal inference or a calibrated Rnext forecast. No token, UID, wallet, payment or secret data is returned. No model call, database write, wallet action or agent execution occurs.
