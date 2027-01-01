import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  INTENT_REQUEST_WAITING_WINDOW_MS,
  describeIntentRequestState,
  planIntentRequestTransition,
} from '../lib/marketplace-intent-request.mjs';

const NOW = Date.parse('2027-01-01T12:00:00Z');
const fresh = new Date(NOW - 60_000).toISOString();
const stale = new Date(NOW - INTENT_REQUEST_WAITING_WINDOW_MS - 1).toISOString();

test('waiting request is non-terminal with an honest expiry and payable=false', () => {
  const described = describeIntentRequestState({ status: 'intent_only', createdAt: fresh, now: NOW });
  assert.equal(described.state, 'waiting');
  assert.equal(described.terminal, false);
  assert.equal(described.payable, false);
  assert.equal(described.settlement, 'disabled');
  assert.equal(described.entitlementGranted, false);
  assert.equal(described.ownershipTransferred, false);
  assert.equal(described.profitPromise, false);
  assert.equal(described.pointsNature, 'internal_app_points_only');
  assert.equal(
    described.expiresAt,
    new Date(Date.parse(fresh) + INTENT_REQUEST_WAITING_WINDOW_MS).toISOString(),
  );
  assert.match(described.label.ar, /بانتظار/);
  assert.match(described.meaning.en, /no payment, reservation or agreement/);
});

test('waiting past 14 days reads expired; bad/future timestamps never fake expiry', () => {
  assert.equal(describeIntentRequestState({ status: 'intent_only', createdAt: stale, now: NOW }).state, 'expired');
  assert.equal(describeIntentRequestState({ status: 'intent_only', createdAt: 'not-a-date', now: NOW }).state, 'waiting');
  const future = new Date(NOW + 86_400_000).toISOString();
  assert.equal(describeIntentRequestState({ status: 'intent_only', createdAt: future, now: NOW }).state, 'waiting');
});

test('acknowledged/declined/withdrawn are terminal and acknowledgement is not an agreement', () => {
  for (const status of ['acknowledged', 'declined', 'withdrawn']) {
    const described = describeIntentRequestState({ status, createdAt: fresh, now: NOW });
    assert.equal(described.state, status);
    assert.equal(described.terminal, true);
    assert.equal(described.expiresAt, null);
    assert.equal(described.payable, false);
  }
  const ack = describeIntentRequestState({ status: 'acknowledged', createdAt: fresh, now: NOW });
  assert.match(ack.meaning.en, /not a sale, rental or reservation/);
  assert.match(ack.meaning.ar, /ليس بيعاً أو إيجاراً أو حجزاً/);
  assert.equal(describeIntentRequestState({ status: 'paid', createdAt: fresh, now: NOW }).state, 'unknown');
  assert.equal(describeIntentRequestState({}).state, 'unknown');
});

test('only the right actor can close a waiting request, exactly once', () => {
  const base = { status: 'intent_only', createdAt: fresh, now: NOW };
  assert.deepEqual(
    (({ allowed, nextStatus }) => ({ allowed, nextStatus }))(planIntentRequestTransition({ ...base, actor: 'owner', action: 'acknowledge' })),
    { allowed: true, nextStatus: 'acknowledged' },
  );
  assert.equal(planIntentRequestTransition({ ...base, actor: 'owner', action: 'decline' }).nextStatus, 'declined');
  assert.equal(planIntentRequestTransition({ ...base, actor: 'requester', action: 'withdraw' }).nextStatus, 'withdrawn');
  // Wrong actor / action pairs are refused.
  assert.equal(planIntentRequestTransition({ ...base, actor: 'requester', action: 'acknowledge' }).allowed, false);
  assert.equal(planIntentRequestTransition({ ...base, actor: 'owner', action: 'withdraw' }).allowed, false);
  assert.equal(planIntentRequestTransition({ ...base, actor: 'admin', action: 'decline' }).allowed, false);
  // Terminal and expired requests are immutable.
  for (const status of ['acknowledged', 'declined', 'withdrawn']) {
    const plan = planIntentRequestTransition({ status, createdAt: fresh, now: NOW, actor: 'owner', action: 'decline' });
    assert.equal(plan.allowed, false);
    assert.equal(plan.reason, 'already_closed');
  }
  const expired = planIntentRequestTransition({ status: 'intent_only', createdAt: stale, now: NOW, actor: 'requester', action: 'withdraw' });
  assert.equal(expired.allowed, false);
  assert.equal(expired.reason, 'waiting_period_ended');
  const plan = planIntentRequestTransition({ ...base, actor: 'owner', action: 'acknowledge' });
  assert.equal(plan.payable, false);
  assert.equal(plan.settlement, 'disabled');
  assert.equal(plan.entitlementGranted, false);
  assert.equal(plan.ownershipTransferred, false);
});

