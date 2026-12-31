import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AUTO_SYNC_METHOD,
  AUTO_SYNC_NOTE_IDS,
  buildAutoSyncNotes,
  mergeAutoSyncNotes,
  normalizeAutoSyncArticles,
  shouldAutoSync,
  topKeywords,
} from '../lib/obsidian/auto-sync.mjs';
import { buildVaultCanvas } from '../lib/obsidian/pioneer-vault.mjs';
import {
  PI_OFFICIAL_DOCS,
  isValidFeePreviewAmount,
  maskValidationKey,
  validationKeyFingerprint,
} from '../lib/pi-dev-tools.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = new Date('2026-12-31T12:00:00.000Z');

const NEWS = {
  status: 'ok',
  articles: [
    { title: 'M6.1 earthquake near coast', summary: 'Magnitude 6.1 earthquake · Coast · occurred 2026-12-31T11:00:00Z', url: 'https://earthquake.usgs.gov/1', source: 'USGS Earthquake Hazards Program', sourceKey: 'usgs', category: 'disasters', publishedAt: '2026-12-31T11:00:00.000Z' },
    { title: 'Pi Network ecosystem update', summary: 'Pi Network apps grow', url: 'https://example.org/pi', source: 'Example Wire', sourceKey: 'rss', category: 'technology', publishedAt: '2026-12-31T10:00:00.000Z' },
    { title: 'Pi Network developer tools expand', summary: 'More Pi Network tooling', url: 'https://example.org/pi2', source: 'Example Wire', sourceKey: 'rss', category: 'technology', publishedAt: '2026-12-31T09:00:00.000Z' },
    { title: 'Pi Network ecosystem update', summary: 'duplicate url', url: 'https://example.org/pi', source: 'Example Wire', category: 'technology', publishedAt: '2026-12-31T08:00:00.000Z' },
    { title: '[[Forged link]] headline', summary: 'x', url: 'javascript:alert(1)', source: 'Bad', category: 'news', publishedAt: '2026-12-31T07:00:00.000Z' },
    { title: 'Credential URL item', summary: 'x', url: 'https://user:pass@example.org/x', source: 'Bad', category: 'news', publishedAt: '2026-12-31T06:00:00.000Z' },
  ],
};

test('auto-sync normalises, dedupes and sanitises untrusted feed items', () => {
  const articles = normalizeAutoSyncArticles(NEWS);
  assert.equal(articles.length, 5);
  assert.equal(articles[0].isDisaster, true);
  const forged = articles.find((a) => a.title.includes('Forged'));
  assert.ok(forged && !forged.title.includes('[[') && forged.url === '');
  const credential = articles.find((a) => a.title.startsWith('Credential'));
  assert.equal(credential.url, '');
  assert.deepEqual(normalizeAutoSyncArticles(null), []);
  assert.deepEqual(normalizeAutoSyncArticles({ articles: 'nope' }), []);
});

test('auto-sync builds four linked notes with declared deterministic method', () => {
  const notes = buildAutoSyncNotes({
    newsPayload: NEWS,
    heartbeat: { status: 'live', sourceMode: 'direct-horizon', ledgerSequence: 12345, lastLedgerClosedAt: '2026-12-31T11:59:00.000Z', activityCount15m: 42, pulseHz: 0.2 },
    now: NOW,
  });
  assert.deepEqual(notes.map((n) => n.id).sort(), Object.values(AUTO_SYNC_NOTE_IDS).sort());
  for (const note of notes) assert.ok(note.body.includes(AUTO_SYNC_METHOD), note.id);
  const index = notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.index);
  assert.match(index.body, /\[\[Auto-sync news\]\]/);
  assert.match(index.body, /\[\[Auto-sync disasters\]\]/);
  assert.match(index.body, /\[\[Auto-sync Pi Network\]\]/);
  assert.match(index.body, /no AI model, paid or free/);
  const pi = notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.piNetwork);
  assert.match(pi.body, /Latest ledger: 12345/);
  assert.match(pi.body, /0\.200 Hz measured ledger cadence/);
  const disasters = notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.disasters);
  assert.match(disasters.body, /M6\.1 earthquake/);
  // Wikilinks resolve into real canvas edges.
  const canvas = buildVaultCanvas(notes);
  assert.ok(canvas.edges.filter((e) => e.label === 'wikilink').length >= 3);
});

test('auto-sync is honest when feeds are unavailable', () => {
  const notes = buildAutoSyncNotes({ newsPayload: null, heartbeat: null, now: NOW });
  const pi = notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.piNetwork);
  assert.match(pi.body, /unavailable in this sync\. No network state is guessed/);
  const news = notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.news);
  assert.match(news.body, /No items returned/);
});

