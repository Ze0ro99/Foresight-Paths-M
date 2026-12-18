# Specialist Portal Source Provenance Audit — 18 December 2026

## Scope and evidence

This is a read-only provenance and repository-state snapshot of the nine specialist repositories configured in \`config/portal-repositories.json\`. It records the exact \`main\` commit SHA, observed branches, pull-request history, latest Main-branch CI run, and the current source/packaging limitations.

All nine repositories were directly readable through the connected GitHub integration during this audit. For each repository, the latest returned \`Portal CI\` workflow run is completed with a successful conclusion and its \`head_sha\` equals the recorded \`main\` SHA.

This document is **not** a source-import manifest, license grant, checksum-verified source archive, reproducible-build attestation, or deployment acceptance. No source files were copied from a specialist repository by this report.

## Repository matrix

| Specialist repository | Main commit SHA | Latest main CI | Branches | PR history |
|---|---|---:|---:|---|
| [PFO-wallet](https://github.com/Ze0ro99/PFO-wallet) | \`8edc603a33b76424a39931f849de3990deee24dbf3b1325d3df2e700051c3b09\` | [50340090229](https://github.com/Ze0ro99/PFO-wallet/actions/runs/50340090229) ✅ | 7 | 5 merged, 1 closed, 0 open |
| [Foresight-intelligence](https://github.com/Ze0ro99/Foresight-intelligence) | \`a357952b0d60d20864cfbb146c35540a5bb11d1aed074d23dad8d619ea16945f\` | [50340101703](https://github.com/Ze0ro99/Foresight-intelligence/actions/runs/50340101703) ✅ | 4 | 2 merged, 0 closed, 0 open |
| [Foresight-link-sentinel](https://github.com/Ze0ro99/Foresight-link-sentinel) | \`d41c0a7c1f75d644b3add90ec564defb20dfc3946f39cbacfd598d66c4bbc6d2\` | [50340112237](https://github.com/Ze0ro99/Foresight-link-sentinel/actions/runs/50340112237) ✅ | 7 | 6 merged, 0 closed, 0 open |
| [Foresight-scenario-studio](https://github.com/Ze0ro99/Foresight-scenario-studio) | \`3706a4b472c24b8fdaf3548127cb6b816ec241e3f101a1fead608baf48e021b4\` | [50340124932](https://github.com/Ze0ro99/Foresight-scenario-studio/actions/runs/50340124932) ✅ | 5 | 4 merged, 0 closed, 0 open |
| [Pi-neural-4d-observatory](https://github.com/Ze0ro99/Pi-neural-4d-observatory) | \`5a9c18df2686d1d86e44801be8397a18c0502f7c782b058f63ce6558354ead04\` | [50340136904](https://github.com/Ze0ro99/Pi-neural-4d-observatory/actions/runs/50340136904) ✅ | 6 | 5 merged, 0 closed, 0 open |
| [PFO-agent-economy](https://github.com/Ze0ro99/PFO-agent-economy) | \`df8fbbd1f8aaafdb0a11ad96a1cc2ace595274414515ebd01110d0dd50879a7a\` | [50340147989](https://github.com/Ze0ro99/PFO-agent-economy/actions/runs/50340147989) ✅ | 5 | 4 merged, 0 closed, 0 open |
| [Foresight-cyber-defense](https://github.com/Ze0ro99/Foresight-cyber-defense) | \`ab4689071b6e8419358903db9d179bba021fd4f351f84c4adf7198e76f9a80fa\` | [50340157997](https://github.com/Ze0ro99/Foresight-cyber-defense/actions/runs/50340157997) ✅ | 5 | 4 merged, 0 closed, 0 open |
| [Hermes-hosting](https://github.com/Ze0ro99/Hermes-hosting) | \`552b84751513ef5d0ca81843f59c29790fa09d3b8defca24954af4256c7720ca\` | [50340170208](https://github.com/Ze0ro99/Hermes-hosting/actions/runs/50340170208) ✅ | 4 | 2 merged, 0 closed, 0 open |
| [Foresight-community](https://github.com/Ze0ro99/Foresight-community) | \`8f10fc949ccab423e12d06c8f2d6c789bfeacc8dced42fe4126f09c8dada589f\` | [50340179893](https://github.com/Ze0ro99/Foresight-community/actions/runs/50340179893) ✅ | 17 | 10 merged, 4 closed, 0 open |

The observed repository totals are 60 branches, 42 merged PRs, 5 closed-without-merge PRs and no open PRs. Branches are retained intentionally; this audit does not delete stale, Testnet, portal-import or feature branches.

## Full observed branch inventory

### PFO-wallet
- \`main\`
- \`portal/isolate-pfo-wallet-20261214\`
- \`feat/pi-sdk-wallet-connect-20261214\`
- \`feat/pi-sdk-wallet-workspace-20261214\`
- \`feat/wallet-session-privacy-zoom-20261215\`
- \`fix/direct-testnet-sdk-mode-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1, #2, #4, #5, #6. Closed without merge: #3.

### Foresight-intelligence
- \`main\`
- \`portal/isolate-intelligence-live-map-20261214\`
- \`testnet\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1, #2.

### Foresight-link-sentinel
- \`main\`
- \`portal/isolate-link-sentinel-20261214\`
- \`testnet\`
- \`feat/explicit-portal-network-banner-mainnet-20261218\`
- \`feat/explicit-portal-network-banner-testnet-20261218\`
- \`feat/static-package-manifest-review-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#6.

### Foresight-scenario-studio
- \`main\`
- \`portal/isolate-scenario-studio-20261214\`
- \`testnet\`
- \`feat/local-scenario-workbench-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#4.

### Pi-neural-4d-observatory
- \`main\`
- \`portal/isolate-pi-neural-4d-20261214\`
- \`testnet\`
- \`feat/testnet-default-network-20261215\`
- \`fix/testnet-4d-metadata-network-default-20261218\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#5.

### PFO-agent-economy
- \`main\`
- \`portal/isolate-pfo-agent-economy-20261214\`
- \`testnet\`
- \`feat/creator-listing-drafts-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#4.

### Foresight-cyber-defense
- \`main\`
- \`portal/isolate-cyber-defense-20261214\`
- \`testnet\`
- \`feat/pqc-inventory-planner-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#4.

### Hermes-hosting
- \`main\`
- \`portal/isolate-hermes-hosting-20261214\`
- \`testnet\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1–#2.

### Foresight-community
- \`main\`
- \`portal/isolate-foresight-community-20261214\`
- \`testnet\`
- \`docs/community-dev-rollout-20261217\`
- \`docs/community-voice-rooms-20261215\`
- \`feat/community-core-rls-integration-main-20261217\`
- \`feat/community-interactive-demo-shell-20261215\`
- \`feat/community-realtime-replay-rls-20261217\`
- \`feat/community-realtime-replay-rls-20261217-v2\`
- \`feat/community-workspace-preview-20261217\`
- \`feat/moderated-community-core-20261215\`
- \`fix/ci-ephemeral-postgres-password-20261215\`
- \`fix/community-null-moderation-action-20261217\`
- \`fix/community-realtime-replay-rebased-20261217\`
- \`fix/community-rls-hardening-20261217\`
- \`test/community-postgres-rls-20261215\`
- \`chore/repo-governance-baseline-20261218\`

Merged PRs: #1, #2, #3, #7, #9, #10, #11, #12, #14, #15. Closed without merge: #4, #5, #6, #13.

## Source and packaging verification

The recursive Git trees were read on each recorded \`main\` SHA. Results:

| Repository | Tree entries | App/components/lib/src/tests files | \`package-lock.json\` | Root license file | \`.env.example\` |
|---|---:|---:|---|---|---|
| PFO-wallet | 39 | 19 | Missing | Missing | Present |
| Foresight-intelligence | 34 | 16 | Missing | Missing | Present |
| Foresight-link-sentinel | 29 | 10 | Missing | Missing | Present |
| Foresight-scenario-studio | 33 | 14 | Missing | Missing | Present |
| Pi-neural-4d-observatory | 49 | 30 | Missing | Missing | Present |
| PFO-agent-economy | 38 | 17 | Missing | Missing | Present |
| Foresight-cyber-defense | 33 | 16 | Missing | Missing | Present |
| Hermes-hosting | 23 | 7 | Missing | Missing | Present |
| Foresight-community | 36 | 11 | Missing | Missing | Present |

All nine use the same baseline npm script pattern (\`build: next build\`, \`lint: tsc --noEmit\`, \`test: node --test tests/*.test.mjs\`) and each has its own \`Portal CI\` workflow. The exact current Main CI runs listed above passed. This does not yet establish reproducible dependency resolution because the repositories have no committed npm lockfile.

No root \`LICENSE\`/copyright grant was found in any of the nine repositories. A \`SECURITY.md\`/CODEOWNERS governance addition does not grant source copyright or license permission. Do not add a license without owner/IP review.

## Product boundary notes from the current READMEs

- **PFO-wallet:** official Pi SDK account connection and public wallet/Horizon inspection only. No wallet seed, private key, transaction signing, outgoing transfer or A2U. Internal PFO/PFOs balances are not fabricated or enabled.
- **Foresight-intelligence:** source-attributed observations from USGS, NASA EONET, GDELT, CISA KEV and a bounded public market ticker adapter; provider failure is shown as partial/unavailable. Map observations are not invented flow lines.
- **Foresight-link-sentinel:** passive URL normalization/input foundation; no public-host fetch, port scan, exploit or SSRF-capable inspection is enabled by the current README.
- **Foresight-scenario-studio:** local-first user-authored scenario/evidence drafts; no URL fetch, independent source verification, probability calculation or calibrated forecast.
- **Pi-neural-4d-observatory:** 4D/transaction-flow visual foundation with explicit network separation and provenance guardrails. It must not infer mining origin, P2P context, wallet identity or restriction state from ordinary transactions.
- **PFO-agent-economy:** creator listing and economics drafts only; no live publication, agent/contract execution, Pi settlement or PFO/PFOs issuance/redemption.
- **Foresight-cyber-defense:** CISA KEV advisories, defensive playbooks and owner-entered PQC inventory; no exploit execution, cryptographic scanning/key generation or compliance certification.
- **Hermes-hosting:** onboarding/management UI foundation for user-controlled local hosting; repo README does not assert that a live hosted agent service is deployed.
- **Foresight-community:** bilingual interactive preview. Live messaging remains disabled; Development schema/RLS is not proof of a Mainnet Community launch.

## Remaining source-sync acceptance gates

1. Configure \`PORTAL_SYNC_READ_TOKEN\` as a fine-grained token limited to **Contents: Read** on the nine private specialist repositories. Do not paste it into chat or commit it.
2. Run the parent workflow \`Sync nine specialist portal source snapshots\` so it emits a checksum-verified, review-only source snapshot PR. No auto-merge or deployment.
3. For each imported file, record source repository, source path, originating branch/PR where known, source commit SHA, source Git blob SHA/checksum, destination path, and any transformation.
4. Confirm source ownership/IP provenance and agree a license for each repository before distributing imported code as a community package.
5. Generate lockfiles using a reproducible npm process in each repository and test locked installs/builds before marking independent build parity complete.
6. Verify each portal's Testnet/Mainnet domain, Pi app registration, project secrets, server-side APIs, Supabase ownership/RLS, independent deployment and health.
7. Keep the host as the only Pi identity/payment/entitlement authority. Do not transfer/copy Mainnet user, wallet, payment, receipt or entitlement data to Testnet or specialist repositories.

## Current state

Repository provisioning and governance baselines are complete. Main-branch CI is currently green across all nine repositories. File-level source synchronization, licensing, lockfile reproducibility, and independent deployment/health acceptance remain incomplete. No production cut-over is claimed by this audit.
