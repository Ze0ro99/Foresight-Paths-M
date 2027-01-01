import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  INTENT_REQUEST_WAITING_WINDOW_MS,
  findActiveIntentRequest,
  sortIntentRequestsForDisplay,
  summarizeIntentRequests,
} from '../lib/marketplace-intent-request.mjs';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const at = (msAgo) => new Date(NOW - msAgo).toISOString();
const req = (id, status, msAgo, kind = 'rent', listingId = 'listing-1') => ({
  id, status, kind, listingId, createdAt: at(msAgo),
});

test('duplicate guard: only a waiting same listing+kind blocks a fresh intent', () => {
  const waiting = req('a', 'intent_only', 60_000);
  assert.equal(findActiveIntentRequest([waiting], { listingId: 'listing-1', kind: 'rent', now: NOW })?.id, 'a');
  // Different kind or listing is a different intent.
  assert.equal(findActiveIntentRequest([waiting], { listingId: 'listing-1', kind: 'buy', now: NOW }), null);
  assert.equal(findActiveIntentRequest([waiting], { listingId: 'listing-2', kind: 'rent', now: NOW }), null);
  // Closed and expired requests never block a fresh intent.
  for (const status of ['acknowledged', 'declined', 'withdrawn']) {
    assert.equal(findActiveIntentRequest([req('b', status, 60_000)], { listingId: 'listing-1', kind: 'rent', now: NOW }), null);
  }
  const expired = req('c', 'intent_only', INTENT_REQUEST_WAITING_WINDOW_MS + 1);
  assert.equal(findActiveIntentRequest([expired], { listingId: 'listing-1', kind: 'rent', now: NOW }), null);
  assert.equal(findActiveIntentRequest(null, { listingId: 'listing-1', kind: 'rent', now: NOW }), null);
  assert.equal(findActiveIntentRequest([waiting], { kind: 'rent', now: NOW }), null);
});

test('display order: waiting oldest-first, then closed newest-first, no mutation', () => {
  const rows = [
    req('closed-old', 'declined', 5 * 86_400_000),
    req('waiting-new', 'intent_only', 60_000),
    req('closed-new', 'acknowledged', 3_600_000),
    req('waiting-old', 'intent_only', 10 * 86_400_000),
    req('expired', 'intent_only', INTENT_REQUEST_WAITING_WINDOW_MS + 1),
  ];
  const sorted = sortIntentRequestsForDisplay(rows, NOW).map((row) => row.id);
  assert.deepEqual(sorted, ['waiting-old', 'waiting-new', 'closed-new', 'closed-old', 'expired']);
  assert.equal(rows[0].id, 'closed-old');
  assert.deepEqual(sortIntentRequestsForDisplay(null, NOW), []);
});

test('summary counts states and expiring-soon honestly, payable stays false', () => {
  const summary = summarizeIntentRequests([
    req('w1', 'intent_only', INTENT_REQUEST_WAITING_WINDOW_MS - 3_600_000), // expires in 1h
    req('w2', 'intent_only', 60_000),
    req('a', 'acknowledged', 60_000, 'buy'),
    req('d', 'declined', 60_000, 'buy'),
    req('x', 'withdrawn', 60_000),
    req('e', 'intent_only', INTENT_REQUEST_WAITING_WINDOW_MS + 1),
    req('u', 'paid', 60_000),
    null,
  ], NOW);
  assert.deepEqual(
    (({ total, waiting, acknowledged, declined, withdrawn, expired, unknown, expiringSoon }) =>
      ({ total, waiting, acknowledged, declined, withdrawn, expired, unknown, expiringSoon }))(summary),
    { total: 7, waiting: 2, acknowledged: 1, declined: 1, withdrawn: 1, expired: 1, unknown: 1, expiringSoon: 1 },
  );
  assert.equal(summary.payable, false);
  assert.equal(summary.settlement, 'disabled');
  assert.equal(summarizeIntentRequests(null, NOW).total, 0);
});

test('workbench: rent intent joins the lifecycle with duplicate guard and honest store state', () => {
  const workbench = readFileSync(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');
  assert.ok(workbench.includes('case "marketplace_rent_intent_request"'));
  assert.ok(workbench.includes('marketplaceIntentRequest(admin, user.uid, body, "rent")'));
  assert.ok(workbench.includes('marketplaceIntentRequest(admin, user.uid, body, "buy")'));
  // Duplicate-active guard returns the existing waiting request.
  assert.match(workbench, /duplicateActive: true/);
  assert.match(workbench, /\.eq\("status", "intent_only"\)\s*\n\s*\.order\("created_at", \{ ascending: false \}\)\.limit\(5\)/);
  // Rent price comes from the rent pricing fields, buy from sale fields;
  // both stay under the +15% ceiling and sale intent is not required to rent.
  assert.match(workbench, /kind === "buy" \? row\?\.sale_price_pfos : row\?\.price_pfos/);
  assert.match(workbench, /price \* 100n > reference \* 115n/);
  assert.match(workbench, /INTENT_STORE_UNAVAILABLE/);
  assert.ok(!/payable: true/.test(workbench));
});

test('workbench reads: waiting window cannot be buried, coverage disclosed', () => {
  const workbench = readFileSync(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');
  assert.match(workbench, /readIntentRequestWindows/);
  assert.match(workbench, /count: "exact"/);
  assert.match(workbench, /partial: waitingTotal >/);
  assert.match(workbench, /listingsPartial/);
  // Waiting oldest-first, closed newest-first.
  assert.match(workbench, /eq\("status", "intent_only"\)\)\s*\n\s*\.order\("created_at", \{ ascending: true \}\)/);
  assert.match(workbench, /neq\("status", "intent_only"\)\)\s*\n\s*\.order\("created_at", \{ ascending: false \}\)/);
});

test('panel: rent intent button, in-app summary, partial notice, 44px targets', () => {
  const panel = readFileSync(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /marketplace_rent_intent_request/);
  assert.match(panel, /طلب إيجار كنية فقط/);
  assert.match(panel, /نية الإيجار مسجلة \(بلا دفع\)/);
  assert.match(panel, /تنبيه داخل التطبيق/);
  assert.match(panel, /تغطية جزئية/);
  assert.match(panel, /findActiveIntentRequest\(myIntentRequests/);
  assert.match(panel, /sortIntentRequestsForDisplay\(myIntentRequests\)/);
  assert.match(panel, /sortIntentRequestsForDisplay\(incomingIntentRequests\)/);
  // Stale session flag no longer overrides the authoritative waiting set.
  assert.ok(!panel.includes('{ ...recorded, ...current }'));
  const section = panel.slice(panel.indexOf('طلبات النية: حالتها'), panel.indexOf('<CreatorRightsPanel'));
  const buttonCount = (section.match(/<button /g) || []).length;
  assert.ok(buttonCount >= 3);
  assert.ok((section.match(/min-h-11/g) || []).length >= buttonCount);
  assert.ok(!/payable: true|settlementEnabled = true/.test(section));
});
