# Cloudflare Primary route verification — 2 January 2027

## Diagnosis

The HTTP 404 was caused by checking the wrong `workers.dev` hostname.
`wrangler.jsonc` names the Primary Worker `foresight-paths-m`, and the
Primary deployment workflow publishes and smoke-tests
`https://foresight-paths-m.kamelkadah910.workers.dev`.
The previously recorded `foresight-paths-mainnet.kamelkadah910.workers.dev`
hostname does not match any Worker name in this repository.

## Live verification

At 2027-01-02 19:40 UTC:

- `https://foresight-paths-m.kamelkadah910.workers.dev/` returned the
  Foresight Paths Observatory application.
- `https://foresight-paths-m.kamelkadah910.workers.dev/api/health`
  returned `operational_with_restricted_features` with
  `build.sha=e600079053f3`, matching GitHub `main` at `e6000790` before
  this documentation correction.

Cloudflare Primary is therefore live at the `foresight-paths-m` hostname.
This correction changes documentation only: no Worker rename or redeploy,
no Supabase migration, no data deletion, and no payment, subscription,
entitlement, A2U, transfer, signing or x402 change. PR #597 remains open
and unmerged. Real-phone Pi Browser visual acceptance remains Ka-only.
