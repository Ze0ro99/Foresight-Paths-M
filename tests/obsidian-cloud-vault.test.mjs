import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  decryptVaultBackup,
  encryptVaultBackup,
  encryptVaultPlaintext,
  decryptVaultPlaintext,
  validateEncryptedVaultEnvelope,
  PIONEER_VAULT_KDF_ITERATIONS,
} from '../lib/obsidian/cloud-vault-crypto.mjs';
import { normalizeVaultNote } from '../lib/obsidian/pioneer-vault.mjs';

const passphrase = 'correct horse battery staple - vault';

function sampleNotes() {
  return [
    normalizeVaultNote({
      id: 'note-private-1',
      title: 'Private field observation',
      body: 'A private note body that must never appear in the server envelope.',
      tags: ['research', 'private'],
      sourceUrl: 'https://example.org/evidence',
      createdAt: '2026-12-23T12:00:00.000Z',
      updatedAt: '2026-12-23T12:00:00.000Z',
    }),
  ];
}

test('PioneerVault encrypted copy round-trips using browser-compatible AES-GCM', async () => {
  const notes = sampleNotes();
  const envelope = await encryptVaultBackup(notes, passphrase);
  const serialized = JSON.stringify(envelope);
  assert.equal(envelope.version, 1);
  assert.equal(envelope.cipher, 'AES-256-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.iterations, PIONEER_VAULT_KDF_ITERATIONS);
  assert.doesNotMatch(serialized, /Private field observation|private note body|correct horse battery staple/);

  const restored = await decryptVaultBackup(envelope, passphrase);
  assert.equal(restored.notes.length, 1);
  assert.equal(restored.notes[0].title, notes[0].title);
  assert.equal(restored.notes[0].body, notes[0].body);
  assert.deepEqual(restored.notes[0].tags, notes[0].tags);
});

test('each encryption uses a fresh salt and nonce for the same local vault', async () => {
  const notes = sampleNotes();
  const [first, second] = await Promise.all([
    encryptVaultBackup(notes, passphrase),
    encryptVaultBackup(notes, passphrase),
  ]);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test('a wrong passphrase and a modified ciphertext fail without returning plaintext', async () => {
  const envelope = await encryptVaultBackup(sampleNotes(), passphrase);
  await assert.rejects(
    () => decryptVaultBackup(envelope, 'wrong but long enough passphrase'),
    /Unable to decrypt this vault/,
  );
  const tampered = { ...envelope, ciphertext: 'A'.repeat(envelope.ciphertext.length) };
  await assert.rejects(
    () => decryptVaultPlaintext(tampered, passphrase),
    /Unable to decrypt this vault/,
  );
});

test('encrypted envelope validation rejects extra fields, changed KDF work and malformed IVs', async () => {
  const envelope = await encryptVaultBackup(sampleNotes(), passphrase);
  assert.throws(() => validateEncryptedVaultEnvelope({ ...envelope, plaintext: 'not allowed' }), /unsupported fields/);
  assert.throws(() => validateEncryptedVaultEnvelope({ ...envelope, iterations: 1000 }), /cryptographic parameters/);
  assert.throws(() => validateEncryptedVaultEnvelope({ ...envelope, iv: 'AAAA' }), /length is invalid/);
});

test('encrypted backup enforces passphrase and plaintext size limits before encryption', async () => {
  await assert.rejects(() => encryptVaultPlaintext('data', 'short'), /between 12 and 256/);
  await assert.rejects(() => encryptVaultPlaintext('x'.repeat(1024 * 1024 + 1), passphrase), /1 MiB/);
});

test('server route requires a verified Pi identity and stores only opaque envelopes with optimistic concurrency', async () => {
  const route = await readFile(new URL('../app/api/obsidian/sync/route.ts', import.meta.url), 'utf8');
  assert.match(route, /getPiRequestIdentity/);
  assert.match(route, /PI_OBSIDIAN_CLOUD_SYNC_ENABLED === 'true'/);
  assert.match(route, /keyKind !== 'secret_key'/);
  assert.doesNotMatch(route, /legacy_service_role_jwt/);
  assert.match(route, /OBSIDIAN_CLOUD_SYNC_DISABLED/);
  assert.equal((route.match(/if \(!isCloudSyncEnabled\(\)\) return cloudSyncDisabled\(\);/g) ?? []).length, 3);
  assert.match(route, /request\.nextUrl\.origin/);
  assert.match(route, /readBoundedJsonObject/);
  assert.match(route, /getSupabaseServerUrl/);
  assert.match(route, /getSupabaseServerHeaders/);
  assert.match(route, /owner_pi_uid/);
  assert.match(route, /revision: 'eq\.' \+ expectedRevision/);
  assert.match(route, /resolution=ignore-duplicates,return=representation/);
  assert.match(route, /validateEncryptedVaultEnvelope/);
  assert.match(route, /MAX_REQUEST_BYTES = 1_450_000/);
  assert.match(route, /response\.body\.getReader\(\)/);
  assert.match(route, /MAX_RESPONSE_BYTES = 1_500_000/);
  assert.match(route, /expectedRevision >= Number\.MAX_SAFE_INTEGER/);
  assert.doesNotMatch(route, /notes\s*:/);
  assert.doesNotMatch(route, /passphrase\s*:/i);
  assert.doesNotMatch(route, /console\.(?:log|error)/);
});

test('cloud sync schema is server-only and has no plaintext note columns or public policies', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261223161916_pioneer_vault_encrypted_cloud_sync_20261223.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /create table if not exists public\.pioneer_vault_syncs/i);
  assert.match(migration, /owner_pi_uid text primary key/i);
  assert.match(migration, /envelope jsonb not null/i);
  assert.match(migration, /envelope \?& array\['version', 'cipher', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext'\]/i);
  assert.match(migration, /envelope - 'version' - 'cipher' - 'kdf' - 'iterations' - 'salt' - 'iv' - 'ciphertext'/i);
  assert.doesNotMatch(migration, /jsonb_object_length/i);
  assert.match(migration, /alter table public\.pioneer_vault_syncs enable row level security/i);
  assert.match(migration, /revoke all privileges[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant select, insert, update, delete[\s\S]*to service_role/i);
  assert.doesNotMatch(migration, /create policy/i);
  const tableDefinition = migration.match(/create table if not exists public\.pioneer_vault_syncs \([\s\S]*?\n\);/i)?.[0];
  assert.ok(tableDefinition, 'encrypted sync table definition must be present');
  assert.doesNotMatch(tableDefinition, /note_body|note_title|plaintext/i);
});

test('Obsidian UI keeps cloud transfer manual and clears passphrases after operations', async () => {
  const component = await readFile(new URL('../components/ObsidianCanvasWorkbench.tsx', import.meta.url), 'utf8');
  assert.match(component, /NEXT_PUBLIC_PI_OBSIDIAN_CLOUD_SYNC_ENABLED === 'true'/);
  assert.match(component, /encryptVaultBackup\(notes, cloudPassphrase\)/);
  assert.match(component, /decryptVaultBackup\(remote\.envelope, cloudPassphrase\)/);
  assert.match(component, /onClick=\{\(\) => void uploadEncryptedCloudVault\(\)\}/);
  assert.match(component, /onClick=\{\(\) => void restoreEncryptedCloudVault\(\)\}/);
  assert.match(component, /setCloudPassphrase\(''\)/);
  assert.match(component, /window\.confirm\(copy\.cloudRestoreConfirm\)/);
  assert.match(component, /copy\.cloudPrivacy/);
  assert.doesNotMatch(component, /localStorage\.setItem\([^)]*cloudPassphrase/i);
});
