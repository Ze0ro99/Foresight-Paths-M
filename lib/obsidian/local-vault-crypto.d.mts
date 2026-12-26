export interface LocalVaultEncryptedBackupEnvelope {
  version: 1;
  cipher: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export const LOCAL_VAULT_ENCRYPTED_BACKUP_VERSION: 1;
export const LOCAL_VAULT_KDF: "PBKDF2-SHA256";
export const LOCAL_VAULT_CIPHER: "AES-256-GCM";
export const LOCAL_VAULT_KDF_ITERATIONS: number;
export const MIN_LOCAL_VAULT_PASSPHRASE_CHARS: number;
export const MAX_LOCAL_VAULT_PASSPHRASE_CHARS: number;
export const MAX_LOCAL_VAULT_CIPHERTEXT_BYTES: number;

export interface LocalVaultNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
}

export function validateLocalVaultEncryptedBackup(
  envelope: unknown,
): LocalVaultEncryptedBackupEnvelope;
export function encryptLocalVaultPlaintext(
  plaintext: string,
  passphrase: string,
  options?: { cryptoApi?: Crypto },
): Promise<LocalVaultEncryptedBackupEnvelope>;
export function decryptLocalVaultPlaintext(
  envelope: unknown,
  passphrase: string,
  options?: { cryptoApi?: Crypto },
): Promise<string>;
export function encryptLocalVaultBackup(
  notes: unknown[],
  passphrase: string,
  options?: { cryptoApi?: Crypto },
): Promise<LocalVaultEncryptedBackupEnvelope>;
export function decryptLocalVaultBackup(
  envelope: unknown,
  passphrase: string,
  options?: { cryptoApi?: Crypto },
): Promise<{ notes: LocalVaultNote[]; exportedAt: string }>;
