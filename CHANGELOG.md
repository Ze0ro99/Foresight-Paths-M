# Changelog

## [2.0.8] — 2026-12-06 (unreleased)

### Added
- Permanent sale of eligible user-owned saved agents using PFOs, with explicit Creator Rights `permanent_transfer` consent, independent algorithmic/seller sale pricing capped at +15%, active-rental blocking, idempotent settlement, ownership transfer, and audit history.
- Snapshot-change invalidation: editing an attested agent revokes its permissions, marks ownership disputed, and disables sale until the owner re-attests the changed snapshot.
- A buyer-facing permanent-purchase action separate from agent rental.

### Safety
- Permanent sale transfers only the saved-agent application record, not legal copyright, private source code, Pi, or on-chain assets. Previous seller permissions are removed; the new owner must grant their own permissions.
- Smart-contract sale/rental remains unavailable while contract items are draft templates rather than owner-verified deployed assets.

### Added
- Hermes `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

## [2.0.7] — 2026-12-06 (released)

### Added
- Hermes `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

## [2.0.6] — 2026-12-06 (released)

### Added
- Independently attested `task_progress` receipts award PFOs proportionally for unique, non-overlapping work segments; only distinct completed task references count toward the free three-month threshold.
- Each Hermes award is recorded as an idempotent positive PFO movement in the shared economy ledger with its attestation reference and digest.

### Fixed
- Premium entitlement resolution now accepts independently verified Hermes three-month rewards as well as a completed Pi monthly pass.
- The membership status API and UI identify earned Hermes Premium as free and expose the shared Premium feature set.
- Added tests for active, expired, and unavailable paid/Hermes entitlement ledgers.

## [2.0.5] — 2026-12-06 (released)

### Added
- Proportional Hermes rewards in PFOs based on independent compute attestation, with partial-work credit and a three-month subscription after 100 verified completed tasks. The programme remains disabled until an attestation provider and owner approval are in place.
- Server-side marketplace pricing for user-owned agent listings: algorithmic workload/demand reference pricing or seller-set pricing capped at 15% above the current reference.
- PFO point burning and separate creator PFO accounting credits, plus price history and a Hermes progress panel.

### Safety
- Pi U2A checkout, FPO minting/withdrawal, Hermes awards, and smart-contract asset trading remain disabled or unavailable pending their separate release gates.
- The current workload measure is a bounded data-processing proxy, not a physical CPU/GPU or energy meter.


## [2.0.4] — 2026-12-05

### Added
- Per-portal onboarding completion persistence: each portal guide is shown on the first visit to that portal, can be dismissed permanently for that portal, and can still be reopened manually.
- UTC solar apparent-longitude and mean lunar-phase context for events that contain complete ISO timestamps. Astronomical values are descriptive timing metadata only and do not affect scenario probabilities or establish causation.

### Improved
- Great-circle distances now retain millikilometre precision and validate WGS84 coordinates.
- Geodesic parent-event lookup uses an indexed map, avoiding repeated linear scans.
- Trajectory arcs expose elapsed-time propagation speed and omit malformed or non-chronological edges.
- Added regression coverage for portal guide persistence, antipodal geometry, invalid coordinates, lunar phase reference instants, solar equinox context, and incomplete timestamps.

### Operations
- Verified Mainnet CI, Vercel staged production smoke tests and promotion, and Cloudflare backup Worker candidate tests and promotion at 100% traffic.
- Pi Mainnet payments remain disabled pending a valid approved Incoming Multisig app wallet and a real Pi Browser U2A verification.
- Hermes PFO rewards remain disabled pending approved reward parameters and trusted external runtime attestation. No FPO awards are created by Hermes.
