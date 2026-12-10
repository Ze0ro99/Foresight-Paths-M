# Cloudflare Worker configuration and Preview isolation

## Worker identities

- The root `wrangler.jsonc` config targets the main application Worker: `foresight-paths-m`.
- `wrangler.mainnet-backup.jsonc` retains the isolated backup Worker identity: `foresight-paths-mainnet-backup`.
- The backup deployment workflow must pass `--config wrangler.mainnet-backup.jsonc` to OpenNext and every Wrangler command. Do not switch the backup workflow back to the root config.

## Worker Previews

Cloudflare Worker Previews do not inherit production variables, secrets or bindings. The root config therefore contains an explicit `previews.vars` block.

Preview is intentionally configured to use the separate Supabase development project `foresight-paths-dev` (`mlrbbnjoczpfmbgewgrm`) rather than the Mainnet project. This is a real, active development project; it is not a production database. Pi sandbox mode is enabled and all Mainnet/payment/ledger approval flags are false. The fee is zero.

Never put service-role keys, Pi application secrets, wallet credentials, Gemini API keys, or other secrets in `vars`. Supply any runtime secrets needed for Preview through Cloudflare's **Previews Base** secret settings, using development-only values. Do not copy Production secrets into Previews.

The Preview service binding is intentionally omitted. Cloudflare documents that Preview service bindings call a separately deployed Worker and cannot target another Worker's Preview. Adding a binding to a production Worker would break the isolation boundary.

## Deployment boundaries

- This configuration change does not deploy or promote a Worker.
- The separate backup deployment remains guarded by its existing CI and smoke-test workflow.
- Wrangler configuration-only changes are excluded from the Vercel application deployment workflow.
- Supabase Production schema, data and Edge Functions are not modified by the Preview fix.

## Official references

- [Cloudflare Worker Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/)
- [Cloudflare Worker Preview setup](https://developers.cloudflare.com/workers/previews/get-started/)
- [OpenNext Cloudflare CLI configuration options](https://opennext.js.org/cloudflare/cli)

## Cloudflare Workers Builds command

The project has two intentionally distinct build paths:

- Vercel and the regular Next.js workflow keep using `npm run build` (`next build`).
- Cloudflare Workers Builds uses the pinned OpenNext Cloudflare adapter (`@opennextjs/cloudflare@1.20.19`) and must produce `.open-next/worker.js` plus `.open-next/assets`, which the root Wrangler config references.

### Cloudflare Workers Builds settings

Cloudflare's build image normally installs dependencies before the Build command. The current repository lockfile may not yet include all OpenNext dependency entries added in `package.json`; the automatic `npm ci` therefore fails with `EUSAGE` before the OpenNext build can start.

For this isolated Worker Builds pipeline, set the build-time (not runtime) variable:

| Name | Value | Secret |
| --- | --- | --- |
| `SKIP_DEPENDENCY_INSTALL` | `true` | No |

Use this **Build command** to refresh the lockfile inside the ephemeral build container, install from that refreshed lock, and then create the Worker artifacts:

```sh
npm install --package-lock-only --ignore-scripts --no-audit --no-fund && npm ci --no-audit --no-fund && npm run build:cloudflare
```

Keep the **Deploy command** as `npx wrangler deploy`. The **Preview command** defaults to `npx wrangler preview`; keep that default for pull-request Preview builds. The Preview command creates or updates an isolated Preview and does not promote Production.

The regular GitHub Actions workflow independently refreshes the lockfile before its `npm ci` validation. The Workers Builds command performs the equivalent lock refresh in its own container because dashboard build settings are separate from GitHub Actions.

Do not change the production branch (`main`), root directory (`/`), or the separate backup Worker configuration. The backup workflow must continue to pass `--config wrangler.mainnet-backup.jsonc` to OpenNext and every Wrangler command.

This dashboard configuration does not deploy or promote a Worker by itself. After saving it, trigger a new pull-request Preview build and confirm that the OpenNext output is produced before Wrangler starts.

### Dashboard verification record

The Worker Builds dashboard was rechecked after the lockfile failure. The saved Build command is the complete command above, including the final `npm run build:cloudflare` step; `SKIP_DEPENDENCY_INSTALL=true` remains enabled so Cloudflare does not run its separate automatic `npm ci` first. The Deploy command remains `npx wrangler deploy`, the root directory remains `/`, and the production branch remains `main`. A fresh PR Preview build is required to validate this saved configuration; a prior failed build does not validate it.

For pull-request branches, configure the same Build command and `SKIP_DEPENDENCY_INSTALL=true` under **Previews Base** (the Preview build configuration is separate from Production). Set its Preview command to `npx wrangler preview`. Keep Production's Deploy command as `npx wrangler deploy`. The Preview settings were saved and re-opened for verification; the next PR push is the validation build.

The repository `package-lock.json` has now been regenerated and committed with the pinned OpenNext Cloudflare adapter, Wrangler, and their transitive dependencies. The lockfile contains the entries that were missing from earlier Workers Builds attempts, so `npm ci` no longer depends on an ephemeral lockfile rewrite. Validate this with a fresh PR Preview build before treating the Worker as ready.
