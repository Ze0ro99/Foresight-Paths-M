import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarkdownNote,
  buildVaultCanvas,
  createObservatorySnapshotNote,
  createLocalVaultNoteId,
  normalizeVaultNote,
  parseMarkdownNote,
  parseVaultBackup,
  serializeVaultBackup,
  upsertLocalVaultNote,
  getLocalVaultNotesSnapshot,
} from '../lib/obsidian/pioneer-vault.mjs';

function note(id, title, body = '', extra = {}) {
  return normalizeVaultNote({
    id, title, body, tags: [], sourceUrl: '',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ...extra,
  });
}

test('PioneerVault creates bounded IDs and normalizes note metadata', () => {
  const id = createLocalVaultNoteId();
  assert.match(id, /^note-[A-Za-z0-9_-]+$/);
  const saved = note('note-1', '  Evidence note  ', 'Plain Markdown', { tags: ['#Pi Network', 'research', 'research'] });
  assert.equal(saved.title, 'Evidence note');
  assert.deepEqual(saved.tags, ['pi-network', 'research']);
});

test('Markdown import is text-only and export emits constrained frontmatter', () => {
  const imported = parseMarkdownNote('# Earthquake report\n\n<script>alert(1)</script>\n\n[[Aftershock]]', 'report.md', 'note-report');
  assert.equal(imported.title, 'Earthquake report');
  assert.match(imported.body, /<script>alert\(1\)<\/script>/);
  assert.match(imported.body, /\[\[Aftershock\]\]/);
  const output = buildMarkdownNote(imported);
  assert.match(output, /^---\ntitle:/);
  assert.match(output, /tags:/);
  assert.match(output, /updatedAt:/);
});

test('Markdown metadata rejects unsafe source protocols and oversized bodies', () => {
  assert.throws(() => note('note-bad-url', 'Unsafe', '', { sourceUrl: 'javascript:alert(1)' }), /HTTP\(S\)/);
  assert.throws(() => note('note-too-long', 'Too long', 'x'.repeat(20001)), /20,000/);
});

test('PioneerVault backup round-trips and rejects duplicate IDs or unsupported format', () => {
  const notes = [note('note-a', 'Alpha'), note('note-b', 'Beta', 'Notes')];
  const serialized = serializeVaultBackup(notes);
  const restored = parseVaultBackup(serialized);
  assert.equal(restored.notes.length, 2);
  assert.equal(restored.notes[1].title, 'Beta');
  assert.throws(() => serializeVaultBackup([notes[0], notes[0]]), /duplicate note ID/);
  assert.throws(() => parseVaultBackup('{"format":"other","version":1,"notes":[]}'), /not a supported/);
});

test('Knowledge Canvas edges use explicit internal wikilinks and safe source URLs', () => {
  const alpha = note('note-alpha', 'Alpha', 'Connects to [[Beta]] and not to [[Missing]].', {
    sourceUrl: 'https://example.org/alpha',
  });
  const beta = note('note-beta', 'Beta', 'No outgoing links.');
  const canvas = buildVaultCanvas([alpha, beta]);
  assert.equal(canvas.nodes.length, 3);
  assert.equal(canvas.edges.length, 2);
  assert.ok(canvas.edges.some((edge) => edge.label === 'wikilink'));
  assert.ok(canvas.edges.some((edge) => edge.label === 'source'));
});

test('Observatory snapshot note excludes private account and wallet fields', () => {
  const snapshot = createObservatorySnapshotNote({
    sources: { usgs: 2 },
    sourceStatus: { usgs: 'live' },
    metrics: { phiPi: 1.2, entropyHpi: 0.3, rNext: 0.2, analysisRecords: 4 },
    mapFocus: { region: 'Jordan', eventId: 'event-1', lat: 31.9, lng: 35.9 },
    username: 'must-not-be-exported',
    walletAddress: 'must-not-be-exported',
    paymentToken: 'must-not-be-exported',
  }, '2026-12-18T10:00:00.000Z');
  assert.match(snapshot.body, /usgs/);
  assert.match(snapshot.body, /Jordan/);
  assert.doesNotMatch(snapshot.body, /must-not-be-exported/);
});

test('local vault store persists by its browser key', () => {
  const previousWindow = globalThis.window;
  const values = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
  };
  try {
    const result = upsertLocalVaultNote(note('note-storage', 'Local storage test'));
    assert.equal(result.persisted, true);
    assert.equal(JSON.parse(getLocalVaultNotesSnapshot())[0].id, 'note-storage');
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
