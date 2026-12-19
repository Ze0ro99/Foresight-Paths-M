# Mainnet Observatory private Realtime Broadcast

## Current rollout state

The client implementation and database migration are present as source only. Mainnet Realtime is **not activated** by this change. `NEXT_PUBLIC_OBSERVATORY_REALTIME_ENABLED` is absent/false by default, and the existing 90-second Global Sense / 60-second Pi observatory / 60-second Neural 4D polling remains the active fallback.

Before activation, the following must all be completed and independently accepted:

1. Apply the prerequisite Community Pi OIDC identity migrations to a non-production environment first; register the exact issuer from `PI_SUPABASE_OIDC_ISSUER` (or the canonical application origin) with Supabase Third-Party Auth and verify the published JWKS.
2. Verify the signed Pi access token bridge end-to-end using the existing HttpOnly Pi session, `sub` equal to the verified Pi UID, `role=authenticated`, trusted `iss`, five-minute expiry, session refresh and logout invalidation.
3. Apply this migration only after its dependency exists, and verify the private `realtime.messages` SELECT policy with an authenticated Pi identity and a rejected anonymous/unknown issuer.
4. In Supabase Realtime Settings, disable **Allow public access** before using private channels. That project-level setting is not changed by this SQL migration.
5. Verify channel authorization and the six statement-level triggers in a non-production environment; confirm no private user, wallet, payment, receipt, entitlement, referral or agent-run data is broadcast.
6. Confirm budget/usage and cross-worker behavior, then separately approve a deployment with `NEXT_PUBLIC_OBSERVATORY_REALTIME_ENABLED=true`.

## Channel and message contract

- Topic: `observatory:aggregate:mainnet`.
- Channel: private Broadcast, authorized by the server-signed Pi OIDC JWT. The client refreshes that five-minute token before expiry via `realtime.setAuth()`.
- Event: `observatory.dataset.changed`, schema version 1.
- The envelope contains event ID, source ID, event type, observed/source/ingested timestamps and a transaction sequence.
- Payload contains only a whitelisted dataset key, changed-row count and (for public Pi chain activity only) the maximum indexed ledger sequence.
- No raw row, account address, UID, wallet, amount, payment receipt, subscription, entitlement, moderation or agent result is sent.
- Database triggers are statement-level, not row-level; a bulk ingest produces one aggregate invalidation event per statement.

## Client behavior

The shared subscription manager creates one private channel for all mounted views. It validates the event schema, deduplicates event IDs, rejects stale or out-of-order messages, uses bounded exponential reconnect with jitter, and pauses when the page is hidden. Subscribers re-fetch the existing read-only API endpoints; the Broadcast payload is never used as a data-row substitute.

Global Sense hazard invalidations call a dedicated `/api/global-sense/snapshot` read-only endpoint that reads the previously persisted hazard cache only. The event handler does not call the full upstream refresh/ingestion route; USGS/EMSC/GDACS/EONET refresh and persistence remain in the existing bounded 90-second/manual ingestion path. The Pi Mainnet Observatory and Neural 4D heartbeat refresh only for public indexed Pi-chain invalidations. Agent Activity remains a timeline of persisted workbench runs; it is not represented as an autonomous live stream.

## Migration safety

The migration requires `private.community_is_pi_identity()` and `realtime.messages` to exist. It does not add any table to `supabase_realtime`, alter RLS on source tables, publish private source rows or add a client INSERT policy. It must not be applied to Mainnet until the Community OIDC prerequisite and the dashboard private-channel setting are verified and separately approved.

