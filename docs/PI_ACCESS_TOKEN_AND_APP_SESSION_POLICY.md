# Pi Access Token and Foresight App Session

## Token ownership

Foresight Paths does not mint, fabricate, refresh, or impersonate a Pi Access Token. Only the Pi SDK Pi.authenticate() returns the Pioneer access token. The browser sends that opaque access token to the same-origin /api/pi/auth endpoint.

The backend verifies it against the official Pi Platform API endpoint GET https://api.minepi.com/v2/me using Authorization: Bearer with the user access token.

Only the UID and username returned from this verified Platform API response are trusted. The UID and username returned directly from the browser SDK are presentation-only and ignored by the backend.

## Application session

After successful /v2/me verification, the backend seals the access token and verified UID/username into an AES-256-GCM encrypted, HttpOnly, Secure, SameSite=None cookie. This is a Foresight application session, not a Pi-issued token. Its lifetime is capped at 24 hours.

Protected server routes re-verify the stored Pi access token against /v2/me and compare the newly verified UID with the UID sealed in the application session. If Pi rejects the token, the application cookie is cleared and the Pioneer must sign in again through Pi Browser. Do not invent a refresh token or silently extend a rejected token.

## Pi SDK scopes

- Base sign-in requests username only.
- The payments scope is requested only by an explicit payment flow when the Pi SDK requires it.
- The wallet_address scope is requested only when a Pioneer opens a wallet-address feature that needs it.
- The in_app_notifications scope is requested only by an explicitly enabled notification action.
- Do not request wallet address at ordinary login merely to display a profile. Never ask for a Pioneer passphrase or private key.

## Payment flow

U2A checkout is a separate, user-initiated Pi SDK operation. The frontend passes only payment ID/transaction ID callbacks to the backend. The backend uses the server-only Pi API key to approve and complete the payment. Entitlements are granted only after successful server-side completion and payment readback. Never grant an entitlement on a frontend callback alone.

A2U is not enabled merely because an app has an incoming Multisig wallet. App eligibility and authorization must be separately verified. The internal PFO points ledger is not a Pioneer Pi wallet.

## Current project checks

- /api/pi/auth GET validates the encrypted session by calling /v2/me again.
- /api/pi/auth POST accepts only accessToken; client-supplied UID/username fields are ignored.
- /api/pi/auth DELETE clears both the unified session cookie and legacy OAuth cookie.
- Pi verification uses user-scoped Bearer authentication, not the server API key.
- No refresh_token field or home-grown Pi token issuer is used.