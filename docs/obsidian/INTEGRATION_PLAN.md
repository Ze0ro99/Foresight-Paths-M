# Obsidian Integration Roadmap

## Phase 0 — Governance and supply chain (current)
- Record upstream links and licensing decisions in `external/obsidian-tools/UPSTREAMS.md`.
- Keep vendor projects link-only; immutable SHA and license review precede any source copy.
- Require local-first processing and fail closed on unknown file formats.

## Phase 1 — Agent skills (current)
- Author Markdown, Bases, JSON Canvas, CLI safety, and Defuddle guidance under `skills/obsidian/`.
- Generate three draft templates for Evidence Canvas Builder, Scenario Markdown Generator, and Knowledge Base Maintainer.
- Do not interpret skill instructions as executable shell or tool calls.

## Phase 2 — Canvas as an intermediate representation (implemented)
- JSON Canvas 1.0 validator and deterministic evidence/workflow builders are provided.
- PioneerVault creates note graphs from explicit `[[wikilinks]]` and source URLs, then validates JSON Canvas before export.
- Canvas-to-agent and Canvas-to-Soroban conversions remain draft-only and require schema and policy validation.

## Phase 3 — Local PioneerVault (implemented)
- Local Markdown note creation, editing, search, tags and source URL attribution.
- Import Markdown, Canvas and versioned PioneerVault JSON backups; export notes and the complete vault.
- Browser-local storage with an explicit tab-memory fallback when storage is unavailable.
- No cloud sync, attachments, ZIP import or remote storage. Optional Supabase backup remains a separate future project requiring per-owner RLS and explicit opt-in.

## Phase 4 — Observatory bridge (implemented)
- Command Center can save a source-attributed snapshot into PioneerVault with public source counts, source status, exploratory indicators and selected map context.
- The snapshot excludes Pi usernames, wallet addresses, balances, entitlements, session tokens and payment records.
- No external model is called to summarize or enrich the snapshot.

## Phase 5 — Clipper, importer and plugin (deferred)
- Browser clipping and bulk import are separate permissioned components.
- An Obsidian plugin must be a separate reviewed package; do not install it from the Foresight web app.
- No browser scraping, extension permissions, archive import, attachments or plugin execution in the present release.

## Phase 6 — Local models and Pi compute (deferred)
- Future writing assistance must prefer an opt-in local Pioneer provider and clearly label model-generated text.
- Deterministic outputs remain available when no local model is running.
- Any future Pi distributed-compute path must have a verifiable job protocol, resource pricing and user consent; this roadmap does not claim Pi Compute is currently available.
- Hosted paid-model integrations, transaction signing, contract deployment and reward settlement remain outside this knowledge layer.
