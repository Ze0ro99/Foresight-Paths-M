import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../scripts/windows/run-supabase-mainnet-encrypted-backup.ps1', import.meta.url), 'utf8');

test('Windows Mainnet backup runner accepts only hidden secure prompts for URL and encryption key', () => {
  assert.ok(source.includes('Read-Host "Enter the exact Mainnet PostgreSQL URL (hidden input)" -AsSecureString'));
  assert.ok(source.includes('Read-Host "Enter the separate 64-character encryption key from your recovery vault (hidden input)" -AsSecureString'));
  assert.ok(source.includes('SecureStringToBSTR'));
  assert.ok(source.includes('ZeroFreeBSTR'));
  assert.ok(source.includes("if ($encryptionKey -notmatch '^[0-9a-fA-F]{64}$')"));
});

test('Windows backup runner restricts the per-run directory and refuses non-encrypted or remote destinations', () => {
  assert.ok(source.includes('$acl.SetAccessRuleProtection($true, $false)'));
  assert.ok(source.includes('"S-1-5-18"'));
  assert.ok(source.includes('"S-1-5-32-544"'));
  assert.ok(source.includes('$verified.AreAccessRulesProtected'));
  assert.ok(source.includes('[System.IO.DriveType]::Fixed'));
  assert.ok(source.includes('Type YES'));
  assert.ok(source.includes('$backupParentInput.StartsWith($uncPrefix)'));
  assert.ok(source.includes('The backup destination must be outside the Git repository.'));
});

test('Windows backup runner performs Mainnet preflight and disk headroom checks before encrypted dump', () => {
  assert.ok(source.includes('db.zbnhrfndkonltgvwsiev.supabase.co'));
  assert.ok(source.includes('postgres.zbnhrfndkonltgvwsiev:'));
  assert.ok(source.includes('--preflight'));
  const slash = String.fromCharCode(92);
  assert.ok(source.includes("'" + slash + "|false" + slash + "|off" + slash + "|'"));
  assert.ok(source.includes('$driveInfo.AvailableFreeSpace'));
  assert.ok(source.includes('--backup'));
  assert.ok(source.includes('ciphertextSha256'));
  assert.ok(source.includes('gcmAuthentication'));
  assert.ok(source.includes('pgDumpCompletionFooter'));
});

test('Windows backup runner clears or restores process-scoped secrets and never emits secret variables', () => {
  assert.ok(source.includes('Remove-Item Env:DATABASE_URL'));
  assert.ok(source.includes('$env:DATABASE_URL = $databaseUrl'));
  assert.ok(source.includes('if ($hadDatabaseUrl) { $env:DATABASE_URL = $originalDatabaseUrl }'));
  assert.ok(source.includes('Remove-Item Env:SUPABASE_DB_URL'));
  assert.ok(source.includes('Remove-Item Env:SUPABASE_BACKUP_ENCRYPTION_KEY'));
  assert.ok(source.includes('Remove-Item Env:SUPABASE_BACKUP_DIR'));
  assert.ok(!source.match(/Write-Host\s+\$databaseUrl/i));
  assert.ok(!source.match(/Write-Host\s+\$encryptionKey/i));
  assert.ok(!source.match(/Start-Process.*SUPABASE_DB_URL/i));
});
