# Foresight Paths Observatory
## Project Whitepaper — Draft 0.1

**Status:** Working draft for community and Pi ecosystem review  
**Draft date:** 14 December 2026 · **Updated:** 30 December 2026 (public summary at /whitepaper; ADS-B aircraft layer, cost+15% marketplace ceiling, listing originality guard, sales gate, 25 interface locales)  
**Project:** Foresight Paths Observatory / PFO  
**Canonical Mainnet app:** https://foresight-paths-mainnet.vercel.app

> This document describes the product direction and current technical boundaries. It is not an investment offer, token paper, guarantee of returns, audited security statement, or claim of Pi Network endorsement. All proposed economic and token-related features remain subject to technical delivery, legal review, Pi Network policies, and explicit release approval.

## 1. Vision

Foresight Paths aims to give Pioneers and builders a shared workspace for understanding evidence, exploring future scenarios, assessing software and operational risk, and creating useful AI agents and smart-contract specifications with less dependence on hand-written code.

The product is organized as independent portals so that the wallet, intelligence map, URL inspection, scenario studio, Pi network observatory, agent economy, cyber defense, community and Hermes hosting can evolve without coupling every change to one application repository.

## 2. Product architecture

The current repository boundaries are:

| Portal | Purpose | Current capability boundary |
|---|---|---|
| PFO Wallet | Pi identity presentation and public account inspection | Pi SDK connection and read-only Horizon data; no custody, signing, transfers, or private balance ledger |
| Foresight Intelligence | Source-attributed events, indicators and map summaries | Live source-backed partial observations; no claim of complete global coverage or calibrated forecasts |
| Link Sentinel | Passive inspection of public URLs and remediation guidance | Passive analysis only; no exploit execution, malware detonation, or unrestricted scanning |
| Scenario Studio | Idea development and scenario exploration | Draft analysis and heuristic scenario weights; not calibrated event probabilities |
| Pi Neural 4D Observatory | Visualize sampled Pi network activity and ledger heartbeat | Bounded public Horizon sample; not a complete chain indexer or private provenance feed |
| PFO Agent Economy | Agent and contract discovery and product economics | Draft catalogue and economic design; payment settlement and contract execution are separately gated |
| Cyber Defense | Vulnerability awareness and defensive playbooks | CISA KEV feed and defensive guidance; no promise of comprehensive security testing |
| Foresight Community | Collaboration, discussion and creator discovery | Independent product foundation; chat, teams, translation billing, moderation and payouts require further delivery |
| Hermes Hosting | User-controlled local-agent hosting guidance | Isolated hosting foundation; device pairing and signed runtime heartbeat are not yet active |

Shared platform contracts should cover authentication, network selection, feature readiness, audit events, localization, privacy boundaries and service-to-service API versions. Every portal reports its own availability; failure of one provider must not silently fabricate data or disable unrelated features.

## 3. Evidence and intelligence model

Foresight separates five categories:

1. **Observed data:** source response with source identity, retrieval time and any published event time.
2. **Corroborated finding:** a conclusion supported by multiple independent, identified sources.
3. **Analyst interpretation:** a reasoned explanation of possible causes, impacts and uncertainty.
4. **Scenario:** a conditional pathway based on stated assumptions.
5. **Forecast:** permitted only where a defined method, calibration, validation history and uncertainty are shown.

A model-generated percentage must not be described as a real-world probability unless its calibration and backtesting support that interpretation. Data gaps, stale feeds and geographic limitations must be disclosed. An empty feed is not evidence that nothing happened.

## 4. Pi network observatory

The 4D observatory is intended to explain ledger activity using a temporal and multi-layer visualization. Public Horizon observations can support ledger head information and a bounded sample of recent public operations.

Public operation data does not reliably identify the origin of every Pi balance, distinguish mined Pi from P2P transfers, identify all internal wallet relationships, or provide a complete authoritative blacklist. The UI must therefore use neutral provenance when verified evidence is absent. Any future classification requires a documented source, lawful basis, accuracy controls and correction process. It must never label an address as prohibited based solely on visual heuristics.

The public observer is separate from any payment service. It does not create, approve or complete transactions.

## 5. Wallet and Pi payments

The wallet portal uses the official Pi Browser SDK to request presentation scopes and display a public wallet address. It is intentionally non-custodial and read-only. It does not ask for a passphrase, private key or seed phrase and does not sign outgoing transactions.

The current Mainnet Premium pass is an app-defined **0.0001 Pi (1,000 stroops) for 30 days with manual renewal**. It is not an automatic recurring charge. Access is intended to be granted only after the backend verifies the Pi payment and records its completion in the protected entitlement ledger.

The project does not currently enable A2U payouts, user withdrawals, PFO top-ups, marketplace settlement, token minting, or redemption. The separate Testnet QA payment path records and verifies test payment intents only; paid entitlement delivery remains disabled until service-to-entitlement mapping and end-to-end tests are complete.

Mainnet and Testnet apps are distinct registrations. Their app identities, keys, payment ledgers, database projects and API endpoints must never be mixed.

## 6. PFO and PFOs economy

