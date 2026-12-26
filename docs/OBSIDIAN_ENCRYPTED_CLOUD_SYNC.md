# PioneerVault Encrypted Cloud Copy

**Status:** implementation and tests are in this branch. The shared Development project has the encrypted-sync table applied and its RLS/grants/constraints have been verified; Pi Browser upload/restore acceptance is still pending.  
**Default:** local-only browser storage. Cloud transfer is never automatic.

## Privacy model

PioneerVault remains a private local-first workspace. No note is uploaded when the user creates, edits, imports, searches, exports or builds a Canvas graph.

The optional cloud-copy controls require a deliberate user action and a passphrase. Before a request leaves the browser, the app serializes the local vault and encrypts it with:

- PBKDF2-HMAC-SHA-256, 600,000 iterations, a random 16-byte salt.
- AES-256-GCM with a fresh random 12-byte nonce and 128-bit authentication tag.
- A fixed application-specific authenticated-data value to prevent ciphertext from being reinterpreted as another data format.

The API receives only the encrypted envelope. It never receives the passphrase or plaintext notes. It stores the verified Pi UID, encrypted envelope, revision and timestamps. The browser performs all decryption and validates the restored PioneerVault JSON before replacing local notes.

The envelope is versioned and strictly validated. Unknown keys, KDF changes, malformed Base64, wrong salt/nonce sizes, and ciphertext outside the vault size limit are rejected.

## Authentication and database boundary

- Each read, upload and delete request requires the encrypted Pi application session to be revalidated against Pi Platform.
- Mutating requests require the exact same-origin `Origin` header and a bounded JSON body.
- The server resolves Supabase through the existing network-aware project-boundary helper. Mainnet and Testnet continue to select separate project refs.
- The Development table has RLS enabled, no client-facing policies, and explicit revocation for `PUBLIC`, `anon` and `authenticated`. Live checks confirmed all four table privileges are false for both client roles. The API accepts only the server-side `SUPABASE_SECRET_KEY`; it rejects a legacy `service_role` JWT, and the key is never exposed to the browser. The envelope constraints were read back from PostgreSQL and match the version-1 format contract.
- The row is keyed by the verified Pi UID, not a Supabase Auth UID. The endpoint never accepts an owner UID from the browser.
- Revision-conditional insert/update/delete prevents one device from silently overwriting a newer cloud copy. A conflict returns HTTP 409 and requires the user to re-check the remote revision.
- The table has no plaintext note title/body fields and no public REST access. It is not an AI retrieval index.

## User workflow

1. Keep using PioneerVault as usual; the local vault is unchanged by this feature.
2. Select **Check cloud copy** to inspect whether an encrypted copy exists for the current Pi account.
3. Enter a passphrase of at least 12 characters and select **Upload encrypted copy**. The browser encrypts the complete saved vault before making the request.
4. On another device, sign in with the same Pi account, check the cloud copy, enter the same passphrase and choose **Restore to this device**.
5. Restore explicitly asks before replacing the current local vault. Export a local backup first when both copies need to be kept.
6. The encrypted cloud copy can be removed separately. Deleting it does not affect local browser notes.

The passphrase is held only in component memory during the requested action and is cleared afterward. It is never written to browser storage or sent to the server. The project cannot recover a forgotten passphrase or decrypt the cloud copy on the user's behalf.

## Operational limits and release gates

- The local vault limit remains 100 notes and 1 MiB total serialized backup size.
- Cloud transfer is manual; no background sync, Realtime subscription, model prompt, vector embedding, GitHub sync or agent access is added.
- A missing migration or unavailable Supabase database fails closed with a generic service-unavailable response. Local editing/import/export continue to work.
- The migration is recorded in shared Dev as `20261223161916` (`pioneer_vault_encrypted_cloud_sync_20261223`) and the repository filename is aligned to that exact version. The table currently contains zero rows. Exact-head CI and Cloudflare Preview must pass, then complete authenticated Pi Browser upload/restore/conflict/delete acceptance.
- Do not apply this migration to Supabase Mainnet until SQL connectivity and verified backup/recovery are restored, then perform owner-reviewed rollout.
- Mainnet payment, entitlement, wallet, Hermes reward and marketplace data are outside this feature.


## Default-off rollout controls

Cloud sync is disabled unless both
`PI_OBSIDIAN_CLOUD_SYNC_ENABLED=true` on the Node server and
`NEXT_PUBLIC_PI_OBSIDIAN_CLOUD_SYNC_ENABLED=true` in the client build are
explicitly configured. With either flag absent, the local PioneerVault remains
available and the cloud-transfer panel stays hidden; the API fails closed
before identity, database or write operations.

The API accepts only the server-side `SUPABASE_SECRET_KEY` configuration.
It does not fall back to a legacy `service_role` JWT. Do not enable the two
flags until the Mainnet Supabase connection and backup/recovery checks pass,
the migration is approved, and Pi Browser upload/restore/conflict/delete
acceptance completes.
