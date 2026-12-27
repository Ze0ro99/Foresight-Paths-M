# Mainnet branch lifecycle

- `main` is the only production integration branch for `Foresight-Paths-M`.
- A feature branch is not merged because its name looks relevant. Its exact diff must contain work that is not already present in `main`, its scope must be network-correct, and its validation must pass.
- Merging a pull request does not authorize deleting a branch that has moved since that merge, is protected, or is still referenced by an open pull request.
- The `Delete fully merged Mainnet PR branches` workflow removes only same-repository branches whose current head SHA exactly matches the head SHA of a merged PR targeting `main`. It also checks that no open PR still uses the branch.
- The workflow performs a sweep on every push to `main`. It also handles each PR close event directly: merged PR heads are eligible for normal cleanup, while closed-unmerged PRs are considered only if their exact head SHA and PR number are explicitly listed as superseded.
- Unmerged feature branches, draft work, branches ahead of `main`, protected branches and branches with additional commits remain untouched.
- On the initial Mainnet sweep, exact duplicate refs (same commit SHA) are reduced to one deterministic canonical ref, but only when no open PR uses the redundant ref and it is not protected. The script re-reads the current branch SHA immediately before deleting either a merged head or an exact duplicate.
- Mainnet and Testnet repositories are never cleaned or merged together.


## Explicitly superseded closed work

A closed, unmerged branch is never treated as merged. The only exception is an explicit source-reviewed allowlist entry with the originating closed PR number and exact head SHA, where every path in that PR has already been independently confirmed on `main`. The cleaner rechecks that PR is closed but unmerged, the ref still exists at the exact reviewed SHA, no open PR uses it, and it is not protected immediately before deletion. The allowlist covers the heartbeat work from PR #436 (implemented by PRs #443 and #444), the Africa/MapLibre workstreams whose exact Africa data/test or newer map implementation is already on `main`, PioneerVault workstreams whose local encryption and D1 implementation are represented on `main` (including PR #417 after the D1 replacement #446), authenticated local Neural 4D handoff #358, agent activity flow #259, deterministic event fallbacks #130/#141, geospatial cross-check #13, PFO link roadmap #192, and CISA indicator response drafts #194. Each PR-associated entry is pinned to its reviewed head SHA and closed PR number. Entries without an associated PR are permitted only when no open or closed PR references that exact branch; they still require an exact branch SHA, an unprotected ref and a pre-delete re-read. All other unmerged branches remain untouched.


### Old closed-PR metadata

The GitHub closed-pull collection may omit older records due its pagination window. Every PR-numbered superseded allowlist entry is therefore fetched directly by its recorded PR number before selection. The cleaner validates that fetched PR is closed, unmerged, targets `main`, and has the exact reviewed branch ref and head SHA. It does not fall back to a branch-name-only deletion.
