import test from 'node:test';
import { readFile as readFileEncryptedD1 } from "node:fs/promises";
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../components/ObsidianCanvasWorkbench.tsx', import.meta.url), 'utf8');
const page = await readFile(new URL('../app/obsidian-canvas/page.tsx', import.meta.url), 'utf8');
const navigation = await readFile(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');
const commandCenter = await readFile(new URL('../components/observatory/CommandCenterCanvas.tsx', import.meta.url), 'utf8');

test('Obsidian Brain is reachable from the main gateway and uses the shared PortalFrame', () => {
  assert.match(page, /ObsidianCanvasWorkbench/);
  assert.match(component, /PortalFrame/);
  assert.match(navigation, /href: '\/obsidian-canvas'/);
  assert.match(navigation, /Obsidian Brain/);
});

test('PioneerVault offers local Markdown notes, tags, search, backup and graph export', () => {
  for (const expected of ['parseMarkdownNote', 'serializeVaultBackup', 'buildVaultCanvas', 'getLocalVaultNotesSnapshot', 'search', 'tags', 'Export .canvas']) {
    assert.ok(component.toLowerCase().includes(expected.toLowerCase()), 'missing capability: ' + expected);
  }
  assert.doesNotMatch(component, /dangerouslySetInnerHTML|XMLHttpRequest/);
});

test('Canvas and vault imports are local, file-size capped, and validated before display', () => {
  assert.match(component, /file\.size > 1536 \* 1024/);
  assert.match(component, /encryptLocalVaultBackup/);
  assert.match(component, /decryptLocalVaultBackup/);
  assert.match(component, /file\.text\(\)/);
  assert.match(component, /validateJsonCanvas/);
  assert.match(component, /parseVaultBackup/);
  assert.match(component, /accept="\.md,\.canvas,\.json/);
});

test('Command Center can save a source-attributed snapshot to the Obsidian Brain', () => {
  assert.match(commandCenter, /createObservatorySnapshotNote/);
  assert.match(commandCenter, /upsertLocalVaultNote/);
  assert.match(commandCenter, /saveSnapshotToBrain/);
  assert.match(commandCenter, /href="\/obsidian-canvas"/);
});


const componentForEncryptedD1 = await readFileEncryptedD1(
  new URL("../components/ObsidianCanvasWorkbench.tsx", import.meta.url),
  "utf8",
);

test('PioneerVault exposes an optional encrypted private D1 copy without sending the passphrase', () => {
  for (const expected of [
    'readCloudBackup(false)',
    'encryptLocalVaultBackup(notes, backupPassphrase)',
    'expectedRevision',
    "fetch('/api/obsidian/d1-sync'",
    'copy.cloudPrivacy',
    'copy.cloudHelp',
  ]) {
    assert.ok(componentForEncryptedD1.includes(expected), 'missing D1 encrypted backup contract: ' + expected);
  }
  assert.match(componentForEncryptedD1, /method: 'PUT'/);
  assert.match(componentForEncryptedD1, /credentials: 'same-origin'/);
  assert.match(componentForEncryptedD1, /pioneervault-d1-encrypted-cloud-copy\.json/);
  assert.doesNotMatch(componentForEncryptedD1, /backupPassphrase\s*\}\s*\)/);
});

test('D1 encrypted vault sync requires Pi identity and is enabled only on Mainnet', async () => {
  const worker = await readFile(new URL('../cloudflare-worker.ts', import.meta.url), 'utf8');
  const config = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const mainnetVars = config.split('"previews":')[0];
  const testnetVars = config.slice(config.indexOf('"previews":'));
  assert.match(worker, /handlePiObsidianD1SyncRequest/);
  assert.match(worker, /url\.pathname === "\/api\/obsidian\/d1-sync"/);
  assert.match(mainnetVars, /"PI_OBSIDIAN_D1_SYNC_ENABLED": "true"/);
  assert.match(testnetVars, /"PI_OBSIDIAN_D1_SYNC_ENABLED": "false"/);
  for (const flag of ["PI_PAYMENT_INTENT_LEDGER_READY", "PI_ENTITLEMENT_LEDGER_ENABLED", "PI_MAINNET_PAYMENTS_APPROVED", "PI_NEW_SALES_OWNER_APPROVED"]) {
    assert.match(mainnetVars, new RegExp('"'+flag+'": "true"'));
  }
  for (const flag of ["PI_PAYMENTS_ENABLED", "PI_LINK_INSPECTION_PAYMENTS_ENABLED", "PI_D1_SERVICE_LEDGER_ENABLED", "PI_SERVICE_FIVE_USE_PROMOTION_ENABLED"]) {
    assert.match(mainnetVars, new RegExp('"'+flag+'": "false"'));
  }
  assert.match(mainnetVars, /"PI_SUBSCRIPTIONS_MAINTENANCE": "false"/);
  assert.doesNotMatch(mainnetVars, /"PI_MAINNET_PAYMENTS_ENABLED"/);
});

