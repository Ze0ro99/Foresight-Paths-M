# Pi Identity Bridge and Community Portal

## Status

- The identity bridge implementation and Community Pi-UID schema are under review in a dedicated feature branch.
- The consolidated schema and RLS migration has been applied to the shared Development project only and verified with a rollback-only PostgreSQL authorization smoke test.
- No Community tables, identity provider, signing key, moderator allowlist or chat/voice feature has been enabled in Mainnet.
- The application continues to use one Pi Browser sign-in session. The bridge does not create a second email/password session.

## Identity model

1. The existing HttpOnly encrypted Pi session cookie is read by \`getPiRequestIdentity()\`.
2. The server re-verifies the Pi access token against the Pi Platform identity endpoint and checks the stored Pi UID.
3. The server issues a short-lived RS256 JWT (five minutes) with \`kid\`, \`iss\`, \`sub=<Pi UID>\`, \`aud=authenticated\`, and \`role=authenticated\`.
4. A public JWKS endpoint exposes only RSA public parameters. The private key is read from the encrypted server environment variable \`PI_SUPABASE_OIDC_PRIVATE_KEY\`.
5. Moderator access is derived only from the server-side \`PI_COMMUNITY_MODERATOR_UIDS\` allowlist, and is embedded in signed \`app_metadata.community_role\`. No client-supplied role, username or UID is trusted for authorization.
6. The browser Supabase client obtains the token from the same-origin, no-store token endpoint through the Supabase \`accessToken\` callback. It does not persist a second Supabase session.

## Supabase Custom OIDC provider setup (required before live activation)

In the Supabase Dashboard for the target project:

1. Open Authentication → Sign In / Providers → Third-Party Auth.
2. Add a Custom OIDC provider.
3. Use issuer URL \`https://foresight-paths-mainnet.vercel.app\`.
4. Confirm discovery resolves at \`/.well-known/openid-configuration\` and the public JWKS resolves at \`/.well-known/jwks.json\`.
5. Confirm RS256 and the \`kid\` header are accepted and the JWT has \`role=authenticated\`.
6. Do not register the issuer until the production signing key is generated and stored as an encrypted Vercel environment variable. Never place a private key in source control, the browser, Supabase SQL, or a public key variable.

Supabase verifies JWT signatures through the issuer JWKS. Pi UIDs are opaque text values, so Community RLS reads \`auth.jwt()->>'sub'\`; it must not call \`auth.uid()\` or cast a Pi UID to UUID.

## Database and RLS

The Community migration:

- uses text Pi UID columns for room owners, memberships, message authors, report authors and moderation actors;
- trusts only issuers listed in the private \`community_trusted_issuers\` table;
- adds restrictive issuer-guard policies to each Community table;
- supports public/private rooms, open/locked/archived states, public self-join to open rooms, and active-member posting;
- keeps reports scoped to the reporter and trusted moderators;
- records moderator actions in an append-only audit table;
- authorizes private Realtime Broadcast topics named \`community:room:<uuid>\` through the same room membership/posting predicates.

The Development smoke test confirmed: a member can join and post as their own Pi UID; an attempted author-ID spoof is rejected; an untrusted \`iss\` cannot read Community rows even when the token claims \`role=authenticated\` and a moderator role; a trusted, server-signed moderator claim can hide a message and create its audit event; audit rows cannot be updated. Test rows were rolled back.

## Community UI scope

- Directory of public open/locked rooms.
- Pi-session sign-in using the existing application identity.
- Join a public open room, read messages, post as the verified Pi UID and report a message.
- Private Realtime Broadcast sends only a message ID; every receiving client fetches the canonical message row under RLS.
- The original message and locale remain canonical. Translation is not implemented or charged in this phase.
- No DMs, reputation points, leaderboards, agent actions, wallet access or voice recording.

## Rollout gates

Do not apply the Community schema to Mainnet or open public rooms until all of the following are complete:

- The RSA key is generated and deployed as an encrypted Vercel Production secret.
- The Custom OIDC issuer is registered in the Mainnet Supabase project's Third-Party Auth configuration.
- Production discovery, JWKS signature validation, audience/role/sub/iss claims and token expiry are verified using a real Pi session.
- A moderator UID is supplied and explicitly added to the server-side allowlist, or the moderator list remains empty.
- Realtime private Broadcast tests pass using the real Supabase-issued Third-Party Auth integration.
- Abuse/report workflow and moderation coverage are operational.

The Preview branch must not share the Production private key. Preview remains blocked/fail-closed until a separate preview issuer/key is deliberately configured.
