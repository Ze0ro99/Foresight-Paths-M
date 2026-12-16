# foresight-community — independent portal blueprint

**Semantic icon:** `messages-square`  
**Mission:** Community chat, recipient-language translation, teams, collaboration and creator revenue sharing

## Existing source inventory to inspect
- `platform profile/locale contracts`
- `community chat and collaboration requirements`
- `team earnings/reward ledger and moderation APIs`

## Feature scope
- Public/private text rooms and real-time audio rooms, DMs where policy permits, threads, ideas and collaborative teams
- Recipient locale auto-translation with original preserved, translation label, retry and fallback; optional translated speech for explicitly supported language pairs
- User profiles with field-level privacy controls; separately governed team membership, verified contribution reputation, ratings, badges and dated leaderboards
- Team membership/roles, task contribution, shared assets and transparent earnings snapshots
- Separate optional translation entitlement proposed at 0.000001 Pi/day for 1–1000 selected days; profiles, badges, reports, block/mute and appeals

## Security and network boundaries
- Confirm Pi public-chat policy and moderation approval before launch; active moderation, report and appeal required
- Translation is derived content; original message and author intent remain preserved
- Revenue shares calculated equally only over an immutable eligible-member snapshot for each period, with explicit rules
- No private messages, wallet IDs or sensitive profile details in public leaderboards

## Acceptance tests
- [ ] RTL/LTR mixed-language message rendering and translation fallback
- [ ] original message remains recoverable and ordering stable
- [ ] membership snapshot distribution sums exactly to total eligible share
- [ ] report/block/moderation and privacy permission tests

## Real-time audio rooms — proposed, not implemented

- Use WebRTC for low-latency media transport and a dedicated SFU/media layer for multi-party rooms; do not send live audio frames through Supabase Realtime or ordinary database rows.
- Model the feature as separate stages: audio capture/consent, speech activity and speaker-turn detection, streaming speech recognition, recipient-locale translation, optional text-to-speech, and playback. Every stage reports readiness and a language-pair capability rather than claiming universal language coverage.
- Preserve the original audio path. Each listener chooses original audio, translated captions or translated speech. Translation failures fall back to original audio and clearly labelled captions where available.
- Use a neutral synthetic voice by default. Do not clone a participant's voice unless the participant separately opts in and can revoke that permission.
- Do not record by default. Room recording or transcript retention requires explicit visible consent from every affected participant, a retention period, access controls and deletion handling.
- Provide host/moderator roles, hand raising, speaking queue, mute/deafen, remove, report, block, rate limits, room capacity limits and an appeal process.
- Keep raw audio ephemeral. Store only room metadata, membership, consent state and moderation events in the Community service. Any transcript storage must be separately opt-in and access-controlled.
- Prefer local inference only when the Pioneer opts in and the device capability check passes. Hosted inference needs separately approved provider, capacity, privacy and cost controls; never silently use a paid model or send private audio to an unapproved provider.
- Verify each supported language pair against a representative test corpus for WER/CER or suitable speech metrics, translation adequacy, latency, packet loss, accessibility and user correction before enabling it.

## User-configurable agent networks — proposed safety contract

- A user-defined network is a workflow graph of named agents, not an unrestricted autonomous system. Every agent has a versioned manifest describing purpose, input/output schema, model/runtime, allowed tools, data classes, memory scope, resource limits, timeout and owner.
- Default each tool to denied. The owner explicitly grants per-agent capabilities, scopes and expiry; privileged actions require a fresh user confirmation and cannot include wallet seed/private-key access, Pi signing, payment lifecycle changes or unrestricted shell/network access.
- Run tools in isolated, bounded environments. Validate tool inputs/outputs, enforce per-user and global quotas, deduplicate jobs, retain a minimal audit trail and provide pause/revoke/delete controls.
- Local Hermes runs only on an opted-in device. A heartbeat is a liveness signal, not compute proof. Do not describe this as Pi Node distributed compute unless the official runtime/coordinator is documented and validated.
- Any future distributed workload must use consent-bound job manifests, resource limits, idempotent leases, signed receipts and independent result validation. No PFOs rewards are inferred from uptime, heartbeat or self-reported CPU usage.

## Agent-network and voice-room acceptance tests

- [ ] Users can create, join, leave, mute, deafen and report rooms on mobile and desktop.
- [ ] Host/moderator actions are enforced server-side and recorded without storing private audio by default.
- [ ] Original audio/text is retained as the canonical source; translated output is labelled and recipient-specific.
- [ ] Unsupported language pairs fall back safely without blocking room participation.
- [ ] Consent revocation immediately disables voice transformation and future optional recording.
- [ ] RLS tests prove users cannot read another private room, transcript or team membership.
- [ ] Agent tools are denied by default; explicit grant, expiry, revoke, quota and audit paths are tested.
- [ ] The UI never describes local Hermes inference as Pi Node compute or a heartbeat as proof of completed work.

## Repository build contract

# Independent portal repository starter contract

