# Pi Single-Session Handoff — Security Design

**Status:** design and rollout contract only. No handoff endpoint, assertion issuer, portal session, new database object, or production environment variable is enabled by this document.

**Target:** issue #318. The Mainnet platform remains the only authority for Pi token verification and canonical identity.

## 1. Current baseline and gap

The platform host currently verifies the Pi access token against the official Pi Platform API, compares the verified UID to its encrypted session cookie, and keeps that cookie host-only and HttpOnly. In-app routes share the host session through the root session provider.

A cookie scoped to the platform host cannot be read by independent portal domains. Widening the cookie domain, copying the Pi access token to another portal, or asking a portal to trust a browser-supplied UID/wallet address would weaken the current security boundary. Each standalone portal must therefore establish its own narrowly scoped local session through a server-mediated handoff.

## 2. Proposed browser handoff

1. Each portal has a server-registered `client_id`, exact HTTPS origin, network, audience, allowed scopes and status. The browser cannot register an origin or select an arbitrary callback URL.
2. The portal creates a cryptographically random state value and opens the platform's top-level handoff page in a popup. The URL may contain only a public `client_id` and a non-secret CSRF state value. It must never contain a Pi access token, handoff code, signed assertion, cookie, UID, wallet address or entitlement.
3. The platform validates the registered client, network and portal origin, reads its own HttpOnly host session, then re-verifies that session's Pi token with Pi Platform and compares the verified UID with the session UID.
4. The platform creates a short-lived, random, single-use opaque code. Only a SHA-256 digest is persisted. The record is bound to client ID, exact origin, network, state digest, canonical session ID, subject UID, issue/expiry times and an unused state.
5. The platform sends the opaque code and state to the opener using `window.postMessage` with the exact registered `targetOrigin`. The portal accepts messages only from the exact platform origin and only when the state matches. Wildcard `*` origins are prohibited.
6. The portal forwards the code to its own backend over its same-origin API. The portal backend redeems it server-to-server using its registered client credential. The platform atomically checks expiry, audience, network, state, session validity and unused status, then consumes the code exactly once.
7. Only the server-to-server exchange returns a short-lived signed assertion. The assertion uses an asymmetric signing key with `kid`; it is never sent to the browser. Claims are limited to `iss`, `aud`, `sub` (verified Pi UID), `iat`, `exp`, `jti`, `network`, `session_id` and the minimum approved profile scope. No Pi token, wallet address, payment record or entitlement is included by default.
8. The portal backend verifies signature, key ID, issuer, exact audience, expiry, issue time, network and expected client. It creates its own `Secure; HttpOnly; SameSite=Lax; Path=/` host-only portal cookie and stores only the canonical subject/session reference and minimal claims. It does not persist the assertion as a browser-readable token.

The one-time handoff code is itself a temporary credential. Keep its lifetime at or below 60 seconds, store only a keyed or SHA-256 digest, compare state in constant time, rate-limit issuance/redemption, and never include the code in URLs, logs, analytics, referrers, error text or browser storage.

## 3. Replay, revocation and logout

A signed assertion alone does not prevent replay. The one-time code must be consumed atomically in durable storage. The canonical host session also needs a revocation record or monotonically increasing session version; the current encrypted cookie alone has no central revocation lookup.

Central logout must revoke the canonical session and invalidate all outstanding codes. For immediate cross-portal invalidation, protected portal actions must consult a host introspection endpoint or an equivalent shared revocation check. A locally cached portal cookie without an online revocation check provides bounded expiry, not immediate logout. The implementation must choose and test one explicit guarantee; it must not promise immediate global logout without the check.

Use a dedicated private-schema handoff/session store with RLS enabled and no Data API grants to `anon` or `authenticated`. Only the platform server's narrowly scoped service-side operations may issue, consume, revoke or inspect records. Do not reuse payment-intent, wallet, subscription, entitlement, community or points tables for session state.

## 4. Required assertion validation

The issuer and every portal verifier must reject:

