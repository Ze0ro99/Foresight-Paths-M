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
- Cloudflare Workers Builds must use `npm run build:cloudflare` as its **Build command**. This runs the pinned OpenNext Cloudflare adapter (`@opennextjs/cloudflare@1.20.19`) and generates `.open-next/worker.js` plus `.open-next/assets`, which the root Wrangler config references.

In Cloudflare Dashboard → Workers & Pages → `foresight-paths-m` → Settings → Builds, set **Build command** to `npm run build:cloudflare`. Keep the Preview command as `npx wrangler preview`. Do not change the existing backup workflow; it already builds OpenNext using its explicit `wrangler.mainnet-backup.jsonc` config.

This dashboard Build command is a project setting and is not changed by a GitHub commit. After changing it, re-run the Preview build and verify that the OpenNext output is produced before Wrangler starts.
