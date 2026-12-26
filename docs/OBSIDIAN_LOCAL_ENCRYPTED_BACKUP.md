# PioneerVault local encrypted backup

## Scope

PioneerVault remains local-first. This feature adds a portable, passphrase-encrypted backup that is created and decrypted entirely inside the user's browser. It does not use Supabase, Cloudflare D1, a Worker endpoint, Pi authentication, a wallet, or a hosted AI model.

## Cryptographic envelope

- Cipher: AES-256-GCM with a 128-bit authentication tag.
- Key derivation: PBKDF2-HMAC-SHA-256 with 600,000 iterations.
- Per-export random salt: 16 bytes.
- Per-export random nonce/IV: 12 bytes.
- Additional authenticated data binds the envelope to the PioneerVault local-backup format/version.
- Strict envelope validation rejects unknown keys, altered parameters, malformed Base64, incorrect lengths and ciphertext outside the accepted size limit.
- The browser validates the plaintext backup format after successful decryption before merging any notes.

## User workflow

1. Enter a passphrase of 12–256 characters in the PioneerVault local backup field.
2. Choose **Export encrypted backup** to download a JSON envelope containing only ciphertext and cryptographic metadata.
3. On another browser/device, enter the same passphrase and import the encrypted JSON file. The application decrypts and validates it in memory, then merges notes into the current local vault while assigning new IDs to collisions.
4. The passphrase field is cleared after export/import and is never written to browser storage.

## Recovery and limits

The passphrase is not stored or recoverable. If it is lost, the encrypted backup cannot be decrypted. Keep the passphrase separately from the backup file. The encrypted envelope is a local file; the user is responsible for protecting it from unauthorized access.

This feature does not enable the cloud-copy route from PR #417, does not add the cloud-sync table migration, and does not upload vault data to any service. The existing plain local JSON backup remains available as a separate option. The encrypted plaintext size limit remains 1 MiB; the import file size bound allows for Base64/envelope overhead.

## Safety

- No wallet addresses, recovery phrases, private keys, payment receipts or subscription data belong in PioneerVault notes or passphrases.
- No external actions, scripts, HTML, plugin instructions or imported content are executed.
- This is client-side encryption for portability, not a server-side cloud-sync guarantee.
