# Nine-repository source synchronization

This repository owns the MAINNET application boundary. The nine specialist repositories are independent source repositories. This workflow reads their main branches and proposes checksum-verified source snapshots through a pull request.

## One-time GitHub configuration

Create a fine-grained personal access token (or an equivalent GitHub App installation token) with Contents: Read-only access to these nine private repositories only:

- PFO-wallet
- Foresight-intelligence
- Foresight-link-sentinel
- Foresight-scenario-studio
- Pi-neural-4d-observatory
- PFO-agent-economy
- Foresight-cyber-defense
- Hermes-hosting
- Foresight-community

Store it as the Actions secret PORTAL_SYNC_READ_TOKEN in this parent repository. Do not paste it into chat, commit it, add it to Vercel, or place it in a browser variable. The workflow uses the parent's built-in GITHUB_TOKEN only to create a branch and pull request in this repository.

## Operation

- Manual trigger: GitHub Actions → Sync nine specialist portal source snapshots → Run workflow.
- Scheduled trigger: every six hours.
- Each snapshot records source repository, branch, exact commit SHA, deployment URL, archive size and SHA-256 digest.
- Archives exclude Git metadata, environment files, build output, node_modules and common private-key file extensions. The workflow refuses export when a sensitive-looking tracked file is found.
- Updates are pushed to sync/portal-source-snapshots and opened as a pull request into main. The workflow never merges or deploys it.

## Network and financial boundaries

This is the MAINNET parent. The sync manifest records the isolated Mainnet destination and Supabase project. It does not copy database rows, Pi receipts, entitlements, gifts, wallet balances, private keys or service credentials.

- Mainnet payment and entitlement operations remain owned by the Mainnet platform.
- Testnet records and credentials are never copied into this repository.
- PFO/PFOs remain internal application points; source synchronization does not create, transfer or redeem them.

## Important distinction

A source snapshot PR is not yet application integration. The archives are intentionally not executed or imported by Next.js. A reviewed integration change must separately map selected components and routes into the parent app, reconcile dependencies and localization, enforce the parent app's authentication and server-side authorization, and pass network-specific acceptance tests before any release.
