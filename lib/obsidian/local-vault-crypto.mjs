import {
  MAX_VAULT_BYTES,
  parseVaultBackup,
  serializeVaultBackup,
} from './pioneer-vault.mjs';

export const LOCAL_VAULT_ENCRYPTED_BACKUP_VERSION = 1;
export const LOCAL_VAULT_KDF = 'PBKDF2-SHA256';
export const LOCAL_VAULT_CIPHER = 'AES-256-GCM';
export const LOCAL_VAULT_KDF_ITERATIONS = 600_000;
export const MIN_LOCAL_VAULT_PASSPHRASE_CHARS = 12;
export const MAX_LOCAL_VAULT_PASSPHRASE_CHARS = 256;
export const MAX_LOCAL_VAULT_CIPHERTEXT_BYTES = MAX_VAULT_BYTES + 16;

const ENVELOPE_KEYS = [
  'version',
  'cipher',
  'kdf',
  'iterations',
  'salt',
  'iv',
  'ciphertext',
].sort();
const AAD = new TextEncoder().encode('ForesightPaths:PioneerVault:encrypted-local-backup:v1');

function assertPassphrase(passphrase) {
  if (typeof passphrase !== 'string' ||
      passphrase.length < MIN_LOCAL_VAULT_PASSPHRASE_CHARS ||
      passphrase.length > MAX_LOCAL_VAULT_PASSPHRASE_CHARS) {
    throw new TypeError('Use a vault passphrase between 12 and 256 characters.');
  }
}

function getCrypto(cryptoApi) {
  const resolved = cryptoApi ?? globalThis.crypto;
  if (!resolved?.subtle || typeof resolved.getRandomValues !== 'function') {
    throw new Error('This browser does not provide the Web Crypto API required for encrypted local vault backup.');
  }
  return resolved;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

function base64ToBytes(value, fieldName) {
  if (typeof value !== 'string' || !value || value.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new TypeError('Encrypted vault ' + fieldName + ' is malformed.');
  }
  let binary;
  try {
    binary = atob(value);
  } catch {
    throw new TypeError('Encrypted vault ' + fieldName + ' is malformed.');
  }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (bytesToBase64(bytes) !== value) {
    throw new TypeError('Encrypted vault ' + fieldName + ' is not canonical Base64.');
  }
  return bytes;
}

export function validateLocalVaultEncryptedBackup(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Encrypted vault envelope must be an object.');
  }
  const keys = Object.keys(value).sort();
  if (keys.length !== ENVELOPE_KEYS.length || keys.some((key, index) => key !== ENVELOPE_KEYS[index])) {
    throw new TypeError('Encrypted vault envelope contains unsupported fields.');
  }
  if (value.version !== LOCAL_VAULT_ENCRYPTED_BACKUP_VERSION ||
      value.cipher !== LOCAL_VAULT_CIPHER ||
      value.kdf !== LOCAL_VAULT_KDF ||
      value.iterations !== LOCAL_VAULT_KDF_ITERATIONS) {
    throw new TypeError('Encrypted vault format or cryptographic parameters are unsupported.');
  }
  const maxCiphertextBase64Chars = Math.ceil(MAX_LOCAL_VAULT_CIPHERTEXT_BYTES / 3) * 4;
  if (typeof value.salt !== 'string' || value.salt.length !== 24 ||
      typeof value.iv !== 'string' || value.iv.length !== 16 ||
      typeof value.ciphertext !== 'string' || value.ciphertext.length < 24 ||
      value.ciphertext.length > maxCiphertextBase64Chars) {
    throw new TypeError('Encrypted vault salt, nonce or ciphertext length is invalid.');
  }

  const salt = base64ToBytes(value.salt, 'salt');
  const iv = base64ToBytes(value.iv, 'nonce');
  const ciphertext = base64ToBytes(value.ciphertext, 'ciphertext');
  if (salt.byteLength !== 16 || iv.byteLength !== 12) {
    throw new TypeError('Encrypted vault salt or nonce has an invalid length.');
  }
  if (ciphertext.byteLength < 16 || ciphertext.byteLength > MAX_LOCAL_VAULT_CIPHERTEXT_BYTES) {
    throw new TypeError('Encrypted vault ciphertext is outside the accepted size limits.');
  }
  return {
    version: value.version,
    cipher: value.cipher,
    kdf: value.kdf,
    iterations: value.iterations,
    salt: value.salt,
    iv: value.iv,
    ciphertext: value.ciphertext,
  };
}

async function deriveVaultKey(passphrase, salt, cryptoApi) {
  const material = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: LOCAL_VAULT_KDF_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypt a PioneerVault JSON backup entirely in the browser.
 * The passphrase and plaintext are never included in the returned envelope.
 */
export async function encryptLocalVaultPlaintext(plaintext, passphrase, { cryptoApi } = {}) {
  assertPassphrase(passphrase);
  if (typeof plaintext !== 'string') throw new TypeError('Vault backup must be text.');
  const plainBytes = new TextEncoder().encode(plaintext);
  if (plainBytes.byteLength > MAX_VAULT_BYTES) {
    throw new TypeError('Vault backup exceeds the 1 MiB encrypted local backup limit.');
  }

  const crypto = getCrypto(cryptoApi);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(passphrase, salt, crypto);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 },
    key,
    plainBytes,
  );

  return validateLocalVaultEncryptedBackup({
    version: LOCAL_VAULT_ENCRYPTED_BACKUP_VERSION,
    cipher: LOCAL_VAULT_CIPHER,
    kdf: LOCAL_VAULT_KDF,
    iterations: LOCAL_VAULT_KDF_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  });
}

/**
 * Decrypts only on the client. A wrong passphrase and a modified payload share
 * one generic error so the routine does not expose cryptographic detail.
 */
export async function decryptLocalVaultPlaintext(envelope, passphrase, { cryptoApi } = {}) {
  assertPassphrase(passphrase);
  const checked = validateLocalVaultEncryptedBackup(envelope);
  const crypto = getCrypto(cryptoApi);
  const salt = base64ToBytes(checked.salt, 'salt');
  const iv = base64ToBytes(checked.iv, 'nonce');
  const ciphertext = base64ToBytes(checked.ciphertext, 'ciphertext');
  const key = await deriveVaultKey(passphrase, salt, crypto);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 },
      key,
      ciphertext,
    );
    const plainBytes = new Uint8Array(decrypted);
    if (plainBytes.byteLength > MAX_VAULT_BYTES) {
      throw new TypeError('Decrypted vault exceeds the 1 MiB limit.');
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(plainBytes);
  } catch {
    throw new Error('Unable to decrypt this vault. Check the passphrase or use an unmodified encrypted copy.');
  }
}

export async function encryptLocalVaultBackup(notes, passphrase, options) {
  return encryptLocalVaultPlaintext(serializeVaultBackup(notes), passphrase, options);
}

export async function decryptLocalVaultBackup(envelope, passphrase, options) {
  const plaintext = await decryptLocalVaultPlaintext(envelope, passphrase, options);
  return parseVaultBackup(plaintext);
}
