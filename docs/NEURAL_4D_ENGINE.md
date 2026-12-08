# Neural 4D Engine — v2.0.20 candidate

## Scope
- Browser-only WebGL renderer; no new third-party runtime or server provider.
- X represents source-to-analysis-to-draft pipeline progression, Y maps to the heuristic risk index, Z is represented as visual depth/layering in the renderer, and T is animation time controlled by Φπ as a pulse-rate proxy.
- The engine consumes the current ObservatoryTelemetry snapshot and respects sourceStatus. Unknown/unavailable feeds do not become synthetic observations.
- A hard cap of 72 illustrative render points, DPR <= 1.5, 30 FPS, pause when hidden, Save-Data throttling, and reduced-motion support protect Pi Browser / low-memory devices.
- Phase filtering is local. Export .canvas and .md are generated locally. The draft callback creates only agent/contract proposal metadata.

## Evidence and safety semantics
- Visual filaments are render cues, not per-record data, causal proof, calibrated probability, Pi transaction paths, or live blockchain pulse.
- Hermes density enhancement only follows the existing explicit telemetry pairing flag; the renderer does not auto-discover or connect to Hermes.
- Rnext > 45% or a telemetry pairing flag surfaces a draft-only suggestion.
- Soroban specs are hash-only conceptual drafts. No signing, deployment, transaction, wallet transfer, rental settlement, or automatic defense action occurs.
- No external provider is added. Existing post-quantum envelope support remains server-only and does not silently encrypt existing records; KMS/HSM custody and cryptographic review are still prerequisites for sensitive production paths.

## Integration and verification
- Mounted inside the existing Command Center below the Dynamic Neural Graph.
- Tests cover source status filtering, render cap, trigger logic, Hermes flag handling and draft-only boundaries.
- Browser GPU/real Pi Browser performance must still be confirmed on a physical target device; CI is not a GPU benchmark.
