# Mainnet Payment and Subscription Readiness

## Current release boundary

The Mainnet app supports Pi identity verification only. It does not initiate Pi payments, approve or complete transactions, perform A2U, sign wallet operations, transfer funds, activate paid entitlements, or settle x402.

The PINETWORK_API_KEY value is accepted as an alias for PI_API_KEY by the Mainnet readiness resolver. This key is not needed for identity verification using a Pioneer access token. It is a server-only Pi Platform credential for future server-to-server operations.

## Mainnet one-time U2A payments

Pi's Mainnet launch instructions include generating an **App Wallet Keypair** and completing the **Connect App Wallet** step in the Mainnet Developer Portal. The owner should complete that portal step for the registered Mainnet app; no keypair or seed should be sent to this chat or committed to source control. The current identity-only application code does not read or use the wallet secret and all payment functionality remains disabled.

Before implementing and enabling U2A payments, the project owner must also apply for and obtain approval for the **Incoming Multisig Wallet** required by Pi's Mainnet launch process. The app must then implement and test the complete SDK → server approval → user wallet signing → server completion → read-back → entitlement workflow.

Never send a wallet passphrase or secret seed in chat, source control, browser variables, GitHub Actions logs, or a general-purpose AI agent. Complete wallet linking inside the official Pi Developer Portal and store any future server-side secret only in a dedicated secret manager with least privilege.

## Monthly subscriptions

The official Pi subscription overview currently states that the v1 subscription contract is available only on Pi Testnet and will be replaced before Mainnet. Do not call the Testnet contract from this repository and do not promise automatic recurring Mainnet billing.

Until Pi publishes the Mainnet subscription contract and its production integration guide, the app may:
- display subscription tiers and transparent plan terms;
- calculate a non-binding price/fee preview;
- store non-payment plan previews;
- support manual renewal reminders without collecting Pi.

It must not:
- request the Pi payments scope for the current identity-only release;
- call Pi.SmartContract.Subscription on Mainnet;
- run a merchant process loop;
- collect recurring allowances or grant paid access;
- represent a preview as an active subscription.

## Dynamic fees

The Pi network transaction fee is protocol/network-controlled; the application must not present an invented network fee as an authoritative quote. Any separate Foresight Paths service fee must be explicitly disclosed and calculated from the entered amount using integer stroops, with the final fee capped so it can never exceed the payment amount. The business rate has not been approved in this project, so PLATFORM_FEE_BPS defaults to zero and no payment is initiated. `POST /api/fees/quote` and `POST /api/subscriptions/quote` are preview-only. Subscription previews calculate the fee per cycle using integer stroops, bound the horizon to 1–120 illustrative periods, and cap the fee below the payment amount so at least one stroop remains for the recipient.

A future payment release must obtain the current network fee estimate from a trusted Pi/chain source, show the estimate and maximum before user confirmation, re-check at submission, and fail closed if the quote is stale or unavailable.