test('merge refreshes auto notes in place and never deletes user notes', () => {
  const user = { id: 'note-mine', title: 'Mine', body: 'keep me', tags: [], sourceUrl: '', createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };
  const first = buildAutoSyncNotes({ newsPayload: NEWS, heartbeat: null, now: NOW });
  const merged1 = mergeAutoSyncNotes([user], first);
  assert.equal(merged1.notes.length, 5);
  const later = buildAutoSyncNotes({ newsPayload: NEWS, heartbeat: null, now: new Date(NOW.getTime() + 3600_000) });
  const merged2 = mergeAutoSyncNotes(merged1.notes, later);
  assert.equal(merged2.notes.length, 5);
  assert.ok(merged2.notes.some((n) => n.id === 'note-mine' && n.body === 'keep me'));
  const index = merged2.notes.find((n) => n.id === AUTO_SYNC_NOTE_IDS.index);
  assert.equal(index.createdAt, NOW.toISOString());
  assert.notEqual(index.updatedAt, NOW.toISOString());
  // Full vault: auto notes yield, user notes stay.
  const full = Array.from({ length: 100 }, (_, i) => ({ ...user, id: 'note-' + i }));
  const mergedFull = mergeAutoSyncNotes(full, first);
  assert.equal(mergedFull.notes.length, 100);
  assert.equal(mergedFull.droppedAutoIds.length, 4);
});

test('keyword tally and sync interval are deterministic', () => {
  const keywords = topKeywords(normalizeAutoSyncArticles(NEWS));
  assert.ok(keywords.some((k) => k.key === 'network' && k.count >= 2));
  assert.equal(shouldAutoSync(0, 1000), true);
  assert.equal(shouldAutoSync(1000, 1000 + 60_000), false);
  assert.equal(shouldAutoSync(1000, 1000 + 10 * 60_000), true);
});

test('workbench auto-syncs on open with opt-out and honest copy', () => {
  const workbench = read('../components/ObsidianCanvasWorkbench.tsx');
  assert.match(workbench, /buildAutoSyncNotes/);
  assert.match(workbench, /mergeAutoSyncNotes\(readLocalVaultNotes\(\)/);
  assert.match(workbench, /fetchJson\('\/api\/news'\)/);
  assert.match(workbench, /fetchJson\('\/api\/pi\/mainnet-heartbeat'\)/);
  assert.match(workbench, /600_000/);
  assert.match(workbench, /AUTO_SYNC_PREF_KEY/);
  assert.match(workbench, /No AI model, paid or free/);
  assert.match(workbench, /لا ينتجها أي نموذج AI/);
});

test('4D is continuously animated, draggable, tappable and keyboard controlled', () => {
  const engine = read('../components/observatory/Neural4DEngine.tsx');
  assert.match(engine, /now \* 0\.12/); // continuous interface rotation
  assert.match(engine, /onPointerDown=\{onViewPointerDown\}/);
  assert.match(engine, /setPointerCapture/);
  assert.match(engine, /selectPhaseAt/);
  assert.match(engine, /onKeyDown=\{onViewKeyDown\}/);
  assert.match(engine, /phaseDetail\[phase\]/);
  assert.match(engine, /touch-pan-y/);
  assert.match(engine, /prefers-reduced-motion: reduce/);
  assert.match(engine, /reducedMotion && !dirtyRef\.current/);
  assert.match(engine, /Interface motion · not a Mainnet pulse/);
  assert.match(engine, /Reduced-motion settings stop the automatic motion/);
});

test('pi dev tools: masked validation key, official docs only, fee guard', async () => {
  assert.deepEqual(maskValidationKey('abcd1234wxyz'), { preview: 'abcd…wxyz', length: 12 });
  assert.equal(maskValidationKey(''), null);
  assert.equal(maskValidationKey('a\nb'), null);
  const fingerprint = await validationKeyFingerprint('abcd1234wxyz');
  assert.match(fingerprint, /^[0-9a-f]{16}$/);
  assert.ok(PI_OFFICIAL_DOCS.length >= 8);
  for (const doc of PI_OFFICIAL_DOCS) assert.match(doc.url, /^https:\/\/developers\.minepi\.com\//);
  assert.equal(isValidFeePreviewAmount('1'), true);
  assert.equal(isValidFeePreviewAmount('0.0001'), true);
  assert.equal(isValidFeePreviewAmount('0'), false);
  assert.equal(isValidFeePreviewAmount('-1'), false);
  assert.equal(isValidFeePreviewAmount('1.12345678'), false);
  assert.equal(isValidFeePreviewAmount('abc'), false);
});

test('pi dev tools page is read-only, secret-free and linked from portals', () => {
  const component = read('../components/PiDevTools.tsx');
  assert.match(component, /fetch\('\/validation-key\.txt'/);
  assert.match(component, /fetch\('\/api\/pi\/mainnet-heartbeat'/);
  assert.match(component, /fetch\('\/api\/fees\/quote'/);
  assert.match(component, /maskValidationKey/);
  assert.doesNotMatch(component, /passphrase|seed phrase|api[_-]?key\s*[:=]/i);
  assert.doesNotMatch(component, /A2U|x402|createPayment|signTransaction/i);
  const page = read('../app/portals/pi-dev-tools/page.tsx');
  assert.match(page, /PiDevTools/);
  const portals = read('../app/portals/page.tsx');
  assert.match(portals, /\/portals\/pi-dev-tools/);
});
