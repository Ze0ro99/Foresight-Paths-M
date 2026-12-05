# Changelog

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
