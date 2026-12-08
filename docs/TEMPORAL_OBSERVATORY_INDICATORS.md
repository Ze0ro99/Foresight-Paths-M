# Temporal Observatory indicators — implementation note

The selected map panel now includes temporal context calculated from the timestamped records already loaded into the current workspace:

- selected-record age in hours;
- number of timestamped workspace records in the latest rolling hour;
- count in the preceding hour and percentage change when that denominator is non-zero;
- source-supplied `marketImpactBps`, when present.

The velocity metric is a workspace/feed arrival count, not a physical incident rate, causal escalation measure, or prediction. If the previous hour has no records, percentage change is shown as unavailable rather than infinity. Missing timestamps and missing economic inputs remain unavailable; no value is imputed.

The panel refreshes its derived view when the workspace receives data or its existing UI refresh tick fires. The calculation is deterministic for a supplied `now` and is covered by unit tests.

No Supabase rows, payment ledgers, entitlements, wallet balances, marketplace records, or production environment variables are modified by this feature.
