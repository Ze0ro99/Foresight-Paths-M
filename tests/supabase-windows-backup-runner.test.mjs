import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../scripts/windows/run-supabase-mainnet-encrypted-backup.ps1', import.meta.url), 'utf8');

test('Windows Mainnet backup runner accepts only hidden secure prompts for URL and encryption key', () => {
  assert.match(source, /Read-Host .*Mainnet PostgreSQL URL.*-AsSecureString/);
  assert.match(source, /Read-Host .*encryption key.*-AsSecureString/);
  assert.match(source, /SecureStringToBSTR/);
  assert.match(source, /ZeroFreeBSTR/);
  assert.match(source, /\\^\\[0-9a-fA-F\\]\\{64\\}\\$/);
});

test('Windows backup runner restricts the per-run directory and refuses non-encrypted or remote destinations', () => {
  assert.match(source, /SetAccessRuleProtection\\(\\$true, \\$false\\)/);
  assert.match(source, /S-1-5-18/);
  assert.match(source, /S-1-5-32-544/);
  assert.match(source, /AreAccessRulesProtected/);
  assert.match(source, /DriveType\\]::Fixed/);
  assert.match(source, /volume is encrypted.*Type YES/);
  assert.match(source, /StartsWith\\(\\$uncPrefix\\)/);
  assert.match(source, /backupParent.*must be outside/i);
});

test('Windows backup runner performs Mainnet preflight and disk headroom checks before encrypted dump', () => {
  assert.match(source, /db\\.zbnhrfndkonltgvwsiev\\.supabase\\.co/);
  assert.match(source, /postgres\\.zbnhrfndkonltgvwsiev:/);
  assert.match(source, /--preflight/);
  assert.match(source, /\\|false\\|off\\|/);
  assert.match(source, /AvailableFreeSpace/);
  assert.match(source, /--backup/);
  assert.match(source, /ciphertextSha256/);
  assert.match(source, /gcmAuthentication/);
  assert.match(source, /pgDumpCompletionFooter/);
});

test('Windows backup runner clears or restores process-scoped secrets and never emits secret variables', () => {
  assert.match(source, /Remove-Item Env:SUPABASE_DB_URL/);
  assert.match(source, /Remove-Item Env:SUPABASE_BACKUP_ENCRYPTION_KEY/);
  assert.match(source, /Remove-Item Env:SUPABASE_BACKUP_DIR/);
  assert.doesNotMatch(source, /Write-Host\\s+\\$databaseUrl/i);
  assert.doesNotMatch(source, /Write-Host\\s+\\$encryptionKey/i);
  assert.doesNotMatch(source, /Start-Process.*SUPABASE_DB_URL/i);
});
