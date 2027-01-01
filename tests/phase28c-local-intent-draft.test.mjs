import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LOCAL_INTENT_DRAFT_POLICY,
  buildLocalIntentDraftExport,
  createLocalIntentDraft,
  hasLocalIntentDraft,
  parseLocalIntentDrafts,
  removeLocalIntentDraft,
  serializeLocalIntentDrafts,
  upsertLocalIntentDraft,
} from '../lib/local-intent-draft.mjs';

const panel = readFileSync(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8');

test('local draft is explicitly not recorded, not owner-visible, not binding, not payable', () => {
  const draft = createLocalIntentDraft({
    kind: 'rent', listingId: 'listing-1', listingTitle: 'Cyber watch', quotedPricePfos: '120',
    createdAt: '2027-01-01T16:00:00.000Z',
  });
  assert.equal(draft.state, 'local_draft_not_recorded');
  assert.equal(draft.recorded, false);
  assert.equal(draft.ownerVisible, false);
  assert.equal(draft.binding, false);
  assert.equal(draft.payable, false);
  assert.equal(draft.settlement, 'disabled');
  assert.equal(draft.entitlementGranted, false);
});

test('draft construction whitelists fields: no uid, token, username or wallet can enter', () => {
  const draft = createLocalIntentDraft({
    kind: 'buy', listingId: 'listing-2', listingTitle: 'Contract kit', quotedPricePfos: '900',
    piUid: 'secret-uid', uid: 'secret-uid', accessToken: 'secret-token',
    username: 'someone', walletAddress: 'GSECRET', mission: 'private mission',
  });
  const serialized = JSON.stringify(draft);
  for (const forbidden of ['secret-uid', 'secret-token', 'someone', 'GSECRET', 'private mission', 'piUid', 'accessToken', 'username', 'wallet']) {
    assert.ok(!serialized.includes(forbidden), `draft must not contain ${forbidden}`);
  }
  assert.deepEqual(
    Object.keys(draft).sort(),
    ['binding', 'createdAt', 'entitlementGranted', 'kind', 'listingId', 'listingTitle', 'ownerVisible', 'payable', 'quotedPricePfos', 'recorded', 'settlement', 'state'],
  );
});

test('invalid drafts are refused instead of stored', () => {
  assert.equal(createLocalIntentDraft({ kind: 'sale', listingId: 'x', listingTitle: 'T', quotedPricePfos: '1' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: 'has space', listingTitle: 'T', quotedPricePfos: '1' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: '', listingTitle: 'T', quotedPricePfos: '1' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: 'x', listingTitle: '   ', quotedPricePfos: '1' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: 'x', listingTitle: 'T', quotedPricePfos: '0' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: 'x', listingTitle: 'T', quotedPricePfos: '-5' }), null);
  assert.equal(createLocalIntentDraft({ kind: 'rent', listingId: 'x', listingTitle: 'T', quotedPricePfos: '1.5' }), null);
  assert.equal(createLocalIntentDraft(null), null);
});

test('title and count are bounded; upsert dedupes listing+kind, newest first', () => {
  const long = createLocalIntentDraft({
    kind: 'rent', listingId: 'a', listingTitle: 'x'.repeat(500), quotedPricePfos: '10',
  });
  assert.equal(long.listingTitle.length, LOCAL_INTENT_DRAFT_POLICY.maxTitleLength);

  let drafts = [];
  for (let i = 0; i < 30; i += 1) {
    drafts = upsertLocalIntentDraft(drafts, createLocalIntentDraft({
      kind: 'rent', listingId: 'listing-' + i, listingTitle: 'T' + i, quotedPricePfos: '10',
    })).drafts;
  }
  assert.equal(drafts.length, LOCAL_INTENT_DRAFT_POLICY.maxDrafts);
  assert.equal(drafts[0].listingId, 'listing-29');

  const replaced = upsertLocalIntentDraft(drafts, createLocalIntentDraft({
    kind: 'rent', listingId: 'listing-29', listingTitle: 'Updated', quotedPricePfos: '11',
  }));
  assert.equal(replaced.added, true);
  assert.equal(replaced.drafts.length, LOCAL_INTENT_DRAFT_POLICY.maxDrafts);
  assert.equal(replaced.drafts[0].listingTitle, 'Updated');
  assert.equal(replaced.drafts.filter((d) => d.listingId === 'listing-29').length, 1);

  // Same listing, other kind is a separate draft.
  const both = upsertLocalIntentDraft(replaced.drafts, createLocalIntentDraft({
    kind: 'buy', listingId: 'listing-29', listingTitle: 'Updated', quotedPricePfos: '99',
  })).drafts;
  assert.ok(hasLocalIntentDraft(both, { listingId: 'listing-29', kind: 'rent' }));
  assert.ok(hasLocalIntentDraft(both, { listingId: 'listing-29', kind: 'buy' }));

  const removed = removeLocalIntentDraft(both, { listingId: 'listing-29', kind: 'buy' });
  assert.ok(!hasLocalIntentDraft(removed, { listingId: 'listing-29', kind: 'buy' }));
  assert.ok(hasLocalIntentDraft(removed, { listingId: 'listing-29', kind: 'rent' }));
});

test('storage round-trip validates untrusted content and refuses oversize/malformed payloads', () => {
  const draft = createLocalIntentDraft({
    kind: 'rent', listingId: 'listing-9', listingTitle: 'Watch', quotedPricePfos: '42',
    createdAt: '2027-01-01T16:00:00.000Z',
  });
  const text = serializeLocalIntentDrafts([draft]);
  assert.ok(new TextEncoder().encode(text).length <= LOCAL_INTENT_DRAFT_POLICY.maxSerializedBytes);
  assert.deepEqual(parseLocalIntentDrafts(text), [draft]);

  assert.deepEqual(parseLocalIntentDrafts('not json'), []);
  assert.deepEqual(parseLocalIntentDrafts('{"kind":"rent"}'), []);
  assert.deepEqual(parseLocalIntentDrafts('x'.repeat(LOCAL_INTENT_DRAFT_POLICY.maxSerializedBytes + 1)), []);
  // A forged "recorded" draft in storage is dropped, never upgraded.
  const forged = JSON.stringify([{ ...draft, recorded: true, state: 'waiting' }]);
  assert.deepEqual(parseLocalIntentDrafts(forged), []);
  const withSecret = JSON.stringify([{ ...draft, accessToken: 'secret-token' }]);
  assert.ok(!JSON.stringify(parseLocalIntentDrafts(withSecret)).includes('secret-token'));
});

test('export carries the not-recorded notice and no identifiers', () => {
  const draft = createLocalIntentDraft({
    kind: 'buy', listingId: 'listing-3', listingTitle: 'Kit', quotedPricePfos: '500',
  });
  const exported = buildLocalIntentDraftExport([draft], '2027-01-01T16:00:00.000Z');
  assert.equal(exported.recorded, false);
  assert.equal(exported.ownerVisible, false);
  assert.equal(exported.binding, false);
  assert.equal(exported.payable, false);
  assert.equal(exported.settlement, 'disabled');
  assert.match(exported.notice.en, /not recorded/i);
  assert.match(exported.notice.ar, /غير مسجّلة/);
  assert.equal(exported.drafts.length, 1);
});

test('panel: store state is declared before the tap and no request implies registration while unavailable', () => {
  // Pre-tap catalogue banner for both checking and not-deployed states, ar+en.
  assert.match(panel, /intentStoreAvailable !== true && \(/);
  assert.match(panel, /مخزن طلبات النية غير منشور بعد: لا يُسجَّل أي طلب/);
  assert.match(panel, /The intent-request store is not deployed yet: no rent\/buy request is recorded/);
  // Buttons relabel to local draft (not recorded) while the store is unavailable.
  assert.match(panel, /Save local rent draft \(not recorded\)/);
  assert.match(panel, /Save local buy draft \(not recorded\)/);
  assert.match(panel, /حفظ مسودة إيجار محلية \(غير مسجّلة\)/);
  assert.match(panel, /حفظ مسودة شراء محلية \(غير مسجّلة\)/);
  // The request function itself branches to a local draft before any server call.
  const guardIndex = panel.indexOf('if (intentStoreAvailable !== true) {\n      saveLocalIntentDraft(listing, kind);');
  const callIndex = panel.indexOf("kind === 'buy' ? 'marketplace_buy_intent_request' : 'marketplace_rent_intent_request'");
  assert.ok(guardIndex > 0 && callIndex > guardIndex, 'local-draft branch must precede the server intent call');
  // Draft list offers export + delete with >=44px controls.
  assert.match(panel, /Export drafts \(JSON, not recorded\)/);
  assert.match(panel, /Delete all local drafts/);
  assert.match(panel, /min-h-11 shrink-0 rounded-md border border-rose-300\/25[^"]*">\{locale === 'ar' \? 'حذف المسودة'/);
  // Server INTENT_STORE_UNAVAILABLE maps to an honest localized message.
  assert.match(panel, /INTENT_STORE_UNAVAILABLE/);
  assert.match(panel, /intentStoreUnavailableMessage/);
  // No draft path may claim recording, payment or settlement.
  assert.ok(!panel.includes('local draft recorded'));
  assert.ok(!panel.includes('draft reserved'));
});
