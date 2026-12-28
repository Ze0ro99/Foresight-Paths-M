# Neural 4D Engine — v2.0.46

## Scope
- Browser-only WebGL renderer; no Three.js bundle or paid rendering provider is required. The shader rotates X/Y/Z, writes clip-space depth and uses the WebGL depth buffer; two-axis pointer interaction is device-local.
- X represents source-to-analysis-to-draft progression, Y maps to the bounded heuristic risk index, Z uses a true perspective/depth-buffer coordinate, and T uses elapsed browser time. The engine reads only the latest public Pi Mainnet Horizon ledger through a bounded same-origin endpoint; after two fresh samples it estimates mean ledger-close interval from sequence/time deltas. It does not need the Supabase indexer for its 4D heartbeat. Until a valid two-sample interval exists it labels Φπ timing as a proxy, never as a measured ledger frequency.
- The engine consumes the current ObservatoryTelemetry snapshot and respects sourceStatus. Unknown/unavailable feeds do not become synthetic observations.
- A hard cap of 72 render strands remains in place. A fresh owner-scoped Hermes heartbeat requests up to 2.5× density, still subject to that cap. Connected WebGL Bézier line segments and pulse points, DPR <= 1.5, 30 FPS, pause when hidden, Save-Data throttling, and reduced-motion support protect Pi Browser / low-memory devices. A local Canvas 2D fallback replaces a blank panel when WebGL or shader initialization fails.
- Phase filtering is local. Export .canvas and .md are generated locally. The draft action stores a bounded, versioned local draft for 24 hours and opens `/portals/agent-contract-studio`; the Studio presents reviewable agent/contract concepts and JSON export/clear actions. It does not register an agent, compile or deploy a contract, or write user data to Supabase.

## Evidence and safety semantics
- Filaments are visual render cues, not per-record data, causal proof, calibrated probability, or individual Pi transaction paths. A separate heartbeat badge reports the latest public Horizon ledger sequence and source mode; measured pulse frequency is only shown after a valid two-sample sequence/time delta.
- Hermes density enhancement follows only a recent signed heartbeat read for the authenticated Pi UID by a server route using a server-only Supabase key. The route exposes only liveness status, active-device count and last-seen time/age; it never exposes device IDs, labels, public keys or receipts. The model provider is not inferred from device pairing: SoloHost may be configured with a local or operator-selected remote provider. SoloHost sends a heartbeat every five minutes; liveness expires after an 11-minute window. No remote command channel or cloud execution is created.
- Rnext > 45% or a telemetry pairing flag surfaces a draft-only suggestion.
- Soroban specs are hash-only conceptual drafts. No signing, deployment, transaction, wallet transfer, rental settlement, or automatic defense action occurs.
- No external provider is added. Existing post-quantum envelope support remains server-only and does not silently encrypt existing records; KMS/HSM custody and cryptographic review are still prerequisites for sensitive production paths.

## Integration and verification
- Renderer uses WebGL vec3 positions, yaw/pitch rotation, clip-space depth and `DEPTH_TEST`; stage filtering is applied in the shader. Public MCP `get_4d_observatory_snapshot` exports aggregate source and Pi Mainnet ledger/indexer telemetry; personal Hermes state and browser-only heuristic indicators are excluded.
- Mounted inside the existing Command Center below the Dynamic Neural Graph.
- Tests cover source status filtering, 2.5× Hermes density with a 72-strand cap, heartbeat freshness, owner-scoped access, true depth-buffer rendering, two-axis pointer rotation, local Studio handoff, measured-versus-proxy pulse separation, indexer freshness, aggregate MCP privacy, Canvas 2D fallback and draft-only boundaries.
- Browser GPU/real Pi Browser performance must still be confirmed on a physical target device; CI is not a GPU benchmark.

## Pi Mainnet heartbeat boundary
- The renderer polls a same-origin read-only Horizon summary every 90 seconds while the browser tab is visible, and refreshes immediately when it becomes visible again. The server reads only `/ledgers?order=desc&limit=1` from the public Pi Mainnet Horizon API with a five-second timeout and 15-second shared cache.
- The endpoint returns only the latest ledger sequence, close time and protocol version; no account identifiers, payments, transaction samples, Supabase table rows or private records are involved.
- A frequency is measured only from two fresh samples with a positive ledger-sequence delta and a bounded sample interval. Missing, stale or inconsistent samples fall back to an explicitly labelled Φπ proxy. The separate Observatory history/analytics API still uses the existing indexer until its remaining consumers and receipt-provenance requirements are migrated and tested.


## Obsidian AI Brain hand-off — v2.0.46

- The Neural 4D panel links directly to the existing Obsidian AI Brain guide using `/guide?from=neural4d`.
- The URL contains only a fixed source marker. It does not serialize the 4D telemetry snapshot, Pi UID, wallet address, payment, receipt, bearer token or session secret.
- The guide pre-fills a bounded Arabic question about source freshness, Pi ledger pulse basis, the Rnext heuristic, Hermes liveness and draft-only outputs.
- The existing server route obtains the allowlisted, aggregate-only active-network snapshot. The browser does not push private telemetry into the URL.
- Workers AI is available as an optional read-only provider, but all activation gates remain false. Until authenticated Pi Browser/desktop acceptance and cross-worker limiter persistence checks pass, the assistant remains in explicit local-fallback mode.