test('encrypted vault D1 storage uses a separate table without an FTS trigger', async () => {
  const migration = await readFile(new URL('../d1/migrations/0007_pioneer_vault_encrypted_d1_sync.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pioneer_vault_encrypted_syncs/);
  assert.match(migration, /envelope_json TEXT NOT NULL/);
  assert.match(migration, /envelope_sha256 TEXT NOT NULL/);
  const executableSql = migration.replace(/^--.*$/gm, "");
  assert.doesNotMatch(executableSql, /CREATE TRIGGER|user_obsidian_notes|obsidian_vault_fts/i);
});


test('PioneerVault exposes a confirmed revision-safe delete for the private D1 cloud copy', () => {
  assert.match(componentForEncryptedD1, /deleteEncryptedCloudBackup/);
  assert.match(componentForEncryptedD1, /method: 'DELETE'/);
  assert.match(componentForEncryptedD1, /expectedRevision/);
  assert.match(componentForEncryptedD1, /window\.confirm\(copy\.cloudDeleteConfirm\)/);
  assert.match(componentForEncryptedD1, /copy\.cloudDelete/);
  assert.match(componentForEncryptedD1, /setCloudExists\(false\)/);
});


test('PioneerVault restores a verified D1 ciphertext locally with merge semantics', () => {
  assert.match(componentForEncryptedD1, /async function restoreEncryptedCloudBackup/);
  assert.match(componentForEncryptedD1, /readCloudBackup\(true\)/);
  assert.match(componentForEncryptedD1, /decryptLocalVaultBackup\(payload\.envelope, backupPassphrase\)/);
  assert.match(componentForEncryptedD1, /window\.confirm\(copy\.cloudRestoreConfirm\)/);
  assert.match(componentForEncryptedD1, /persistLocalVaultNotes\(\[\.\.\.imported, \.\.\.notes\]\)/);
  assert.match(componentForEncryptedD1, /createLocalVaultNoteId\(\)/);
  assert.match(componentForEncryptedD1, /method: 'DELETE'/);
  assert.match(componentForEncryptedD1, /setBackupPassphrase\(''\)/);
});


test('PioneerVault renders the validated JSON Canvas coordinates as a local spatial graph', () => {
  assert.match(component, /graphMetrics = useMemo/);
  assert.match(component, /canvas\.edges\.map/);
  assert.match(component, /left: node\.x, top: node\.y/);
  assert.match(component, /graphMetrics\.nodes\.get\(edge\.fromNode\)/);
  assert.match(component, /motion-safe:hover:-translate-y-1/);
  assert.match(component, /chooseNote\(note\)/);
  assert.match(component, /local to this device/);
});

 
test('PioneerVault public copy hides storage provider implementation details', () => {
  const copyStart = component.indexOf('const COPY =');
  const copyEnd = component.indexOf('function downloadText', copyStart);
  const publicCopy = component.slice(copyStart, copyEnd);
  assert.match(publicCopy, /Optional encrypted cloud backup/);
  assert.match(publicCopy, /نسخة احتياطية سحابية مشفّرة اختيارية/);
  assert.doesNotMatch(publicCopy, /D1|Supabase|Cloudflare|Mainnet database/);
  assert.match(component, /Private backup ready/);
  assert.doesNotMatch(component, /D1 · private/);
});
