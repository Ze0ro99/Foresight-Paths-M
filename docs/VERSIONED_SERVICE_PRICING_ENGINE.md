# Versioned Service Pricing Engine

**Status:** Pricing architecture proposal; quote-only. No production tariff or payment activation is included.  
**Settlement unit:** Pi, represented as integer stroops at every server boundary.  
**Policy owner:** Platform owner; specialist portals may submit usage evidence but never set or mutate the platform tariff.

## 1. Goals and non-goals

The pricing engine should make the cost basis of each service explainable, predictable and testable. It must distinguish a public-data request, an entitled feature, a local-device workload and a metered hosted service.

The engine is not a live exchange-rate oracle, an investment/pricing prediction model, a wallet, a payment processor or a PFO/PFOs converter. It must not silently enable a price, change an active product or charge a Pioneer. Until a tariff version receives explicit approval and passes the release gates below, the engine returns a non-binding estimate or `pricing_unavailable`.

## 2. Canonical product catalogue

| Product / capability | Current documented amount | Status | Boundary |
|---|---:|---|---|
| Premium Mainnet access | 1,000 stroops = 0.0001 Pi / 30 days | Existing product | Manual renewal; preserve the current product key, receipts, entitlement policy and amount. This specification does not edit it. |
| Link Sentinel public URL inspection — new purchases | 300 stroops = 0.00003 Pi / completed use | Implemented in current application code; Mainnet checkout disabled | Historic 500-stroop intents remain immutable. The live Mainnet constraint/RPC still enforce 500 because the forward 300-stroop migration is pending; do not enable checkout until backup/restore, isolated migration testing, Testnet wallet acceptance/read-back and fresh Horizon fee viability pass. |
| Community text translation | 10 stroops = 0.000001 Pi / selected day | Proposed in cross-repository contract | Not enabled; validate Pi Testnet acceptance, UX, entitlement and moderation before release. |
| Voice-room live translation | No approved amount | Design proposal | No charge until actual media/model capacity, consent, language support and operating cost are measured and a tariff is approved. |
| Agent and contract marketplace | No active settlement price | Draft catalogue/economics | Quotes may show estimated resource units; seller pricing, platform share and settlement remain disabled until separate approval. |
| Intelligence, news, scenario, cyber-defense and 4D observatory | No separately verified per-action tariff in the current release evidence | Product/entitlement decision required | Do not invent per-request charges. Display existing access status and request approval before creating separate tariffs. |
| Hermes local inference | No Foresight-hosted inference tariff | Opt-in local workload | Work runs on the user's own device and consumes its resources. Do not imply free hardware, Pi Node rewards or hosted model usage. |

Pi network transaction fees are distinct from the service tariff. Display them separately using the current Pi wallet/platform quote. Never add an invented fixed network fee to a service price.

## 3. Metered cost inputs

Each service adapter emits a bounded, versioned usage record. Prefer aggregated counters over raw content.

- `cpu_ms`: measured server CPU time for the operation.
- `memory_mb_seconds`: provisioned memory multiplied by execution duration.
- `egress_kib`: outbound network data attributable to the request.
- `storage_mb_days`: storage retained for the service, only where retention is disclosed and approved.
- `upstream_calls`: count of provider calls; include a rate only where a documented provider cost or quota value is available.
- `media_seconds`: media-processing duration for voice services.
- `participant_minutes`: room occupancy used by the media relay, if a hosted SFU is actually deployed.
- `model_compute_units`: measured model runtime units, with model/runtime version and execution placement.

A missing or untrusted measurement is not zero. Mark the quote `estimated` or `unavailable` and disclose the missing input. Do not infer compute from a heartbeat, client timer, requested token count or self-reported worker counter.

## 4. Deterministic quote formula

All rate inputs are versioned integer tariff parameters. A service tariff may define:

```text
resource_cost_stroops =
    base_stroops
  + ceil(cpu_ms * cpu_rate_stroops_per_ms)
  + ceil(memory_mb_seconds * memory_rate_stroops_per_mb_second)
  + ceil(egress_kib * egress_rate_stroops_per_kib)
  + ceil(storage_mb_days * storage_rate_stroops_per_mb_day)
  + ceil(upstream_calls * upstream_rate_stroops_per_call)
  + ceil(media_seconds * media_rate_stroops_per_second)
  + ceil(model_compute_units * model_rate_stroops_per_unit)

with_margin = resource_cost_stroops
  + ceil(resource_cost_stroops * margin_bps / 10_000)

rounded = ceil(with_margin / billing_step_stroops) * billing_step_stroops

quote_stroops = min(max(rounded, minimum_stroops), maximum_stroops)
```

Only dimensions enabled for that product are included. Rates, margin, minimum, maximum and billing step are owner-approved policy values, not model-generated values. An unset rate, missing metering, expired policy or failed integrity check must fail closed and must not create a payable checkout.

For bundle/entitlement products, use a fixed, versioned tariff rather than charging each internal API call. This prevents duplicate charges when a single user action fans out to several internal services.

## 5. Dynamic adjustment rules

Dynamic pricing is permitted only as a transparent, capped adjustment to a published tariff version:

- Use measured service capacity, resource consumption and provider quota pressure; do not use a user's identity, country, language, device value, wallet balance, reputation or willingness to pay.
- Never price from speculative demand, model confidence, market sentiment, Pi spot price or PFO/PFOs balance.
- Publish the base tariff, included units, adjustment reason, minimum/maximum and effective date before checkout.
- Keep quotes stable for a documented validity window; re-quote after expiry and require a fresh user confirmation if the amount changes.
- Cap every adjustment with a versioned upper bound; when capacity or source cost cannot be verified, return unavailable rather than adding an arbitrary surcharge.
- Do not apply retroactive changes to completed payments, issued credits, active entitlements or an existing confirmed checkout intent.