PFO and PFOs are the names reserved for the project's internal points and accounting model. In the current release they are not Pi, are not an issued Stellar asset, are not a blockchain token, and are not withdrawable or redeemable.

A planning document mentions a possible Pi-to-PFO reference ratio. That number is **not an active exchange rate, purchase price, treasury promise or ledger-credit rule**. No Pi payment may be interpreted as a PFO credit unless a separately approved product, rate, receipt ledger, reconciliation process and release control are implemented.

The proposed creator marketplace may use workload and demand signals to derive a reference price. These signals are estimates, not measures of electricity or hardware compute unless independently instrumented. Seller markup caps, creator shares and platform allocations are configuration proposals until the relevant server-side settlement implementation is enabled and audited.

## 7. Agents and smart contracts

The product direction is to help creators design, test, document and distribute agents and contract specifications. A catalogue entry, generated prompt or Soroban scaffold is not a deployed agent or a smart contract.

Before a listing can be sold or rented it must disclose its owner, version, licence, capabilities, data access, execution environment, dependencies, permissions, pricing, support and limitations. The platform must maintain creator-controlled drafts, publication consent, version history, access control, audit trails and takedown/dispute handling.

Contract signing, deployment, upgrades, treasury access and state-changing operations require separate authorization, independent review, safe Testnet trials and explicit release gates. No user-hosted agent receives Pi wallet signing authority from this portal.

## 8. Creator rights and user safety

Creator work should remain private by default. Publication is an explicit choice. A public listing is a limited licence for the rights shown in its listing, not a transfer of copyright unless a separate signed agreement says so. The platform must not expose private source files, drafts, credentials or unpublished prompts to other users.

Users may connect agents they choose to host, but they remain responsible for their local environment and for reviewing an agent's source, dependencies, permissions and external actions. Foresight must deny access to Pi passphrases, private keys and unrestricted system resources by default.

## 9. Community, teams, profiles and reputation

The independent Foresight Community portal is planned to support public and private discussion rooms, topic threads, opt-in direct messages, collaborative teams and creator discovery. Text chat and real-time audio rooms are separate experiences with their own moderation, membership and availability state; they do not become a second wallet, payment authority or duplicate platform profile.

User profiles are anchored to the platform's verified identity but expose only fields the user chooses to publish. Public profile views must not reveal private messages, email, session identifiers, private device data or wallet information. A user can set a display name, locale, avatar, short bio and visible contribution history, with field-level privacy controls.

Teams have explicit owners, moderators and members, scoped workspaces, invitations, task assignments and versioned membership history. Collaboration records are owned by the Community portal. Other portals can publish minimal verified activity events through versioned contracts; they cannot write directly into Community tables or change platform identity, payments or entitlements.

Reputation is not a popularity score or a currency. It is a transparent, versioned assessment of verified contributions, accepted reviews, moderation history and successful collaborative work. Ratings for agents and contracts remain separate from user reputation. Weekly leaderboards are dated snapshots with published criteria, privacy-safe display names, anti-sybil controls, report/appeal paths and no publication of private identity, wallet, message or device data. No rating, badge or ranking is generated from a fabricated metric or an unverified heartbeat.

These collaboration features remain planned until persistence, access control, moderation, anti-abuse, retention, privacy settings, accessibility and appeal tests pass in an isolated environment.

## 10. Translation, live voice, advertising and rewards

Text translation is derived content: preserve the original message as canonical content, label each translated version with its target locale and status, and provide retry/fallback without changing message ordering. A user can disable automatic translation or choose a preferred language.

Real-time multilingual audio rooms are a proposed capability, not a live service. The planned pipeline is WebRTC audio transport, speaker-turn detection, streaming speech-to-text, translation to each recipient's chosen locale, and optional text-to-speech playback. Each listener can choose original audio, translated captions, or translated speech. The system must identify the original language where confidence allows, label translated output, preserve source text when available, and fall back to original audio/captions when a model or language pair is unavailable. Do not promise support for every language until independent quality and latency tests exist for that language pair.

Voice cloning is off by default. Translated speech should use an approved neutral voice unless the speaker has explicitly consented to a specific voice transformation. Recording and transcript retention are off by default; any recording requires visible room disclosure, explicit consent from all affected participants, a retention policy and a user-accessible deletion process. Moderation must support mute, remove, report, block, host controls, room limits and appeal.

Audio transport and translation are separate services. The Community portal owns room metadata, membership, roles, moderation and consent records. A dedicated media layer carries ephemeral audio; translation workers receive only the minimum stream or transcript required for the selected feature. Supabase Realtime is not treated as an audio SFU. Raw audio is not stored in ordinary application tables. Local processing may be offered when a user explicitly opts in and the device can run the selected model. Hosted inference requires its own lawful provider, capacity, privacy notice and cost approval; no paid model API is called automatically.

Advertising, translation billing, PFOs rewards and revenue distribution are proposals. They require separate product terms, server-side authorization, abuse controls, transparent user consent and release approval. A whitepaper proposal or price estimator must not change any live payment amount, payment lifecycle, wallet, PFO/PFOs balance or subscription entitlement.

## 11. Security and operations