test('workbench lifecycle actions are owner/requester scoped and never expose the requester uid', () => {
  const workbench = readFileSync(new URL('../supabase/functions/agent-workbench/index.ts', import.meta.url), 'utf8');
  for (const action of [
    'marketplace_my_intent_requests',
    'marketplace_incoming_intent_requests',
    'marketplace_intent_request_respond',
    'marketplace_intent_request_withdraw',
  ]) assert.ok(workbench.includes(`case "${action}"`), action);
  // Race-safe single transition: update only from the waiting status.
  assert.match(workbench, /\.eq\("id", requestId\)\.eq\("status", "intent_only"\)/);
  assert.match(workbench, /INTENT_STORE_UNAVAILABLE/);
  assert.match(workbench, /INTENT_ALREADY_CLOSED/);
  assert.match(workbench, /deliberately no requester identity/i);
  // The shaped response must not carry requester_pi_uid.
  const shape = workbench.slice(workbench.indexOf('function shapeIntentRequest'), workbench.indexOf('async function intentListingTitles'));
  assert.ok(!shape.includes('requester_pi_uid'));
  assert.match(shape, /payable: false/);
  assert.match(shape, /settlement: "disabled"/);
});

test('migration widens status additively and keeps payment pins', () => {
  const migration = readFileSync(
    new URL('../supabase/migrations/20270101160000_marketplace_intent_request_lifecycle.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /create table if not exists public\.agent_marketplace_intent_requests/);
  assert.match(migration, /status in \('intent_only','acknowledged','declined','withdrawn'\)/);
  assert.match(migration, /payment_state = 'not_started'/);
  assert.match(migration, /payable = false/);
  assert.match(migration, /entitlement_granted = false/);
  assert.match(migration, /add column if not exists responded_at/);
  assert.match(migration, /enable row level security/);
  assert.ok(!/drop table|delete from|truncate/i.test(migration));
});

test('panel shows both sides with 44px controls and honest not-deployed state', () => {
  const panel = readFileSync(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /marketplace_my_intent_requests/);
  assert.match(panel, /marketplace_incoming_intent_requests/);
  assert.match(panel, /marketplace_intent_request_respond/);
  assert.match(panel, /marketplace_intent_request_withdraw/);
  assert.match(panel, /طلبات واردة على عروضي/);
  assert.match(panel, /إقرار بالاطّلاع فقط/);
  assert.match(panel, /مخزن حالات طلبات النية غير منشور بعد/);
  // Every lifecycle button is a >=44px phone target.
  const section = panel.slice(panel.indexOf('طلبات النية: حالتها'), panel.indexOf('<CreatorRightsPanel'));
  const buttonCount = (section.match(/<button /g) || []).length;
  assert.ok(buttonCount >= 3);
  assert.ok((section.match(/min-h-11/g) || []).length >= buttonCount);
  assert.ok(!/py-1.5/.test(section));
  assert.ok(!/payable: true|settlementEnabled = true/.test(section));
});
