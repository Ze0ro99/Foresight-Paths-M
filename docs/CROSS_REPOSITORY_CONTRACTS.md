# Cross-Repository API, Data and Event Contracts

## 1. Identity contract

- Primary user identifier: verified Pi UID (`pi_uid`) returned by the server-side Pi Platform API verification flow.
- Never trust a browser-supplied UID, username or wallet address as identity evidence.
- Specialist services accept a short-lived server-issued user context or signed internal assertion from the platform host. They do not accept arbitrary client-supplied identity claims.
- Only the platform host verifies Pi access tokens and owns session-cookie creation/rotation.
- Each service sees only the minimum fields required for its task. Do not copy profile email/phone or Pi credentials into domain schemas.

## 2. Network and environment contract

Required deployment variables (names are illustrative and must be mapped to the host's actual environment configuration):

```text
APP_ENV=development|testnet|mainnet
PI_NETWORK=testnet|mainnet
PI_APP_ID=<environment-specific registered app>
PLATFORM_API_BASE_URL=<environment-specific host>
SUPABASE_URL=<environment-specific project>
SUPABASE_ANON_KEY=<public client key only, when required>
SUPABASE_SERVICE_ROLE_KEY=<server-side secret only>
```

- Fail closed if `APP_ENV` and `PI_NETWORK` disagree.
- Mainnet secrets are not reused in Testnet, and vice versa.
- Never place service-role or Pi Server API keys in browser bundles, public CI logs, or client-readable configuration.
- Testnet and Mainnet have separate Pi app registrations because the selected network is fixed on registration.

## 3. Pi payment contract

All portals invoke the platform payment gateway; they do not settle Pi payments independently.

1. Portal requests a server-generated product/checkout quote with a product key, amount, network and idempotency key.
2. The host verifies the product is allowed in that network and the current user is authenticated.
3. Pi SDK starts the Pioneer-authorized U2A flow.
4. Host backend validates the Pi payment record, UID, direction, network, amount, memo/metadata and destination before approval.
5. Host backend performs completion and reads the payment back from Pi's Platform API.
6. The entitlement/ledger transaction is committed only after server-confirmed completion.
7. Retries are idempotent; incomplete or failed payments never grant an entitlement.
8. Cancellation/refund/reconciliation is recorded through compensating audit entries.

A specialist service must never:
- mark a Pi payment complete based on a frontend callback alone;
- grant access because a client says a payment succeeded;
- store Pi Server API keys or signing seeds;
- change an existing receipt/entitlement, payment amount or wallet address during repository extraction.

## 4. Entitlement contract

The platform returns an authenticated, user-scoped entitlement response:

```json
{
  "subject": "verified-pi-uid",
  "product": "premium|chat_translation|other-versioned-product",
  "status": "active|expired|revoked|pending",
  "starts_at": "ISO-8601",
  "expires_at": "ISO-8601",
  "source": "verified-pi-u2a",
  "policy_version": "semver-or-policy-id"
}
```

This is a contract example, not a real user record. Services cache it only briefly and re-check at the point of a protected action. Existing Premium and subscription entitlements remain untouched.

For the requested chat translation product, the proposed quote is 0.000001 Pi/day for 1–1,000 days, computed as 10 stroops per day. Keep this product distinct from Premium; validate Pi's amount acceptance and Testnet behavior before activation.

## 5. Internal accounting contract

Use explicit typed units. Do not store ambiguous `balance`, `points` or `value` fields without a unit:

- `pi_stroops`: integer amount used for Pi payment accounting.
- `pfos_points`: integer internal application points.
- `pfo_accounting_units`: internal PFO accounting denomination.
- `fpo_legacy_units`: legacy FPO accounting denomination.

Rules:
- No implicit conversion between Pi, PFOs, PFO and FPO.
- No client-side balance increments.
- Every point credit/debit has an append-only ledger row, reason code, source event, policy version and idempotency key.
- The balance is a projection of ledger entries, not an editable source of truth.
- PFOs rewards are not Pi transfers or on-chain token issuance.
- A payment of Premium does not create PFOs points.
- If an approved token/point program is introduced later, it requires its own formal network, policy, issuance and redemption design.

## 6. Domain ownership and event envelope

Recommended internal event envelope:

```json
{
  "event_id": "uuid",
  "event_type": "agent.review.submitted",
  "event_version": 1,
  "occurred_at": "ISO-8601",
  "producer": "pfo-agent-economy",
  "subject_pi_uid": "verified-id",
  "correlation_id": "uuid",
  "idempotency_key": "string",
  "payload": {}
}
```

- Events are emitted through a durable outbox owned by the producer.
- Consumers deduplicate by `event_id`/idempotency key.
- Retry with bounded backoff; poison events go to a dead-letter table with operator visibility.
- No service writes directly into another service's tables.
- Only versioned event payloads and minimal required personal data are shared.
- Sensitive event payloads are encrypted or omitted; never publish private message content to analytics.

## 7. Service endpoint families

| Service | Host-integrated API family | Minimum data to return |
|---|---|---|
| Wallet | `/api/portals/wallet/v1/**` | Separate Pi amount and internal point/accounting-unit projections, ledger receipt refs, freshness |
| Intelligence | `/api/portals/intelligence/v1/**` | Source ID, observed/published times, location provenance, evidence tier, freshness and uncertainty |
| Link Sentinel | `/api/portals/link-sentinel/v1/**` | Authorized target scope, finding ID, severity, evidence, safe remediation and validation status |
| Scenario Studio | `/api/portals/scenario-studio/v1/**` | Horizon, source set, evidence tier, assumptions, scenario weights, calibration flag |
| 4D Observatory | `/api/portals/pi-4d/v1/**` | Tx/operation provenance, ledger/time, sample coverage, observed latency and unknown classifications |
| Agent Economy | `/api/portals/economy/v1/**` | Owner consent, listing version, price unit, rating provenance and ledger receipt reference |
| Cyber Defense | `/api/portals/cyber/v1/**` | CVE/source provenance, affected asset evidence, playbook controls and deployment state |
| Hermes Hosting | `/api/portals/hermes/v1/**` | User-owned device health, runtime capabilities, consent and resource boundaries; no provider key |
| Community | `/api/portals/community/v1/**` | Room/team scope, moderation state, original-language metadata and translation status |

These are proposed route namespaces, not assertions that the endpoints already exist.

## 8. Error and freshness contract

Every read model returns:
- `status`: `connected`, `partial`, `stale`, `unavailable` or `restricted`;
- `observed_at` and `source_updated_at` where known;
- `coverage` and `sample_window` when results are sampled;
- `limitations[]` for missing upstream feeds, delayed indexing or heuristic outputs.

No service substitutes fabricated zeroes or synthetic observations for unavailable providers. Distinguish a true zero result from an unavailable feed.

## 9. Community, translation and teamwork

- Store the original message as source content; display translation as a derived view with a locale label and provider/status metadata.
- If translation fails, show the original content and preserve message ordering/attachments.
- The locale comes from explicit user preference first, then device locale as a default.
- Team revenue share uses an immutable eligible-membership snapshot for each distribution period; equal shares are calculated over that snapshot and written as auditable internal accounting entries.
- Apply message reporting, user blocking, anti-spam/rate limits, moderator tools, retention controls and a documented appeal path.
- Never solicit or display wallet passphrases, private keys or unnecessary personal information in chat.

## 10. Reputation and rewards

- Agent/contract rating and user reputation are separate metrics.
- Rating records contain subject, reviewer, timestamp, review type, verified-use reference (if any), moderation state and anti-abuse decision.
- Weekly leaderboard records are snapshots, not a mutable ranking table that can silently rewrite history.
- Achievement badges have deterministic criteria and a versioned policy.
- PFOs rewards are credited only through the wallet's approved internal ledger. No direct writes to balance projections are allowed.
