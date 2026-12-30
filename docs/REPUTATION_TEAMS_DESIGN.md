# Reputation, teams and weekly leaderboards — design

Status: scoring engine implemented (`lib/reputation-teams.mjs`), issuance
**not** live. Points exist only when verified community events exist.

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