- missing/invalid signature, unknown `kid`, wrong issuer or wrong exact audience;
- expired assertion, future issue time outside a small clock-skew allowance, excessive lifetime, missing `jti` or missing session reference;
- wrong network or app registration, including Mainnet/Testnet cross-use;
- replayed handoff code, replayed assertion `jti`, mismatched state or origin;
- revoked/expired canonical session, disabled portal registration or unapproved scopes;
- any request attempting to override UID, username, wallet, profile, network, role or entitlements from browser-provided fields.

The Pi UID is derived only from the platform's server-verified Pi response. Username is display-only. Wallet address is not required for identity and must not be forwarded unless a separately reviewed wallet-specific feature explicitly needs it.

## 5. Network separation

Mainnet and Testnet require separate Pi app registrations, issuer identifiers, key pairs, registered origins, client credentials, storage namespaces and deployment secrets. No fallback across networks is permitted. A Mainnet handoff code/assertion must fail in Testnet and vice versa.

Testnet is the first rollout target. Before the first endpoint is enabled, verify the exact registered Pi Testnet app URL and app ID in the Pi Developer Portal and provision the separate server-only signing and client credentials. The currently documented `PI_TESTNET_*` variables being present in source examples does not prove that the corresponding secrets or Developer Portal registration exist.

## 6. Portal authorization contract

A specialist portal receives only the minimum identity context needed for its own feature. It must not query or mutate platform payment intents, receipts, subscriptions, wallet signing material, internal accounting or PFO/PFOs balances directly. Protected service calls go through the main host's server-verified, audience-scoped API contract. A read-only portal may remain public and should not be forced to authenticate if it does not need user data or privileged actions.

Every portal must declare its origin, network, allowed scopes, data classes and protected actions before the platform issues any context for it.

## 7. Required automated tests

Unit and integration tests must cover:

- exact origin allowlist, wrong origin, malicious subdomain, scheme/port mismatch and wildcard-origin rejection;
- invalid signature, unknown key ID, key rotation, wrong issuer and wrong audience;
- expiry, future issue time, excessive token lifetime and clock-skew boundaries;
- single-use code redemption under concurrent requests, duplicate `jti`, state mismatch and replay;
- revoked session, central logout, portal disabled status and host introspection unavailable;
- Mainnet/Testnet isolation and rejection of cross-network replay;
- missing or forged browser UID, username, wallet address, role, scopes and entitlement;
- missing host session, Pi Platform unavailable, invalid Pi token and UID mismatch;
- no token/assertion/code in URLs, browser storage, logs, analytics, error messages or rendered HTML;
- portal-server cookie flags, short expiry and server-side-only assertion handling.

Pi Browser acceptance must cover sign-in once on the host, opening every registered eligible portal without a second Pi prompt, central sign-out, expired sessions, network mismatch and host outage.

## 8. Rollout gates

1. Confirm exact Testnet app registration, canonical host URL, portal origins, and isolated Testnet storage. No assumptions based on a source-code example or an old preview URL.
2. Implement the private storage migration and atomically consumed RPCs in Development/Testnet only; run Supabase security/performance/health advisors and concurrency tests.
3. Implement host issuer/exchange/introspection/revocation endpoints behind a disabled-by-default feature flag. Keep the existing host-only cookie unchanged.
4. Integrate one pilot portal backend (start with the read-only PFO Wallet portal) through a PR. Keep Mainnet and Testnet projects and secrets separate.
5. Complete the complete test matrix and Pi Browser manual acceptance. Then review and approve a Mainnet migration/secret rollout separately.
6. Register remaining portals individually; do not enable an origin merely because it shares the same owner or codebase.

## 9. Explicit exclusions

This work does not change Pi payment approval/completion, the 0.0001 Pi / 30-day Premium pass, payment receipts, subscriptions, entitlements, wallets, seeds, signing, A2U, transfers, x402, PFO/PFOs accounting, agent execution, voice services or production data.

No public tool invocation or browser-side bearer credential is part of the handoff protocol.
