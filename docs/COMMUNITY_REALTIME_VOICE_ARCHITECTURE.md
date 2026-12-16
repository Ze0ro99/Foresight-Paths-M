# Community voice, translation and user-defined agent architecture

**Status:** Architecture proposal, not a deployed feature.  
**Owner boundary:** Independent Foresight Community portal; platform shell remains authoritative for Pi identity, user profile identity, locale preferences and existing entitlements.

## 1. Product boundary

The Community portal owns rooms, messages, memberships, team collaboration, moderation, translation presentation, audio-room metadata and reputation events. It does not own a separate Pi identity system, wallet, payment ledger, subscription ledger or PFO balance. Specialist portals publish versioned, minimal verified activity events; Community consumes those events without direct cross-portal table writes.

Text rooms, audio rooms, team workspaces and public profile pages are separate screens and API scopes. The shared platform shell supplies navigation, theme, locale, authentication and legal links. The UI must not merge intelligence-map data into chat, or expose internal developer status, private workspace data or another portal's administrative controls to normal users.

## 2. Room and team model

Each room has a stable ID, visibility, owner, moderator set, membership policy, locale policy, capacity, retention policy and status. Roles are enforced by server-side authorization, not by hiding buttons. Private rooms require membership checks on every read, event subscription and media-token issuance. Invite links are short-lived, single-use where practical, and scoped to one room.

Teams have an owner, moderators and members; invitations, role changes, tasks and shared assets are audit events. Membership snapshots are immutable for any future approved allocation period. Do not use a UI proposal for equal revenue sharing as a payout rule.

## 3. Real-time audio and translation pipeline

Proposed media path:

1. The user enters a room after server-side membership authorization and explicit microphone permission.
2. The browser negotiates encrypted WebRTC media with a dedicated SFU/media service. Signaling and room control are separate from the audio media plane.
3. A translation session is created only when the listener opts in and selects a target language. It binds a participant/track, source-language confidence, target locale and a bounded session lifetime.
4. Speech recognition emits timestamped segments with speaker/turn metadata. Translation emits a separate target-language segment linked to the original segment. Text-to-speech is optional and listener-controlled.
5. The listener can switch between original audio, translated captions and translated speech without changing the canonical speaker stream.
6. If the model, network, language pair or quota is unavailable, keep the original audio path active, show a clear unavailable/partial state and avoid blocking the room.

Supabase Realtime is appropriate for low-volume room presence, membership and control events where the authorization model supports it; it is not a substitute for an SFU. Raw audio frames must not pass through database tables. Store raw audio only if a separately consented recording feature is later approved.

## 4. Language quality, latency and accessibility

Do not promise all languages. Publish a capability matrix by source language, target language, recognition model, translation model, voice availability, evaluation date and known limitations. Measure recognition error, translation adequacy, speaker attribution, end-to-end latency, jitter and packet loss on a versioned test corpus.

Start with live captions and a small verified language-pair set. Add translated speech only after quality and latency thresholds are met on representative devices and networks. Preserve original-language captions where possible. Expose text alternatives, keyboard room controls, screen-reader labels, captions, focus visibility, reduced-motion support and mobile portrait/landscape layouts.

## 5. Consent, privacy and moderation

- Microphone access is opt-in and browser-controlled; room membership does not imply permission to record or translate.
- Translation is opt-in per listener, with an explicit target locale and a visible active indicator.
- Recording and transcript retention are off by default. A later recording feature requires conspicuous notice and explicit consent from all participants before recording begins.
- Keep audio ephemeral. Keep only the minimum room, membership, consent and moderation metadata needed for the service. Any retained transcript is separately scoped, access-controlled and deletable under a published retention policy.
- Use neutral synthetic TTS voices by default. Voice cloning or imitation is disabled unless the speaker gives distinct, informed and revocable consent.
- Enforce host/moderator permissions server-side: mute, remove, close room, report, block, spam throttling, evidence handling and appeals.
- Do not place private messages, transcripts, wallet IDs, user session values or device pairing records in public profiles, ranking snapshots or analytics.

## 6. Profiles, reputation and leaderboards

Profiles use the platform identity contract. Public fields are selected by the user and can be hidden independently. Private identifiers, wallet information, payment records, private room membership and private messages never appear in public rankings.

User reputation, agent/contract ratings and team performance are distinct. Reputation events require a verified source, event version, subject, timestamp, reason and moderation/appeal status. A rating alone does not prove a completed task or quality. Leaderboards are immutable dated snapshots with published criteria, anti-sybil and anti-brigading checks, correction workflow and user privacy controls. No reputation score, badge or ranking is an entitlement or a PFOs grant.

## 7. User-configurable agent networks

