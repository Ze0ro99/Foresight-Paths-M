# Pi U2A Financial Journal

## Purpose

The journal is a private, append-only accounting record of **server-verified user-to-app (U2A) Pi receipts**. It is not a Pioneer wallet, not an on-chain token balance, not a spendable reserve and not a transfer or settlement engine.

The existing payment flow remains the source of truth:

1. The user authorizes a U2A payment in Pi Browser.
2. Foresight verifies the server-owned payment intent and the Pi Platform PaymentDTO.
3. Foresight completes the Pi payment, reads the PaymentDTO again, and checks the verified transaction, txid, owner, amount, metadata, network and receiving address.
4. The existing server-side RPC changes the intent to \`completed\`.
5. Database triggers append a balanced double-entry receipt journal in that same database transaction. If the journal cannot be written or is inconsistent, the completion transition rolls back and entitlement/credit granting does not continue.

## Supported receipt sources

| Source | Network | Amount |
|---|---|---:|
| Premium 30-day pass (\`monthly-30d\`) | Pi Network | 1,000 stroops / 0.0001 Pi |
| Link Sentinel (\`link-inspection\`) — new purchases | Pi Network or Pi Testnet | 300 stroops / 0.00003 Pi |

The Premium table is Mainnet-specific. Link Sentinel stores an explicit network value so Testnet and Mainnet receipts cannot be mixed. Historic 500-stroop service intents are preserved and reconciled only at their original amount; new application purchases use 300 stroops. Mainnet's live amount constraint/RPC still enforces 500 until the pending forward migration `20261225194000_link_sentinel_price_300_stroops` is safely applied after backup/restore, isolated testing and Testnet wallet acceptance. Checkout remains disabled meanwhile.

## Double-entry model

Each completed receipt produces exactly two immutable entries:

- Debit \`pi_u2a_incoming_control\` — a receipt-control asset account. This is not a spendable wallet or proof of available funds.
- Credit the appropriate revenue account: \`premium_subscription_revenue\` or \`link_inspection_revenue\`.

The amount is stored as integer stroops and must balance exactly. A deferred database constraint checks that every journal transaction has exactly one debit and one credit, both equal to the verified receipt amount and using the expected account codes. Duplicate completion callbacks are idempotent; a duplicate payment ID or txid with conflicting details fails closed.

## Privacy and access

- Journal tables are in the non-exposed \`private\` schema, with RLS enabled and table privileges revoked from \`public\`, \`anon\`, \`authenticated\` and \`service_role\`.
- The internal receipt writer and trigger functions are SECURITY DEFINER with an empty search path and no direct execute grant to client or service roles. Database triggers call them only during intent completion.
- The only read endpoint is the service-role-only \`get_pi_financial_journal_receipts\` RPC. The Wallet API supplies the Pi UID resolved server-side from the verified Pi session, never from request JSON.
- The Wallet UI labels these as verified Pi receipts, separately from PFO/PFOs internal application-accounting units.
- Receiving addresses and internal owner UIDs are not returned in the receipt response.

## Explicit exclusions

This migration does not:

- create or expose a spendable Pi balance;
- change Premium or Link Sentinel prices;
- enable Link Sentinel checkout;
- collect the adaptive fee quote (which remains advisory/non-payable);
- alter \`user_wallets\` or \`pi_economy_ledger\`;
- add A2U, payouts, refunds, wallet signing, contract settlement or batch transfers;
- include Pi network/gas fees in the application receipt amount;
- migrate PFO/PFOs accounting to Pi.

The incoming multisig receiver, the Pioneer wallet shown by Pi Browser, and internal PFO/PFOs records remain distinct.

## Migration and reconciliation

The migration installs triggers on the existing server-owned intent tables where present. It backfills completed intent rows only; it does not rewrite payment intents, entitlement timestamps or wallet balances. The existing Mainnet Premium intent table is guarded with a relation-existence check so the same migration can be applied to the Development project, which does not have the Mainnet subscription-intent table.

To verify a deployment, compare the completed payment-intent count with journal transaction count by network and source, then check that every transaction has exactly two entries with equal debit and credit amounts. A missing or mismatched journal row is an integrity error to reconcile; do not manufacture or manually edit a receipt.
