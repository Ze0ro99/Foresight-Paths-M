# Pi Service Payments, App Receiving Wallet and Subscription Maintenance

**Status:** implementation staged in the D1/PI payment branch; live Mainnet service sales remain disabled until the D1 migration and Pi Browser acceptance pass.

## 1. Payment domains

Foresight keeps these domains separate:

- **Pi Platform U2A receipts:** the user's Pi payment to the app. Pi Platform approval and completion reads are authoritative.
- **Link Sentinel usage credits:** one verified 0.00003 Pi (300 stroops) Mainnet receipt creates exactly one service credit after the double-entry journal is verified. A credit is reserved for a request/target hash and consumed only after the bounded scan succeeds. Existing 500-stroop receipts remain readable and completable from their previously stored Supabase intent; historic amounts are not rewritten.
- **Premium entitlement:** 0.0001 Pi for 30 days remains a separate product. New sales/renewals are in maintenance; existing approved payment completion and existing entitlement periods are preserved.
- **Service-promotion grants:** an internal Premium entitlement source named `service_promotion`; it is never a Pi token or a cash-equivalent balance.

A native Pi Horizon payment observation alone is not a service receipt. A service receipt requires a matching verified Pi Platform payment ID, UID, sender address, receiving wallet, network, direction, amount, memo and metadata, plus a balanced financial journal.

## 2. App receiving wallet

The Wallet Center now has a separate **App Incoming Wallet** section. It reads the configured public Mainnet receiving address and recent incoming native-Pi payment operations from Pi Horizon.

The panel is receive-only:
- It does not ask for a seed phrase or private key.
- It cannot sign or send a transaction or withdraw Pi.
- It does not turn a Horizon operation into a paid service credit or subscription.
- A public operation must be matched to the server-created Pi Platform intent and receipt ledger before any service access is granted.

The personal Pioneer wallet and the Foresight app receiving address are displayed separately.

## 3. Subscription maintenance

`PI_SUBSCRIPTIONS_MAINTENANCE=true` pauses new monthly Premium approval/renewal. Production Mainnet defaults to maintenance unless explicitly set to false. Testnet is unaffected unless explicitly flagged.

- Existing active entitlements and their expiration timestamps are not shortened or deleted.
- An already developer-approved payment can still be reconciled/completed.
- A new approval cannot be sent during maintenance.
- Link Sentinel service billing has its own independent feature gate and ledger.

## 4. Five-service promotion

The campaign is separate from monthly subscription sales and has a separate disabled-by-default flag:

`PI_SERVICE_FIVE_USE_PROMOTION_ENABLED=false`

When enabled:
1. The first successfully consumed, paid service credit starts the seven-day campaign window.
2. Five distinct verified payment IDs must each complete a successful service use inside the same seven-day window.
3. Replayed, reserved, failed or merely purchased credits do not count.
4. A Pi UID can receive this campaign grant only once.
5. The reward is 14 free days of Premium, recorded with source `service_promotion`, a campaign reference and exact expiry.
6. No additional grant can be earned after the seven-day window. A reward issued within the window remains valid for its full 30 days after the campaign has ended.

The D1 migration enforces five distinct verified paid Link Sentinel use IDs within the seven-day campaign window, plus idempotent grant records. Link Sentinel is the only service currently connected to this usage ledger; other paid services are not counted until their own verified receipt and consumption events are integrated. The reward is 14 free days of Premium. The UI reads progress from the ledger; it does not create rewards.

## 5. Pricing and dynamic fee policy

The current code tariff for new Link Sentinel purchases is 0.00003 Pi (300 stroops). Existing historic intents created at 0.00005 Pi (500 stroops) remain preserved at their original amount and are reconciled only against their already persisted payment intent. The existing adaptive fee calculator is a quote/estimate surface; it is not a separate automatic debit and must not be presented as an additional charged platform fee. The app must continue to show the exact fixed Pi amount expected by the Pi payment intent.

The 0.00003 Pi Link Sentinel tariff is now consistently defined in the draft branch's product constant, server validation, UI, D1/Supabase migration definitions, documentation and automated tests. It is the new-code tariff, but it is not yet a live Mainnet charge because the production ledger migrations and payment release gates remain disabled. The separate 0.000001 Pi/day translation price remains proposed only and must not be charged until its own metering, server validation, ledger, UI, and acceptance tests are implemented and reviewed. No historical payment amount is silently changed.

Other agent, contract, chat-translation, marketplace, Hermes and PFO services must remain labelled free/draft/disabled until each has a verified usage meter, service receipt, idempotent settlement and failure/refund policy. PFO/PFOs remain internal utility accounting units, never Pi.

## 6. Runtime gates

| Gate | Default in Mainnet config | Purpose |
|---|---|---|
| `PI_SUBSCRIPTIONS_MAINTENANCE` | true | Pause new Premium sales/renewals |
| `PI_D1_SERVICE_LEDGER_ENABLED` | false | Select the isolated D1 Link Sentinel service ledger |
| `PI_D1_PAYMENT_LEDGER_ENABLED` | false | Select the D1 Premium subscription ledger; requires a verified legacy entitlement import first |
| `PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED` | false | Prove that all currently active legacy Premium entitlements were imported and read back before D1 can replace Supabase status reads |
| `PI_SERVICE_FIVE_USE_PROMOTION_ENABLED` | false | Enable the seven-day five-use campaign |
| `PI_LINK_INSPECTION_PAYMENTS_ENABLED` | false | Allow new Link Sentinel U2A checkout |
| `PI_MAINNET_PAYMENTS_ENABLED` | false | Pi Platform Mainnet payment gate |
| `PI_MAINNET_PAYMENTS_APPROVED` | false | App approval/ownership gate |

Do not set service payment flags true until exact-head CI, isolated D1 Preview migration, receipt/journal/credit tests, Pi Browser acceptance and wallet/API secret readiness are verified. The D1 service ledger must fail closed when enabled but its binding or schema is unavailable.

The Premium subscription D1 selector has an additional independent continuity gate. Keep `PI_D1_PAYMENT_LEDGER_ENABLED=false` and `PI_D1_SUBSCRIPTION_LEGACY_IMPORT_VERIFIED=false` until a separately reviewed import/reconciliation has copied every currently active, unexpired Supabase Premium entitlement into D1 and verified the per-Pi-UID readback and expiry values. The D1 schema being ready is not proof that historic entitlements exist there. When the subscription D1 flag is set but the legacy-verification flag is absent/false, D1 is not selected at all: the existing Supabase subscription path remains authoritative. After the legacy-verification flag is true, a missing D1 binding or schema fails closed; routes must not silently switch between ledgers. This gate does not affect the separate Link Sentinel service ledger.

## 7. Production rollout boundary

- The D1 service migration is additive and does not delete or migrate existing Supabase records.
- The Production Mainnet D1 schema is not changed by this source branch.
- No legacy Premium entitlement import or reconciliation has been completed by this branch; the subscription D1 activation gate remains false in both root and Preview configuration.
- Do not copy the 17 Horizon evidence rows into subscription payments, entitlements or wallet records.
- Supabase Mainnet is separately affected by PostgreSQL disk exhaustion/WAL error `53100` and connection rejection `57P03`. The D1 service line can be prepared independently, but it does not restore private Supabase identity or historical paid subscriptions.
- The branch is not a declaration that Mainnet checkout is live. New checkout must remain closed until the final acceptance gate passes.