Users may design a graph of bounded agents with an explicit owner and manifest for each node. A manifest declares agent ID/version, objective, input/output schema, model/runtime, data classes, allowed tools, memory scope, CPU/RAM/time/output limits, network access, consent scope and audit settings.

Capabilities are deny-by-default. The owner grants each tool and data scope explicitly, with expiry and revocation. Cross-agent handoff passes schema-validated, minimum-necessary payloads; it does not pass raw credentials, whole user profiles, wallet information or secrets. Privileged external actions require a separate user confirmation. Wallet seed/private-key access, Pi signing, payment approval/completion, subscription entitlement mutation, PFO/PFOs balance mutation, unrestricted shell and arbitrary internal-network access are prohibited.

Provide per-agent pause, stop, revoke, delete and export controls. Enforce execution budgets, concurrency and queue limits, idempotency, timeout, isolation and event auditing. User-visible state distinguishes queued, running locally, completed, failed and waiting for approval. A local heartbeat is not proof of inference or completed compute.

## 8. Local Pi and Hermes resource placement

Hermes and Docker Model Runner remain local to a Pioneer device that explicitly opts in. The client must show the selected model, approximate memory/disk requirements, resource limits, privacy boundary and cancellation path. No automatic paid-cloud fallback is allowed; if local inference is unavailable, provide a deterministic/non-AI fallback or ask the user to explicitly configure a remote provider.

Do not label an ordinary Pi Desktop/SoloHost installation, a paired device, a heartbeat or a local model run as Pi Node distributed compute. That label requires an official Pi coordinator/worker interface or authorized pilot, documented protocol, multi-device tests, signed result receipts, independent result validation and resource-isolation evidence. The app does not invent undocumented coordinator endpoints.

## 9. Stellar/Soroban adapter boundary

Keep Stellar SDK and Soroban integration in a separate versioned chain adapter, not in Community or the shared wallet UI. The adapter should initially expose read-only Horizon/RPC observations and capability metadata. Contract compilation and simulation must be isolated to the documented target Testnet. Do not infer Pi Mainnet Soroban support from upstream Stellar protocol versions. Before any Pi-specific contract feature, verify Pi's own protocol/capability statement, supported RPC, SDK/XDR compatibility, contract addresses, fees, auth and storage behavior. Mainnet deployment, signing and settlement require separate security review and explicit owner approval.

## 10. Resource and pricing architecture

Estimate infrastructure usage per room and translation session using observable inputs such as concurrent participants, media minutes, enabled language pairs, model class, audio bitrate, worker time and storage retention. A cost estimator may return an advisory quote and assumptions; it must not initiate payment or mutate any live product price. Actual billing remains a separate platform-owned, versioned product contract and requires approval, Pi acceptance tests and server-verified payment completion.

Never silently move from local to paid hosted inference. Provider free tiers are subject to the provider's current terms and quotas; they are not an unlimited shared pool. Do not proxy personal free-tier accounts for community usage or evade provider limits.

## 11. Open-source integration and licensing

Before embedding any open-source component, record repository, exact upstream revision, SPDX license, transitive licenses, security advisories, update owner, browser compatibility, Pi Browser compatibility, bundle size, memory/CPU footprint and data flows. Prefer isolated adapters and independently versioned services over bundling a complete third-party server into the main Next.js client.

Media SFU, speech recognition, translation and TTS components are candidate categories only. Select and pin concrete projects after a focused proof-of-concept measuring license compatibility, quality, latency, operating cost and deployment isolation. No vendor or model is approved merely by appearing in this design.

## 12. Delivery phases and acceptance

**Phase A — community foundation:** profile privacy, text rooms, team membership, roles, server-side access control, moderation/report/appeal, RTL/LTR and responsive views.

**Phase B — captions prototype:** WebRTC room with original audio and a small set of speech-recognition language pairs; no recording; captions can be disabled; test mobile and desktop.

**Phase C — translated speech:** enable only language pairs that pass independent recognition/translation quality, latency, accessibility and privacy gates; neutral TTS voice; original audio remains available.

**Phase D — bounded agent networks:** manifest schema, deny-by-default tools, explicit grants, revoke/pause, quotas, isolated execution, audit events and local-device opt-in.

**Phase E — optional distributed execution:** blocked until official Pi support or an authorized pilot is verifiable and a multi-device signed-receipt test passes. Never award rewards based on heartbeat or self-reported compute.

Acceptance requires automated unit/contract/RLS tests, dependency and license review, threat model, accessibility checks, mobile Pi Browser testing, desktop testing, load/latency evaluation, operational dashboards, a documented rollback path and a truthful feature-readiness response. A preview, static build or whitepaper does not prove production availability.