## Status and scope
This is an extraction blueprint and build contract, not a claim that a remote GitHub repository exists or that all listed functionality is implemented. Source components are to be audited and transferred with their tests and license/IP provenance. Keep working Mainnet application intact during extraction.

## Platform-wide invariants
- Pi Next Hackathon production is confirmed by owner as Pi Mainnet. The current Mainnet Vercel/Supabase app remains the production source of truth. Never route production receipts, active subscriptions, entitlements, wallet balances or app payments to Testnet.
- Mainnet and Testnet need distinct Pi app registrations, environment secrets, API endpoints, Supabase projects and Vercel deployment targets. Testnet data is synthetic/isolated validation only.
- Pi is the settlement currency. PFO/PFOs are internal application points only; they are not Pi, on-chain tokens, or transferable/redeemable assets. Historical storage identifiers do not define additional product units.
- Existing Mainnet payment and entitlement rows are immutable history: never copy/re-key/backdate/delete/recreate them during extraction. Use auditable compensating ledger entries for any future correction.
- Pi payment UI must show clear status: initiated, approved, completed, failed, expired. A client callback or approved intent is not proof of a completed payment; use official server-side approve/complete/read-back and idempotency.
- No Pi wallet seed/private-key collection, user wallet signing, outgoing payout, transfer, smart-contract deployment, or x402 settlement unless separately reviewed, authorized and tested. Existing gates remain disabled.
- Never fabricate live metrics, source coverage, event facts, probability estimates, agent catalog counts, ratings, reputation, rewards or settled transaction badges.
- Preserve creator IP, attribution, license, source provenance, user consent, privacy minimization, RLS and audit logs.

## Shared UI/design contract
- Single app-shell profile, nav, settings, portal registry and auth/payment authority; portals consume shared contracts, not duplicate identity/payment tables.
- System/light/dark modes; explicit user choice overrides OS preference. Device locale is initial default; explicit language overrides it. Full Arabic RTL and LTR support, including charts, forms, error/empty states and screen-reader labels.
- Mobile portrait/landscape, tablet and desktop; touch targets >=44px, safe-area, visible keyboard focus, no horizontal overflow, reduced-motion and accessible chart/list alternatives.
- Professional consistent 24x24 semantic SVG icon set, 1.75–2px stroke, matching optical weight; icons never convey status without label/legend.
- All data views show source, network, last updated, confidence/coverage and unavailable/stale state. Color is not the only signal.
- Ads are a non-blocking slot only; Pi ad-network/rewarded ads disabled until Pi Core Team approval and server-side reward verification.
- Whitepaper, Terms, Privacy, Community, Creator/IP, Marketplace/Hosting terms and complaints/appeals must be accessible; claims distinguish live/verified from draft/roadmap.

## Repository baseline expected on first provision
- README with scope, feature truth table, setup, architecture and supported networks.
- LICENSE/IP notice after checking original project license and creator rights; never assume permissive licensing.
- AGENTS.md with project boundaries, forbidden actions and review checklist.
- package.json, lockfile, TypeScript strict config, lint, typecheck, unit/integration tests, security/dependency scanning and CI.
- .env.example with names only (no values), Mainnet/Testnet config guards, secret handling and no committed secrets.
- API schemas, event/provenance contract, database migration plan, RLS tests, observability, rate-limit/cache plan and rollback procedure.
- Vercel project or alternate free hosting configured only after a real GitHub repo exists; deployment preview first, Mainnet promotion only with explicit readiness evidence.
- Definition of Done: extracted source inventory + IP/license check + feature parity evidence + automated tests + security review + responsive RTL/LTR design + isolated Testnet validation + deployment/rollback runbook + accurate capability status.

## Cross-repo communication
Platform shell owns Pi identity/payment/entitlements/profile/locale/theme/ads/legal and routes. Portal repositories own domain features and domain-specific schemas only. Shared contracts versioned; each portal sends verified usage/reputation events through a signed or authenticated API and cannot directly mutate wallet balances, subscription status or platform profiles.

## Extraction plan
1. Trace each source file, route, API, DB table, RLS policy, edge function, scheduled job, dependency and existing test; record owner and usage before copying.
2. Move domain UI and logic into this repository behind typed API contracts; do not duplicate Pi auth, payment verification, subscription entitlement or platform profile authority.
3. Create domain-owned migrations with explicit forward/rollback scripts and RLS; validate against a disposable schema and Testnet before production.
4. Add adapter tests, contract tests, lint, typecheck, build, dependency audit, secret scan and accessibility/mobile RTL smoke tests.
5. Build preview and compare feature parity, network separation, data provenance and failure behavior. Keep the current Mainnet host stable until verified replacement.
6. Mark each feature as implemented, tested, draft or blocked. No roadmap item may be presented as a live service.

## Blockers / approval gates
- Repository provisioning must create a real independent GitHub repo before code extraction can be claimed.
- Mainnet deployment and any real Pi payment, payout, token issuance or contract deployment require separate explicit release authorization and network-specific evidence.
- Original project IP/license and third-party provider terms must be checked before redistribution.