## 6. Quote API contract

A quote response is advisory and does not create a payment:

```json
{
  "quote_id": "uuid",
  "product_key": "link-inspection",
  "policy_version": "link-inspection-300-stroops-draft",
  "status": "estimated",
  "network": "Pi Network",
  "amount_stroops": 300,
  "amount_pi": "0.00003",
  "billing_unit": "completed_use",
  "usage": {
    "cpu_ms": null,
    "egress_kib": null
  },
  "assumptions": ["Application tariff is 300 stroops; Mainnet database migration and Pi Testnet wallet acceptance remain pending"],
  "expires_at": null,
  "payable": false
}
```

The example is a schema illustration, not a live quote or payment intent. The server must bind the eventual checkout to a specific approved product and policy version, re-check the exact amount and user/network, and keep Pi's server-side approval/completion/read-back flow in the platform payment gateway. A client cannot submit an arbitrary amount or mark a payment complete.

## 7. Financial and product invariants

- Store Pi amounts as integer stroops; use decimal strings only for display and API transport where required.
- Never convert Pi into USD or an internal points unit in this service.
- PFO and PFOs remain separate internal accounting units; this pricing engine cannot mint, debit, reserve, transfer or redeem them.
- No specialist portal can write wallet balances, payment intents, receipts, entitlements or tariff policy.
- A quote, recommendation, estimate or generated agent plan is not a checkout or proof of payment.
- Premium remains at its existing 1,000-stroop 30-day manual-renewal product; this proposal does not modify it.
- Existing receipts and active entitlements are immutable historical facts; do not migrate, rewrite, replay or backdate them to change a price.

## 8. Privacy, safety and reliability

Use aggregate metering with request IDs and idempotency keys. Do not meter or log raw private messages, audio, transcripts, Pi tokens, wallet identifiers, URLs with credentials or query-string secrets. Keep query-string redaction enabled. Retain only enough data to explain a quote and investigate disputes.

A service must disclose whether execution is local, cached, hosted or unavailable. Do not silently fall back from local Hermes to a hosted provider. Do not use personal free-tier provider accounts as a shared multi-user inference pool or evade provider quotas. A free plan is not an unlimited, guaranteed or SLA-backed compute resource.

## 9. Release gates

A price becomes payable only when all applicable gates pass:

1. The product owner approves the exact tariff, included usage, currency unit, terms and effective date.
2. The cost inputs are measurable and reproducible on the intended hosting tier.
3. The server validates units, overflow, rounding, caps, policy version and idempotency.
4. Automated tests cover zero, missing, maximum, overflow, replay, expiry, concurrent requests, cache fan-out and failed provider/metering responses.
5. Pi Testnet accepts the exact amount and the server reads back the expected user, direction, amount, memo, metadata and destination.
6. The app displays the service price separately from the Pi network fee and asks for explicit confirmation.
7. The platform payment gateway verifies completion before issuing the product usage credit or entitlement.
8. RLS, security, accessibility, localization and rollback reviews pass.
9. Production enablement receives separate explicit owner approval.

## 10. Implementation sequence

- **A — Catalogue and quote-only engine:** schemas, deterministic arithmetic, fixture-based tests, no payment side effects.
- **B — Service adapters:** Link Sentinel first, then measured voice/media and hosted agent workloads only after deployment and metering exist.
- **C — Cost observation:** dashboards for capacity, source/provider limits and usage; keep local device work separate from hosted work.
- **D — Testnet acceptance:** validate each amount and product independently with a dedicated Testnet app and data store.
- **E — Owner-approved release:** enable one tariff at a time, maintain a rollback path and publish clear feature readiness.

This document is an engineering proposal. It is not a tariff approval, a promise that every listed service exists, or permission to activate any payment flow.


## 11. Adaptive fee and Pi settlement boundary

The advisory `POST /api/payments/quote` endpoint computes in integer stroops:

```text
value_fee_stroops = ceil(base_amount_stroops * 10 / 10,000)  # 0.1%
effort_fee_stroops = effort_units * 5                       # 0.0000005 Pi
adaptive_fee_stroops = max(1, value_fee_stroops + effort_fee_stroops)
total_quote_stroops = base_amount_stroops + adaptive_fee_stroops
```

Effort units are currently an untrusted, bounded client estimate and cannot be billed. The response marks `quoteOnly`, `payable=false`, `chargeable=false` and `quoteSignature=null`; a measured server-side usage source, approved tariff, quote-signing key, expiry verification and Testnet acceptance are required before a payable flow can exist.

Pi U2A payments are individual Pioneer-authorized payments. The SDK accepts an amount, memo and metadata; it does not let the app set or override the Pi protocol/network fee. The adaptive amount above is an application-service fee, separate from the live network fee.

The proposed `AUTO_BATCH_ONCHAIN` route cannot batch multiple individual U2A payments into one blockchain transaction. A future safer option is a pack of non-transferable in-app utility credits bought with one explicit U2A payment and consumed off-chain through an owner-scoped, idempotent ledger. These credits are not a Pioneer Pi wallet balance and do not authorize A2U withdrawals or an automatic settlement worker.

This work does not create a wallet, debit Pioneer balances, execute payments, grant entitlements or enable A2U, transfers, x402 or signing.
