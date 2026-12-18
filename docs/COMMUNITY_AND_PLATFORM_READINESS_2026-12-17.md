# Community Readiness — Pi Identity Bridge

## Current status

The earlier prototype Community schema was applied to the shared Development project only. Its original prototype migration source was not present on Mainnet main; the current feature branch carries a consolidated, versioned Pi-identity migration and the Community portal implementation.

The consolidated migration is applied to Development only. It converts the empty prototype UUID/auth.users actor columns to text Pi UID subjects and replaces auth.uid() policies with issuer-bound auth.jwt()->>'sub' rules. Development RLS smoke tests passed with transient rows and a complete ROLLBACK. The post-test database contains zero rooms, members, messages, reports or moderation events.

**Mainnet Community is not enabled.** No Community schema, rooms, users, messages, Realtime policies, signing key or moderator allowlist has been applied or enabled in the Mainnet Supabase project. Mainnet remains on v2.0.42 until the separate feature PR passes review and Preview verification.

## Delivered on the isolated feature branch

- Node crypto RS256 JWT issuer helpers with a 2,048-bit minimum RSA key and deterministic public JWK kid.
- OIDC discovery and JWKS routes.
- A same-origin token endpoint that re-verifies the existing encrypted Pi session through the Pi Platform before issuing a five-minute Supabase JWT.
- An in-memory Supabase browser client. It uses the existing Pi session and does not create or persist a second email/password login.
- A text Pi UID schema for rooms, memberships, message authors, report authors and moderation actors.
- A private trusted-issuer allowlist and restrictive issuer guards across Community RLS policies.
- Public room directory, public-room join, message read/post, private Broadcast topics that send message IDs only, and canonical message re-fetch under RLS.
- Message reports, moderator-only report visibility and append-only moderation audit events.
- English, Arabic, French, Indonesian and Vietnamese Community interface copy.

## Identity and authorization

The Pi access token is not accepted as a Supabase JWT. The Next.js server verifies the existing Pi session with the Pi Platform and signs a separate, short-lived RS256 JWT. Its sub is the exact Pi UID string; role and aud are authenticated; the token includes iss, iat, nbf, exp, jti and kid.

Moderator privilege comes only from a server-side exact UID allowlist (PI_COMMUNITY_MODERATOR_UIDS) and is included in the signed app_metadata.community_role claim. An empty allowlist means no Community moderator. A user cannot self-promote through user metadata or request JSON.

The database requires both an authenticated role and a trusted, enabled issuer. Room/member/message/report/Realtime policies use the Pi UID text subject. They do not use auth.uid() because Pi UIDs are not UUIDs.

## Supabase Custom OIDC provider setup (required before live activation)

The connected Supabase tools do not expose a Custom OIDC provider registration operation. Before live activation, an authorized project administrator must:

1. Generate and store an RSA private key (at least 2,048 bits) in the encrypted Vercel Production environment as PI_SUPABASE_OIDC_PRIVATE_KEY.
2. Set PI_SUPABASE_OIDC_ISSUER=https://foresight-paths-mainnet.vercel.app in Vercel Production.
3. Open the Mainnet Supabase Dashboard → Authentication → Sign In / Providers → Third-Party Auth → Add provider → Custom OIDC.
4. Register issuer https://foresight-paths-mainnet.vercel.app and confirm discovery and JWKS validate.
5. Confirm RS256, the kid header, and the role=authenticated claim are accepted.
6. Explicitly set PI_COMMUNITY_MODERATOR_UIDS to the intended Pi UID(s), or leave it empty to keep moderation unavailable.

Do not reuse the Production private key in Vercel Preview or Cloudflare Preview. A Preview OIDC issuer/key needs its own explicit configuration and a matching Development allowlist entry.

## Voice and translation remain separate future paths

Live voice is not implemented in this Community phase. A future voice path should use WebRTC with an SFU, not database Realtime or message rows for audio transport; recording should be off by default with explicit opt-in and retention controls. Do not introduce voice cloning or store raw audio without a separate consent and privacy design.

Translation is also not implemented. The original text and locale remain canonical. The translation_consent flag is stored as false; no translation worker, translation storage, or translation charge is enabled.

## Rollout gates

Do not apply the Community schema to Mainnet, expose public rooms, enable Realtime posting, or configure production moderator roles until all of the following pass:

- PR CI, Cloudflare Preview and Vercel Preview on the exact same commit.
- A real Pi Browser sign-in and token issuance test after Supabase Custom OIDC registration.
- Supabase signature/JWKS, iss, sub, aud, role, expiry and key-rotation checks.
- Realtime private Broadcast authorization with a real Supabase Third-Party Auth token.
- Moderator allowlist approval and an operational report/moderation process.
- Mainnet schema rollout review and post-migration RLS/security checks.

The Development smoke-test rows are always rolled back; they are not seed content. No real Pioneer accounts, wallets, payment flows or Mainnet data are touched by this identity/Community feature branch.
