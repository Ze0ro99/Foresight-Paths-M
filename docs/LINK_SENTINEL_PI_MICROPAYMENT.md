# Link Sentinel — Pi per-use payment contract

**Product price:** 0.00003 Pi per completed inspection attempt (**300 stroops**).  
**Network target:** Pi Mainnet for production. Pi Testnet uses a separate Pi app registration, API key, wallet, and isolated Supabase project. The same migration enforces the explicit network and matching app identity; never share payment rows across projects.  
**Payment authority:** the Foresight Paths Mainnet host (\`Ze0ro99/Foresight-Paths-M\`).

## Scope

The fee applies once per Link Sentinel target inspection. It is independent from the existing 0.0001 Pi / 30-day Premium pass. It does not purchase Premium time, PFO/PFOs points, agent execution, contract deployment or any other service.

Prices are stored and checked as integer stroops at the server boundary. Pi uses 10,000,000 stroops per Pi; therefore 0.00003 Pi is exactly 300 stroops. The official Pi payment guide describes the U2A amount and approval/completion handshake but does not publish a guaranteed minimum amount accepted by every app/network state. The 300-stroop amount must therefore pass the separate Testnet wallet acceptance test before the production feature flag is enabled.

## Required user flow

1. Sign in through Pi Browser with the \`username\` and \`payments\` scopes.
2. Submit a URL. The host calls \`/api/links/preflight\` to validate URL syntax and resolve public DNS addresses only. No HTTP request is sent to the target before payment.
3. If the target is invalid, local/private/reserved, uses a prohibited port or resolves to any private/reserved address, stop before displaying the payment flow.
4. The Pi SDK creates a U2A payment for exactly \`0.00003\` Pi with the fixed memo and product metadata.
5. The platform server independently fetches the Pi payment DTO and verifies the Pioneer UID, U2A direction, selected network (`Pi Network` for Mainnet or `Pi Testnet` for Testnet), amount (300 stroops), memo, product metadata, cancellation state and app receiving wallet. It then performs server-side approval.
6. On the SDK completion callback, the server calls Pi's completion endpoint, reads the payment back and verifies \`developer_completed\`, \`transaction_verified\`, \`transaction.verified\`, txid and recipient before issuing a one-use service credit.
7. \`/api/links/analyze\` requires the verified payment reference and atomically reserves the one-use credit for the exact request UUID and target fingerprint before the bounded public-site request. On a successful report, the reservation is finalized as consumed. If inspection fails, the server releases the reservation; a short-lived reservation prevents concurrent requests from scanning different targets with the same payment. Abandoned reservations expire after 45 seconds.

The Pi API key and Supabase privileged key remain server-side only. No browser state, client-supplied price, PFO balance, payment modal close event or \`developer_approved\` status alone can grant a scan.

## Ledger and data isolation

- \`pi_service_payment_intents\` stores only the one-time Link Sentinel service purchase and its one-use credit state.
- The table has RLS enabled and no Pioneer-facing policies. Client roles have no table access; the server role reads it and calls service-role-only RPCs.
- Existing \`pi_subscription_payment_intents\`, \`pi_subscription_payments\`, \`pi_subscription_entitlements\`, receipts, gifts and expiry dates are not modified.
- A Link Sentinel purchase never grants or extends Premium and never writes PFO/PFOs points.
- Completed but unused payments remain available to the same verified Pioneer after interrupted checkout. The ledger serializes each scan with a short reservation bound to both the request UUID and target SHA-256 fingerprint. Successful scans finalize the reservation; failed scans release it. If a process disappears before release, the reservation expires after 45 seconds. A different target cannot run concurrently against the same paid credit.
- Payment attempts are not refunded automatically if the target becomes unavailable after a completed payment. The UI must describe the service as a per-use inspection attempt rather than a guaranteed reachability or security verdict.

## Release gates

The feature is fail-closed. \`PI_LINK_INSPECTION_PAYMENTS_ENABLED\` must remain \`false\` until all of the following are complete:

- The network-aware ledger migration has been applied to the isolated `foresight-paths-dev` Supabase project for database integration testing. Keep this project separate from Mainnet and do not treat schema installation alone as proof of a successful Pi Testnet wallet payment.
- **Testnet adapter status:** network selection and credential isolation are implemented and unit-tested. The branch resolves a separate `Pi Testnet` runtime using Testnet-prefixed API, wallet, and Supabase credentials; it requires an independently registered Testnet app, matching client/server metadata app key, explicit Testnet enablement gates, and exact `network = Pi Testnet` verification before and after completion. It never falls back to Mainnet credentials when `PI_NETWORK=Pi Testnet`. The database schema is installed in `foresight-paths-dev` only; real Pi Testnet app registration, payment acceptance/read-back, and end-to-end SDK testing remain outstanding. No Testnet payment records or credentials were added to this repository.
- Verify the exact 300-stroop amount is accepted in the Testnet Pi Wallet and the payment DTO reports the expected network, owner, direction, amount, memo, metadata and recipient.
- Test approval retry, completion retry, cancelled payment, wrong amount, wrong wallet, wrong Pi UID, Mainnet/Testnet mismatch, duplicate txid, concurrent use, reservation expiry/release and replay of a consumed payment.
- Confirm the Testnet scan starts only after completion, and that existing Premium entitlement/receipt paths remain unchanged.
- After successful Testnet wallet acceptance, apply this same additive migration separately to the Mainnet Supabase project and review its check constraints/RLS grants; never copy Testnet payment rows into Mainnet.
- Perform a read-only Mainnet readiness check, then explicitly enable \`PI_LINK_INSPECTION_PAYMENTS_ENABLED=true\` for the Mainnet deployment.

No Mainnet payment flag, Pi app registration, wallet, service-role key, existing payment row or entitlement is changed by this code branch. The new feature stays disabled until the above gates are met.

## API contract

- \`POST /api/links/preflight\`: Pi-authenticated DNS-only target validation.
- \`POST /api/pi/services/link-inspection/approve\`: verify exact payment DTO and approve U2A.
- \`POST /api/pi/services/link-inspection/complete\`: complete and read back Pi payment, then create the service credit.
- \`GET /api/pi/services/link-inspection/credits\`: list only the authenticated Pioneer’s completed, unconsumed Link Sentinel credits.
- \`POST /api/links/analyze\`: requires \`url\`, \`paymentId\` and a UUID \`requestId\`; reserves the credit before target inspection and finalizes it only after a successful report.


## Testnet runtime isolation

For a Testnet deployment, use a distinct Pi Developer Portal registration with App Network set to Pi Testnet, its own Server API Key and app wallet, a distinct HTTPS App URL, and a dedicated Testnet Supabase project. Pi documents that an app's network is fixed at registration and recommends separate Mainnet and Testnet apps.

Required Testnet variables are listed in `.env.example` with empty/false defaults. Set `PI_NETWORK=Pi Testnet` and `NEXT_PUBLIC_PI_NETWORK=Pi Testnet` only in the isolated Testnet deployment. For Pi Sandbox testing, set both `PI_SANDBOX_MODE=true` and `NEXT_PUBLIC_PI_SANDBOX_MODE=true`; the SDK then initializes with `sandbox: true`. For direct Pi Testnet App URL testing, set both to `false` and explicitly set `PI_DIRECT_TESTNET_ENABLED=true`. The browser and server Sandbox settings must match. Keep `PI_TESTNET_LINK_INSPECTION_APP_KEY` and `NEXT_PUBLIC_PI_LINK_INSPECTION_APP_KEY` identical. The server requires `PI_TESTNET_APP_ENABLED`, `PI_TESTNET_PAYMENTS_ENABLED`, `PI_TESTNET_PAYMENTS_APPROVED`, and `PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED` to be explicitly true, plus valid Testnet API, wallet, and elevated Testnet Supabase credentials.

The shared additive migration accepts only the explicit pairings `Pi Network` + `foresight-paths-mainnet` or `Pi Testnet` + `foresight-paths-testnet`. Apply it independently to each isolated project, with no cross-network payment records. The dev database application does not configure Pi app registration, upload secrets, validate a real wallet payment, or enable either payment flag.
