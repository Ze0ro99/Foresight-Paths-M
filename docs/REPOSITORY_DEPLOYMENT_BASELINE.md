# Existing Testnet / Mainnet Deployment Baseline

**Read-only verification date:** 13 December 2026.  
This is an inventory snapshot from GitHub, Supabase and Vercel connectors. It does not mean all portals have been separated or deployed independently.

## Verified network resources

| Lane | Git repository | Default branch / observed commit | Vercel project | Latest deployment | Supabase project |
|---|---|---|---|---|---|
| Testnet | `Ze0ro99/Foresight-Paths` | `main` / `b95b3055e87dba8fae4172542d2fc212c5fb59f2` | `foresight-paths-observatory` | `READY`, production target; alias includes `foresight-paths-observatory.vercel.app` | `foresight-paths-dev`, `ACTIVE_HEALTHY`, eu-central-1 |
| Mainnet | `Ze0ro99/Foresight-Paths-M` | `main` / `0147823c4e954be38cb684d9c23ed7e4a9c760f8e794a655fe4a28c59306cd4a` | `foresight-paths-mainnet` | `READY`, production target; deployment record returned no alias and project metadata returned no domain | `foresight-paths-mainnet`, `ACTIVE_HEALTHY`, eu-central-1 |

The GitHub Mainnet README states that the canonical public application URL is `https://foresight-paths-mainnet.vercel.app`. Because the current Vercel project/deployment metadata did not return that alias, verify the alias/domain in Vercel before changing DNS or assigning it to a service. Do not infer domain ownership from a deployment's READY status alone.

## Additional similarly named Vercel project

- Project: `foresight-paths-m`.
- Latest observed deployment: `ERROR`, no production target.
- Git source: Mainnet repository `Foresight-Paths-M`, branch `fix/cloudflare-preview-origin-mainnet-20261212`.
- Error: `NEXT_NO_VERSION` — no Next.js version detected in the configured build root.
- This is not the verified canonical Mainnet production deployment above. Do not connect new repositories or promote production from this project without correcting and reviewing its root-directory/build configuration.

## Implications for the split

1. Keep the existing Testnet and Mainnet lanes as the only canonical Pi network environments during the first extraction wave.
2. Give each specialist repository a separate CI/build identity and a Testnet candidate plus a separately gated Mainnet target.
3. Avoid blindly creating eighteen Vercel projects. Prefer a small, documented number of projects with strictly isolated Testnet/Mainnet environment scopes and distinct registered app URLs; provision extra projects only when separate root directories/domains/secrets require them.
4. Each Pi app registration must be network-specific. A Testnet registration cannot be converted into Mainnet by changing an environment variable.
5. Reuse the existing two Supabase network projects only through explicitly owned schemas and RLS. Do not create a new database per portal by default, and do not copy production payment, subscription, wallet or user rows into Testnet.
6. Before a portal is exposed in Mainnet, verify its actual Pi Browser URL, Pi SDK network flag, identity/session path, service role boundaries, read-only data contract, health endpoint, and rollback.
7. No Vercel project, domain alias, Worker route, Supabase migration or production environment variable is changed by this inventory.

## Status

- [x] Existing Testnet Git repository identified.
- [x] Existing Mainnet Git repository identified.
- [x] Both Supabase network projects found and reported `ACTIVE_HEALTHY`.
- [x] Current Testnet production deployment identified as `READY`.
- [x] Current Mainnet production deployment identified as `READY`.
- [x] Non-canonical similarly named Vercel error project identified.
- [ ] Verify Mainnet canonical alias/domain in the Vercel project settings before routing changes.
- [ ] Provision the nine specialist GitHub repositories.
- [ ] Configure each service's isolated Testnet/Mainnet CI and deployment targets.
