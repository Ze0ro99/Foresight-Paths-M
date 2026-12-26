import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptLocalVaultBackup,
  encryptLocalVaultBackup,
  encryptLocalVaultPlaintext,
  decryptLocalVaultPlaintext,
  validateLocalVaultEncryptedBackup,
  LOCAL_VAULT_KDF_ITERATIONS,
} from '../lib/obsidian/local-vault-crypto.mjs';
import { normalizeVaultNote } from '../lib/obsidian/pioneer-vault.mjs';

const passphrase = 'pioneer vault passphrase - local only';

function sampleNotes() {
  return [
    normalizeVaultNote({
      id: 'local-note-encrypted-1',
      title: 'Private PioneerVault observation',
      body: 'Confidential notes that must not appear in the exported envelope.',
      tags: ['local', 'private'],
      sourceUrl: 'https://example.org/source',
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    }),
  ];
}

test('local encrypted PioneerVault backup round-trips with AES-256-GCM and PBKDF2', async () => {
  const notes = sampleNotes();
  const envelope = await encryptLocalVaultBackup(notes, passphrase);
  const serialized = JSON.stringify(envelope);
  assert.equal(envelope.version, 1);
  assert.equal(envelope.cipher, 'AES-256-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.equal(envelope.iterations, LOCAL_VAULT_KDF_ITERATIONS);
  assert.doesNotMatch(serialized, /Private PioneerVault observation|Confidential notes|pioneer vault passphrase/);

  const restored = await decryptLocalVaultBackup(envelope, passphrase);
  assert.equal(restored.notes.length, 1);
  assert.equal(restored.notes[0].title, notes[0].title);
  assert.equal(restored.notes[0].body, notes[0].body);
  assert.deepEqual(restored.notes[0].tags, notes[0].tags);
});

test('each local vault encryption receives a fresh salt and nonce', async () => {
  const notes = sampleNotes();
  const [first, second] = await Promise.all([
    encryptLocalVaultBackup(notes, passphrase),
    encryptLocalVaultBackup(notes, passphrase),
  ]);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test('wrong passphrase and tampered ciphertext fail without exposing plaintext', async () => {
  const envelope = await encryptLocalVaultBackup(sampleNotes(), passphrase);
  await assert.rejects(
    () => decryptLocalVaultBackup(envelope, 'wrong passphrase with enough length'),
    /Unable to decrypt this vault/,
  );
  const tampered = { ...envelope, ciphertext: 'A'.repeat(envelope.ciphertext.length) };
  await assert.rejects(
    () => decryptLocalVaultPlaintext(tampered, passphrase),
    /Unable to decrypt this vault/,
  );
});

test('local encrypted envelope rejects extra fields and changed crypto parameters', async () => {
  const envelope = await encryptLocalVaultBackup(sampleNotes(), passphrase);
  assert.throws(
    () => validateLocalVaultEncryptedBackup({ ...envelope, plaintext: 'not allowed' }),
    /unsupported fields/i,
  );
  assert.throws(
    () => validateLocalVaultEncryptedBackup({ ...envelope, iterations: 1000 }),
    /cryptographic parameters/i,
  );
  assert.throws(
    () => validateLocalVaultEncryptedBackup({ ...envelope, iv: 'AAAA' }),
    /length is invalid/i,
  );
});

test('local encrypted backup checks passphrase and plaintext size before encryption', async () => {
  await assert.rejects(
    () => encryptLocalVaultPlaintext('small payload', 'short'),
    /between 12 and 256/i,
  );
  await assert.rejects(
    () => encryptLocalVaultPlaintext('x'.repeat(1024 * 1024 + 1), passphrase),
    /1 MiB/i,
  );
});

test('Obsidian UI keeps local encryption in browser memory and never enables cloud sync', async () => {
  const { readFile } = await import('node:fs/promises');
  const component = await readFile(new URL('../components/ObsidianCanvasWorkbench.tsx', import.meta.url), 'utf8');
  assert.match(component, /encryptLocalVaultBackup\(notes, backupPassphrase\)/);
  assert.match(component, /decryptLocalVaultBackup\(parsed, backupPassphrase\)/);
  assert.match(component, /setBackupPassphrase\(''\)/);
  assert.match(component, /backupPassphraseHelp/);
  assert.doesNotMatch(component, /\/api\/obsidian\/sync/);
  assert.doesNotMatch(component, /PI_OBSIDIAN_CLOUD_SYNC_ENABLED/);
});
