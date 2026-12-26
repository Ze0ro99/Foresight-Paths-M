# Free Mainnet access while payment recovery is in progress

## Available local agent workbench

The application exposes a browser-local free agent workbench that does not call the private Agent Workbench Edge Function. It is independent of Premium subscription checks and is available without a Pi sign-in.

The local mode:
- Creates and stores up to 20 reviewed prototype profiles in the current browser's `localStorage`.
- Uses the allowlist in `lib/free-agent-workbench.mjs`; arbitrary template keys are rejected.
- Reads only the public Mainnet cache through `GET /api/public-data` for news, hazards, CISA KEV, and source-registry records.
- Reuses the deterministic, reviewed `buildAgentRunSummary` implementation; it does not call a hosted model.
- Labels each run `local_read_only_simulation` and keeps results in component state.
- Does not call the private workbench endpoint, write to D1 or Supabase, or create cloud records.
- Does not publish marketplace listings, post community votes, rent or buy agents, sign, transfer, settle, or grant entitlements.

The mission text is profile metadata only. It is not interpreted as executable instructions and is not sent to an AI model. Users should not store passwords, wallet keys, recovery phrases, or payment details in local profiles because browser `localStorage` is not automatically encrypted.

## Offline backup and restore

Users can export their local profiles to a versioned JSON backup and restore that backup in another browser or device. The importer validates the schema version, approved template allowlist, profile fields, duplicate IDs, profile count and 96 KiB file-size bound before replacing anything. Restore requires an explicit browser confirmation and replaces the current local profile list atomically; invalid files are rejected without partial import.

The backup contains profile names, missions and template identifiers only. It does not include run results, cloud state, wallet credentials, passwords, API keys or payment information. JSON backups are **not encrypted**; users should keep the file private and must not include secrets in mission notes.

## Data limits

The local runner uses the current public-cache snapshot. It validates the dataset envelope and count before analysis and keeps source URLs, evidence class and timestamps. A partial or empty dataset remains partial/unavailable; it is never converted to an all-clear. The cache refresh gate is still disabled pending an accepted retention/capacity policy, so this mode is not a promise of live or continuously refreshed data.

## Mainnet release boundary

The local workbench can be released independently of Supabase recovery because it reads the public-cache API and stores profiles in the user's browser. The private cloud workbench, account-level persistence, shared community features, marketplace writes, Premium entitlements and all Pi payment/settlement actions remain behind their existing server-side controls until Supabase is healthy and the relevant acceptance checks pass.

This implementation does not enable any payment flag and does not change or migrate Mainnet data.