The release baseline includes:
- Mainnet/Testnet separation for apps, credentials, databases and ledgers.
- Server-side Pi identity verification before any protected account action.
- Server-side payment verification and idempotent entitlement delivery.
- Row-level security and least-privilege service credentials.
- Passive URL inspection with strict network and resource limits.
- No private-key, seed-phrase or passphrase collection.
- Explicit feature-readiness states, audit trails and source timestamps.
- Automated tests, deployment smoke checks, incident handling and user-facing limitations.

Security controls reduce risk; they do not guarantee that an application, agent, URL or smart contract is free from defects.

## 12. Roadmap and release gates

1. Complete Pi Developer Portal registration and production URL validation for each network-specific app.
2. Verify SDK sign-in in Pi Browser on both Mainnet and direct Testnet app registrations.
3. Complete end-to-end Testnet payment, server verification, entitlement delivery, replay and cancellation tests before accepting payment for a new service.
4. Implement authenticated PFO ledger views, creator consent and marketplace settlement only after independent RLS and reconciliation review.
5. Build Community text rooms, teams, profile privacy, moderation and appeals as a separately tested portal.
6. Prototype voice rooms with WebRTC, live captions and recipient-language translation; validate language-pair quality, end-to-end latency, accessibility, privacy and fallback before enabling translated speech.
7. Implement agent-network manifests, per-agent capability allowlists, user consent, resource quotas, audit events and a local kill switch before exposing user-configurable orchestration.
8. Keep local Hermes inference on an opted-in device. Treat any distributed Pi compute adapter as blocked until the official coordinator interface is documented or an authorized pilot is available and multi-device result validation passes.
9. Add Stellar/Soroban support only through a separately versioned chain adapter after Pi-specific protocol capabilities, SDK/XDR compatibility and target-network support are verified. Upstream Stellar protocol activation alone is not evidence of Pi Mainnet support.
10. Implement trusted Pi operation provenance and a documented real-time indexer before color-coding mining, P2P or restricted wallet categories.
11. Complete legal review, Pi listing review, privacy review, accessibility review and public release evidence for all new capabilities.

## 13. Governance and change control

Changes to token status, conversion references, payment prices, creator share, reward eligibility, treasury controls and withdrawal features require versioned documentation and explicit owner approval. A draft, simulation, preview deployment or successful build is not authority to change a live balance or payment rule.

## 14. Risk statement

Users may lose access to third-party providers, encounter incorrect or incomplete source data, or receive imperfect model outputs. Pi transactions are governed by Pi Network infrastructure and may be delayed or irreversible once settled. Internal points may be changed, suspended or discontinued under published rules and must not be treated as an investment or promise of monetary value.

## 15. Document status

This is a working product whitepaper. The real-time voice and collaboration design is specified in [Community real-time voice architecture](COMMUNITY_REALTIME_VOICE_ARCHITECTURE.md). It requires legal review, localization, Pi policy review, owner approval and alignment with the actual deployed feature set before being presented as a final public whitepaper.

## 16. Current-state addendum — 2 January 2027 (main `fef2c268`, phases 28–33)

Where this addendum conflicts with earlier sections, it wins.
Disaster sensing runs on **thirteen** official free sources (USGS,
NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet, INGV, BMKG, JMA, AFAD,
Geoscience Australia, IMO Iceland, NOA Greece) with an honest
aggregate status: live only at 13/13, otherwise partial/mixed, and
regional stale-if-error data labelled cached with its capture time.
The convergence desk groups nearby signals from independent source
families under a declared, uncalibrated attention index — never a
probability, and no conflict layer is claimed without a licensed
official free feed. Polling is visibility/online-aware with unchanged
live intervals, protecting free-tier quotas without overstating
freshness. Marketplace listing intention is private | rent | sale
under the +15% ceiling; settlement and any actual sale are disabled,
and a rent/buy interest draft saved while recorded requests are
unavailable stays on the user's device only (not recorded, not
owner-visible, not binding). PFO/PFOs remain internal in-app points
only — not Pi, not an alternative currency, no exchange rate,
transfer or withdrawal. Premium is the optional one-time 0.0001 Pi /
30-day U2A pass with manual renewal. A2U, x402, transfers, wallet
signing and contract deployment are disabled; Link Sentinel sale is
closed behind its safety gates; community chat is not live yet;
The map fix (#583) is merged; the production map portal and initial
CSS/JavaScript assets passed a web smoke check, while real-phone Pi
Browser acceptance remains an owner task. News deduplication and
conservative classification (#588/#589), public edge-cache safety
including Vary bypass (#585/#590), and Hermes paired-vs-live readiness
(#586) are merged. These do not prove owner-device pairing or enable
remote execution. Phase 33 (#593) Horizon-first reader, aggregates and
archive/prune code are merged but not active in production: the three
Supabase migrations remain unapplied, indexer v13 and both cron jobs
remain active, and no archival/pruning/deletion has run. Pi Next owner
items (listing request, registration/KYC, PiNet, demo video,
screenshots/logo, validation key, real-phone test, final submission)
are not claimed done; see `PI_NEXT_SUBMISSION_2027.md`. Version stays
2.1.6 — a release bump is an owner decision.
