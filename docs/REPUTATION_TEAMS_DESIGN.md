# Reputation, teams and weekly leaderboards — design

Status: scoring engine implemented (`lib/reputation-teams.mjs`) and wired to
its first production verified-event source: published agent-marketplace
listings via `GET /api/community/reputation` (`lib/reputation-event-feed.mjs`,
deduplicated by listing id, public creator label only — never raw Pi UID).
Points exist only when verified events exist; with zero published listings
the board is honestly empty. Other event kinds await Community OIDC.

- Events: verified report, evidence review, supported proposal, published
  listing, accepted help answer; penalties for upheld moderation/spam.
- Every event requires verified Pi identity, a timestamp and anti-abuse
  review; unverified or out-of-window events score zero.
- Weekly leaderboard and team (clan/company) boards aggregate verified
  points in a fixed 7-day window. Teams share visibility, not funds.
- Points are a display score. They are not Pi, not PFO/PFOs, and create no
  payout, rental discount or reward claim until a separately reviewed
  economy release with owner approval.
- Activation gates: Community OIDC identity, event producers with
  idempotency keys, anti-abuse review queue, appeal path, privacy notice.
- Takedown: `lib/listing-takedown.mjs` — draft → submitted → under review →
  owner notified → counter-notice → reviewer decision. Nothing hides a
  listing automatically.
