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

Cloudflare Workers Builds performs its normal dependency installation before the configured Build command. The repository `package-lock.json` has been regenerated and committed with the pinned OpenNext Cloudflare adapter, Wrangler, and their transitive dependencies. The earlier missing lock entries are now present, and a later Preview build confirmed that `npm clean-install` succeeds.

The verified Workers Builds **Build command** is now:

```sh
npm run build:cloudflare
```

This invokes the pinned OpenNext adapter and must produce `.open-next/worker.js` plus `.open-next/assets`, which the root Wrangler config references. Do not replace it with `npm run build`, which only runs the regular Next.js build.

Keep the Production **Deploy command** as `npx wrangler deploy`. For non-production branches, Cloudflare's documented default **Preview command** is `npx wrangler preview`; the dashboard form for this Worker did not expose a separate Preview command field during verification, so the default has not been overridden.

The build-time `SKIP_DEPENDENCY_INSTALL` variable has been removed. This allows Workers Builds to perform its standard dependency install against the now-synchronized lockfile. No build-time variables or secrets are required for this step.

The regular GitHub Actions workflow still refreshes the lockfile for its own validation, while the committed lockfile now keeps Cloudflare's independent install step in sync.

Do not change the production branch (`main`), root directory (`/`), or the separate backup Worker configuration. The backup workflow must continue to pass `--config wrangler.mainnet-backup.jsonc` to OpenNext and every Wrangler command.

### Dashboard verification record

The Workers Builds dashboard was reopened after the lockfile sync. The Build command was saved as `npm run build:cloudflare`; the Production Deploy command remains `npx wrangler deploy`; root directory remains `/`; production branch remains `main`; include paths remain `*`; build cache remains enabled; and no build-time variables or secrets remain configured.

A Preview build after the lockfile commit successfully completed dependency installation and the regular Next.js build, but it used the old `npm run build` command and failed in Deploying. The updated Build command is intended to correct that mismatch. A fresh Preview build is still required to verify OpenNext output and a Preview URL. No Production Worker deployment or promotion has been performed.
