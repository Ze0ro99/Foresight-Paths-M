# Opsaeden — Intelligence Operations Director

**Implementation status:** read-only control room staged in the D1/Payments branch. AI actuation, payments, contract deployment and automated agent execution remain disabled.

## Role

Opsaeden is the operator-facing coordination view for Foresight Paths. It consolidates the health and readiness of existing system components and produces explicit recommendations for the team. It is not an autonomous wallet operator, payment approver, deployer, or unrestricted agent.

The control room is available at `/portals/opsaeden` and its authenticated read-only endpoint is `GET /api/opsaeden/ops/overview`.

## Signals

- **Pi Mainnet Horizon:** latest ledger sequence and close time, with a freshness status based on the age of the latest ledger.
- **Supabase PostgreSQL data plane:** server-side REST reachability probe. A Management API `ACTIVE_HEALTHY` label is not treated as proof that PostgreSQL accepts queries.
- **Private Cloudflare D1:** presence/readiness of the service ledger and an aggregate count of verified chain-evidence rows. No payment detail, Pi UID list, wallet address or financial amount is returned.
- **Public D1 cache:** only allowlisted public news/hazard/KEV/source datasets, with row counts and latest observation time. Stale and uninitialized datasets are distinguished.
- **Workers AI:** presence of the AI binding, shared Durable Object limiter binding, explicit provider feature flags, and configured per-Pioneer limits.
- **Payments and subscriptions:** independent subscription maintenance, service checkout, D1 service ledger, reward campaign and receiving-wallet readiness.
- **Agents:** Mainnet stays read-only simulation and catalogue drafts; no live cloud-agent execution or Hermes reward payout is implied.

## Readiness index

The 0–100 score is a deterministic operational checklist, not an economic risk score or a probability forecast. The component weights are visible in the API implementation and only measure:
- Pi Horizon freshness.
- Supabase data-plane reachability.
- D1 service-ledger schema readiness.
- Production public-cache schema/data readiness.
- Workers AI plus shared limiter readiness.
- App wallet address and Pi Platform server-key presence.

The control room explicitly reports that economic-collapse probability is **not calibrated**. Foresight must not publish a numerical collapse probability until a validated statistical model, ground-truth labels, backtesting, calibration curves and uncertainty intervals are available.

## Recommendations and safety

Opsaeden recommendations are read-only text for the team. No UI action or endpoint invokes payment approval/completion, transfers Pi, grants subscriptions, applies migrations, edits Worker variables, deploys code, runs agents, or publishes contracts.

Before any such capability is introduced, it must use a dedicated human approval flow, least-privilege credentials, idempotency, audit events, rollback and a separate acceptance test.
