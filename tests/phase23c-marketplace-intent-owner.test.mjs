import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  INTENT_REQUEST_POLICY,
  assessIntentRequest,
  intentCapPfos,
  planOwnerListingAction,
} from '../lib/marketplace-intent-request.mjs';

const published = {
  status: 'published',
  pricePfos: '100',
  referencePricePfos: '100',
  saleEnabled: true,
  salePricePfos: '5000',
  saleReferencePricePfos: '5000',
  billingPeriod: 'per_run',
};

test('intent requests are payable=false with settlement disabled', () => {
  assert.equal(INTENT_REQUEST_POLICY.payable, false);
  assert.equal(INTENT_REQUEST_POLICY.settlement, 'disabled');
  assert.equal(INTENT_REQUEST_POLICY.pointsNature, 'internal_app_points_only');
  const rent = assessIntentRequest({ kind: 'rent', listing: published });
  assert.equal(rent.state, 'ready_intent');
  assert.equal(rent.payable, false);
  assert.equal(rent.entitlementGranted, false);
  assert.equal(rent.ownershipTransferred, false);
});

test('buy intent suggests renting instead when price covers many periods', () => {
  const buy = assessIntentRequest({ kind: 'buy', listing: published });
  assert.equal(buy.state, 'ready_intent');
  assert.equal(buy.rentInstead.suggested, true);
  assert.equal(buy.rentInstead.rentalPeriodsCovered, 50);
  const cheap = assessIntentRequest({
    kind: 'buy',
    listing: { ...published, salePricePfos: '500', saleReferencePricePfos: '500' },
  });
  assert.equal(cheap.rentInstead.suggested, false);
});

test('intent blocked for own, unpublished, sale-disabled and over-cap listings', () => {
  assert.equal(
    assessIntentRequest({ kind: 'rent', listing: published, isOwnListing: true }).state,
    'blocked_own_listing',
  );
  assert.equal(
    assessIntentRequest({ kind: 'rent', listing: { ...published, status: 'retired' } }).state,
    'blocked_unavailable',
  );
  assert.equal(
    assessIntentRequest({ kind: 'buy', listing: { ...published, saleEnabled: false } }).state,
    'blocked_sale_not_enabled',
  );
  assert.equal(
    assessIntentRequest({ kind: 'rent', listing: { ...published, pricePfos: null } }).state,
    'blocked_no_price',
  );
  const overCap = assessIntentRequest({
    kind: 'rent',
    listing: { ...published, pricePfos: '116' },
  });
  assert.equal(overCap.state, 'blocked_over_cap');
  assert.equal(overCap.capPfos, '115');
  assert.equal(intentCapPfos('100'), '115');
  assert.equal(intentCapPfos('101'), '117');
  assert.equal(intentCapPfos('nope'), null);
});

test('owner actions: withdraw/private retire, rent/sale publish, sale needs consent', () => {
  const withdraw = planOwnerListingAction({ listing: published, action: 'withdraw' });
  assert.equal(withdraw.allowed, true);
  assert.equal(withdraw.effect.listingStatus, 'retired');
  assert.equal(withdraw.effect.visibleInCatalogue, false);
  assert.equal(
    planOwnerListingAction({ listing: { ...published, status: 'retired' }, action: 'withdraw' }).reason,
    'already_withdrawn',
  );
  const rent = planOwnerListingAction({
    listing: { ...published, status: 'retired' },
    action: 'rent',
  });
  assert.equal(rent.allowed, true);
  assert.equal(rent.effect.saleEnabled, false);
  assert.equal(
    planOwnerListingAction({ listing: published, action: 'sale' }).reason,
    'permanent_transfer_consent_required',
  );
  const sale = planOwnerListingAction({
    listing: published,
    action: 'sale',
    hasPermanentTransferConsent: true,
  });
  assert.equal(sale.allowed, true);
  assert.equal(sale.effect.saleEnabled, true);
  assert.equal(
    planOwnerListingAction({ listing: { ...published, status: 'suspended' }, action: 'rent' }).reason,
    'listing_suspended',
  );
  assert.equal(planOwnerListingAction({ listing: published, action: 'delete' }).allowed, false);
});

test('edge actions, migration and phone UI keep the no-settlement contract', () => {
  const edge = readFileSync('supabase/functions/agent-workbench/index.ts', 'utf8');
  for (const action of [
    'marketplace_listing_withdraw',
    'marketplace_listing_intent_update',
    'marketplace_buy_intent_request',
  ]) {
    assert.ok(edge.includes(`case "${action}"`), action);
  }
  assert.ok(edge.includes('INTENT_STORE_UNAVAILABLE'));
  assert.ok(edge.includes('payable: false'));

  const migration = readFileSync(
    'supabase/migrations/20270101130000_marketplace_intent_requests.sql',
    'utf8',
  );
  assert.ok(migration.includes('check (payable = false)'));
  assert.ok(migration.includes("check (payment_state = 'not_started')"));
  assert.ok(migration.includes('enable row level security'));
  assert.ok(!/alter table public\.agent_marketplace_listings/i.test(migration));

  const panel = readFileSync('components/AgentMarketplacePanel.tsx', 'utf8');
  assert.ok(panel.includes('marketplace_buy_intent_request'));
  assert.ok(panel.includes('marketplace_listing_withdraw'));
  assert.ok(panel.includes('marketplace_listing_intent_update'));
  assert.ok(panel.includes('assessIntentRequest'));
  // Every new owner/intent control is a >=44px phone touch target.
  for (const marker of ['buy-intent:', "manageOwnListing(item, 'rent')", "manageOwnListing(item, 'sale')", "manageOwnListing(item, 'withdraw')"]) {
    const index = panel.lastIndexOf(marker);
    assert.ok(index > 0, marker);
    assert.ok(panel.slice(Math.max(0, index - 400), index + 600).includes('min-h-11'), marker);
  }
});
