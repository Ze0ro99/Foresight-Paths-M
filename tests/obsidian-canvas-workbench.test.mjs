import test from 'node:test';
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
