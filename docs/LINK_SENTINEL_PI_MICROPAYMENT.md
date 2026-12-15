# Link Sentinel — Pi per-use payment contract

**Product price:** 0.00005 Pi per completed inspection attempt (**500 stroops**).  
**Network target:** Pi Mainnet for production. Testnet must use its own Pi app registration, payment credentials, wallet configuration and isolated Supabase project.  
**Payment authority:** the Foresight Paths Mainnet host (\`Ze0ro99/Foresight-Paths-M\`).

## Scope

The fee applies once per Link Sentinel target inspection. It is independent from the existing 0.0001 Pi / 30-day Premium pass. It does not purchase Premium time, PFO/PFOs points, agent execution, contract deployment or any other service.

Prices are stored and checked as integer stroops at the server boundary. Pi uses 10,000,000 stroops per Pi; therefore 0.00005 Pi is exactly 500 stroops. The official Pi payment guide describes the U2A amount and approval/completion handshake but does not publish a guaranteed minimum amount accepted by every app/network state. The 500-stroop amount must therefore pass the separate Testnet wallet acceptance test before the production feature flag is enabled.

## Required user flow

1. Sign in through Pi Browser with the \`username\` and \`payments\` scopes.
2. Submit a URL. The host calls \`/api/links/preflight\` to validate URL syntax and resolve public DNS addresses only. No HTTP request is sent to the target before payment.
3. If the target is invalid, local/private/reserved, uses a prohibited port or resolves to any private/reserved address, stop before displaying the payment flow.
4. The Pi SDK creates a U2A payment for exactly \`0.00005\` Pi with the fixed memo and product metadata.
5. The platform server independently fetches the Pi payment DTO and verifies the Pioneer UID, U2A direction, Mainnet network, amount (500 stroops), memo, product metadata, cancellation state and app receiving wallet. It then performs server-side approval.
6. On the SDK completion callback, the server calls Pi's completion endpoint, reads the payment back and verifies \`developer_completed\`, \`transaction_verified\`, \`transaction.verified\`, txid and recipient before issuing a one-use service credit.
7. \`/api/links/analyze\` requires the verified payment reference and atomically consumes that credit before the bounded public-site request begins. Replaying the same payment cannot run another inspection.

The Pi API key and Supabase privileged key remain server-side only. No browser state, client-supplied price, PFO balance, payment modal close event or \`developer_approved\` status alone can grant a scan.

## Ledger and data isolation

- \`pi_service_payment_intents\` stores only the one-time Link Sentinel service purchase and its one-use credit state.
- The table has RLS enabled and no Pioneer-facing policies. Client roles have no table access; the server role reads it and calls service-role-only RPCs.
- Existing \`pi_subscription_payment_intents\`, \`pi_subscription_payments\`, \`pi_subscription_entitlements\`, receipts, gifts and expiry dates are not modified.
- A Link Sentinel purchase never grants or extends Premium and never writes PFO/PFOs points.
- Completed but unused payments remain available to the same verified Pioneer after interrupted checkout. A consumed credit is single-use even when the same request ID is replayed.
- Payment attempts are not refunded automatically if the target becomes unavailable after a completed payment. The UI must describe the service as a per-use inspection attempt rather than a guaranteed reachability or security verdict.

## Release gates

The feature is fail-closed. \`PI_LINK_INSPECTION_PAYMENTS_ENABLED\` must remain \`false\` until all of the following are complete:

- Apply this additive migration to the isolated Testnet database first; run the Testnet Pi SDK approval/completion/credit-consumption flow using a distinct Testnet app registration and credentials.
- **Current limitation:** this branch's payment validator and gateway readiness are Mainnet-specific (`network = Pi Network` and Mainnet payment approval flags). It does not yet provide a Testnet payment adapter. A separately configured Testnet adapter and isolated Testnet project/schema are required before the Testnet amount-acceptance test; do not enable this Mainnet flow on Testnet or weaken the network check.
- Verify the exact 500-stroop amount is accepted in the Testnet Pi Wallet and the payment DTO reports the expected network, owner, direction, amount, memo, metadata and recipient.
- Test approval retry, completion retry, cancelled payment, wrong amount, wrong wallet, wrong Pi UID, Mainnet/Testnet mismatch, duplicate txid, concurrent use and replay of a consumed payment.
- Confirm the Testnet scan starts only after completion, and that existing Premium entitlement/receipt paths remain unchanged.
- Apply the additive migration to the Mainnet Supabase project only after Testnet acceptance and review the migration/check constraints/RLS grants.
- Perform a read-only Mainnet readiness check, then explicitly enable \`PI_LINK_INSPECTION_PAYMENTS_ENABLED=true\` for the Mainnet deployment.

No Mainnet payment flag, Pi app registration, wallet, service-role key, existing payment row or entitlement is changed by this code branch. The new feature stays disabled until the above gates are met.

## API contract

- \`POST /api/links/preflight\`: Pi-authenticated DNS-only target validation.
- \`POST /api/pi/services/link-inspection/approve\`: verify exact payment DTO and approve U2A.
- \`POST /api/pi/services/link-inspection/complete\`: complete and read back Pi payment, then create the service credit.
- \`GET /api/pi/services/link-inspection/credits\`: list only the authenticated Pioneer’s completed, unconsumed Link Sentinel credits.
- \`POST /api/links/analyze\`: requires \`url\`, \`paymentId\` and a UUID \`requestId\`; consumes one credit before the target request.
