# Community and Platform Readiness — 17 December 2026

**Purpose:** A dated, evidence-based record of the Mainnet and Community portal state after the v2.0.37 release. This document distinguishes production functionality from UI previews and future integration plans.

## 1. Mainnet release and deployment

- Repository: `Ze0ro99/Foresight-Paths-M`, branch `main`.
- Source commit: `0f16ff689ce29c784b142af1478e5cfe13f5945ffae22fd8b3bf3d9687c61e39`.
- Published release: [v2.0.37](https://github.com/Ze0ro99/Foresight-Paths-M/releases/tag/v2.0.37).
- Vercel Production deployment: [dpl_9hP3MWE6mdXjQ3EzWnGphvrNd8yZ](https://vercel.com/ze0ro99s-projects/foresight-paths-mainnet/9hP3MWE6mdXjQ3EzWnGphvrNd8yZ), state **READY**.
- Cloudflare Primary Worker version: `baefe8e0-1191-487d-82c6-e6ac08622fe6`, 100% of primary Worker traffic.
- Cloudflare Backup Worker version: `dbef7217-482f-49d3-b7ae-7f487dbe348d`, 100% of backup Worker traffic.

The exact Mainnet CI run, Vercel staged Production deploy, Cloudflare Primary and Backup staged promotions, Hermes MCP production smoke and post-deployment release workflow succeeded for this commit. The v2.0.37 release tag exists. Vercel's production error aggregation reported no runtime error clusters in the preceding 24-hour window at the audit time.

The earlier release-candidate CI rerun failure was traced to a release-notice component still containing the 2.0.36 title while the test expected 2.0.37. The final merged release commit updated the notice title across locales; exact-head Mainnet CI then passed. This is not an outstanding failure on current `main`.

## 2. Community portal: deployed preview, not live chat

The separate repository `Ze0ro99/Foresight-community` merged [PR #10](https://github.com/Ze0ro99/Foresight-community/pull/10) to `main` at commit `4304a79d7f1cc8079bbdefefb79e8a2aa9a1a8aea71895c957c82e0b1defa16f`.

- Production deployment: [Vercel deployment](https://vercel.com/ze0ro99s-projects/foresight-community-portal/32cLLpxS7EwBRw87eGTf4dAeaczj).
- Canonical portal: https://foresight-community-portal.vercel.app/
- PR CI passed: Node tests, PostgreSQL 16 integration/RLS tests, TypeScript validation and Next.js production build.
- The preview provides Arabic/English switching, RTL/LTR layout, local room search/navigation and a guidelines view.
- Room names, participant counts, timestamps and message bodies are sample content. They are not real members, messages or live telemetry.
- The composer and report actions remain disabled. This is not an operating chat service.

The earlier PR #6 was a stale, 23-commit divergent draft based on a closed branch. It was superseded by PR #10, which was created from the current `main` and contained only the five reviewed UI/documentation/test files. PR #6 is closed, not merged.

## 3. Supabase project and free-tier constraints

The Supabase organization currently reports the **Free** plan and has two active projects:

- Mainnet: `foresight-paths-mainnet` (`zbnhrfndkonltgvwsiev`).
- Development: `foresight-paths-dev` (`mlrbbnjoczpfmbgewgrm`).

Both projects were reported `ACTIVE_HEALTHY`. Mainnet security, performance and health checks completed with no critical or warning findings. The Development project's warning-level checks returned no findings.

The Community Core SQL migration and PostgreSQL RLS integration tests are committed to `Foresight-community`, but the migration has **not** been applied to either Supabase project. The Development project is shared by existing Foresight development features; it is not a dedicated Community database. A Supabase development branch quote returned an hourly cost of `0.01344`, so no branch was created under the free-only constraint. No new Supabase project, branch, database migration, storage bucket or user record was created in this work.

The Mainnet Pi indexer had several transient `SUPABASE_REQUEST_TIMEOUT` events earlier in the 24-hour log window. Its `transactions` and `operations` cursor records subsequently reported `healthy`, each with a 100-record latest page. The scheduled indexer job showed 1,440 successful cron runs in the observed 24-hour query. Continue monitoring rather than increasing scan size or timeout budgets without evidence.

The Mainnet schema advisor includes informational `RLS Enabled No Policy` results for internal tables. These policies intentionally deny direct client access; do not add broad `anon` or `authenticated` policies simply to silence an informational finding.

## 4. Supabase December capabilities — adoption decision

### Realtime Replay

Supabase Realtime Replay became generally available on 11 December 2026. It can persist selected Broadcast messages for up to 72 hours, supports shorter `ttl` settings, and replays messages to a client joining a private channel. The free plan's published quotas are 2 million Realtime messages per month and 200 peak connections. Messages are metered per sender and subscribed recipient; a broadcast to many listeners consumes more quota.

**Planned use:** after the Pi identity bridge and private-channel RLS are tested, use Replay for short-lived text-room catch-up and room-control events. Use a bounded TTL, strict private-channel authorization and message-size/rate limits. Realtime is not an audio media plane. Do not send raw voice frames or private transcripts through Broadcast.

References:
- https://supabase.com/changelog/realtime-replay-ga
- https://supabase.com/features/realtime-replay
- https://supabase.com/pricing

### Storage Object Versioning

Supabase Storage Object Versioning is in public alpha. It is configured per bucket; older versions count toward Storage usage and Lifecycle Policies are needed to bound retention.

**Current status:** no Mainnet Storage buckets were returned in the audit, so versioning was not enabled and no empty bucket was created just to switch it on. Revisit only when a real private attachment/profile-asset feature needs a bucket, access policies, size/MIME limits, retention and deletion handling.

References:
- https://supabase.com/changelog/object-versioning-lifecycle-policies
- https://supabase.com/blog/storage-versioning

## 5. Cloudflare resource inventory and free-first decision

Cloudflare currently has two deployed Workers for this product: `foresight-paths-m` and `foresight-paths-mainnet-backup`. Both have logs and traces enabled; query-string redaction is enabled. The Primary Worker exposes the existing `workers.dev` endpoint and the configured 30-minute scheduled trigger.

- The Primary Worker's reported usage model is `standard`; this metadata alone does not prove the account's billing plan.
- No Workers KV namespaces were returned.
- R2 API discovery returned Cloudflare error `10042`: R2 must first be enabled in the Cloudflare Dashboard. No R2 bucket was created.
- No additional D1, KV, Durable Object, queue or R2 resource was created or attached as part of this work.

The existing Worker estate was left unchanged. Any future KV or Durable Object addition should have a concrete bounded use case, a free-plan quota budget, and a rollback path before provisioning.

References:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/kv/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/limits/

## 6. Identity, chat, voice and reputation activation gates

The Pi Platform authentication guide requires the backend to validate the Pi SDK access token through the Platform API `GET /me`, confirm the stable Pioneer UID, then issue the application's own session token/cookie. A Community UI state or a browser-supplied Pioneer UID is not proof of identity.

Before enabling live Community functions:

1. Implement a server-side Pi-to-Community identity bridge with short-lived, one-time portal handoff, replay protection, origin checks, rotation and revocation. Do not put Pi access tokens or Supabase secret keys in URLs or browser storage.
2. Obtain an isolated Community development database without a recurring charge, or explicitly approve a quoted cost. Do not apply Community migrations to the Mainnet database or the shared Development project as a shortcut.
3. Test actual Supabase JWT/RLS behavior for public and private rooms, bans, mutes, reports, moderation claims and private Realtime Replay channels.
4. Add privacy, retention, deletion, report escalation, appeals, rate limits and operational moderation.
5. Keep voice media on an encrypted WebRTC/SFU path with explicit microphone and translation consent. Keep recording off by default. Do not treat Supabase Realtime as an SFU.
6. Issue no reputation score, public badge, leaderboard or PFO/PFOs reward until verified events, anti-abuse checks, moderation and appeal paths are operational.

The Mainnet profile/Premium indicator remains server-verified via the existing `monthly-30d` entitlement contract. Community reputation and contribution badges are separate and remain unissued.

## 7. Parent repository source snapshots

The Mainnet `portal-source-sync.yml` workflow validates its manifest, but the latest observed run skipped the source archive and review-PR steps because the read-only `PORTAL_SYNC_READ_TOKEN` secret was not configured. This does not block the separately deployed Community portal, but it means the nine specialist repositories have not been imported as checksum-verified archives into `integrations/portal-sources`.

To enable that audit-only workflow, configure a fine-grained GitHub token or GitHub App installation token with **Contents: Read-only** access to only the nine specialist repositories, store it as the GitHub Actions secret `PORTAL_SYNC_READ_TOKEN`, and manually run the workflow. Never paste the token into chat, put it in Vercel, or place it in a browser variable. The workflow opens a review-only PR and does not merge or deploy the imported archives.

Reference: `docs/PORTAL_SOURCE_SYNC.md`.

## 8. What this update did not do

- No Mainnet or Development Supabase migration or data write.
- No Pi payment approval/completion, entitlement change, wallet signing, transfer, payout, x402 settlement or PFO/PFOs balance mutation.
- No Cloudflare Worker code, bindings, routes, secrets or schedules changed.
- No new paid service, Supabase branch, Storage bucket, Cloudflare KV namespace, D1 database, Durable Object or R2 bucket provisioned.
- No live chat, audio stream, translation, team or reputation service was declared active.
