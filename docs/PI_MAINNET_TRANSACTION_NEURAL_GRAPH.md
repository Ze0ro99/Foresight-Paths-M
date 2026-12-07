# Pi Mainnet Transaction Neural Graph and Agent Workbench

## Transaction flow graph

The Pi Mainnet Observatory exposes a separate React Flow graph built only from indexed public Horizon operation rows.

- Source: `pi_chain_recent_activity`, read through `/api/pi/mainnet-activity`.
- The flow query is bounded to the latest 150 successful native-asset payment operations.
- Every edge is derived from an actual recorded `from_account` and `to_account` pair. No edge is inferred from adjacency, labels, balances, or synthetic network topology.
- Repeated directed account pairs are grouped with operation count, distinct transaction-hash count, known native Pi amount, latest ledger, latest indexed timestamp, and last transaction hash.
- Account nodes are ranked from the bounded sample and the visible graph is limited to 28 accounts / 44 directed routes.
- SVG motion particles are a visual encoding of the corresponding indexed payment route, not a live wallet animation, a stream subscription, or transaction execution.
- Selecting a route displays the indexed aggregation and links to its latest public Horizon transaction.

## Coverage and interpretation

The graph is a recent indexed sample, not the full historical Pi Mainnet ledger or a complete list of network accounts. Aggregated amount is the sum of available native payment operation amounts in that sample. Non-payment operations such as claimable-balance operations are not rendered as Pi payment routes. Missing endpoints or amounts remain missing; the view does not infer them.

## In-platform agents

The Observatory embeds the existing Pi-authenticated Agent Workbench. It filters the displayed options to the five currently allowlisted Mainnet templates with `prototype` or `demo` capability and no external credentials. The server independently rechecks the same template allowlist, Pioneer ownership, and run quota.

Users must explicitly sign in with Pi, create or select an agent, and press its run control. Each run is a read-only simulation whose result is stored in the existing agent run ledger. A run does not sign, submit a transaction, change chain state, issue PFO, grant an entitlement, or invoke an external action. Market Risk Monitor and any other planned or credential-requiring template remain unavailable.

This does not create background agents or claim that the app has validator privileges. It exposes the already-deployed reviewed workbench in the Mainnet chain portal.

## Network boundary

Pi Horizon is read-only here. The graph and workbench do not create, approve, complete, sign, or submit Pi transactions. A2U, outgoing wallet transfers, autonomous financial actions, marketplace settlement, and smart-contract deployment remain disabled or draft-only.
