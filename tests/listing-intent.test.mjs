import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LISTING_INTENTS,
  LISTING_INTENT_POLICY,
  classifyListingIntent,
  describeListingIntent,
  isListingIntent,
} from '../lib/listing-intent.mjs';

test('sell / rent / private intents are classification only, never settlement', () => {
  assert.deepEqual([...LISTING_INTENTS], ['private', 'rent', 'sale']);
  for (const intent of LISTING_INTENTS) {
    const described = describeListingIntent(intent);
    assert.equal(described.settlement, 'disabled', intent);
    assert.equal(described.payable, false, intent);
    assert.equal(described.profitPromise, false, intent);
    assert.equal(described.pointsNature, 'internal_app_points_only', intent);
    assert.equal(described.totalAdjustmentCapBps, 1500, intent);
  }
  assert.equal(describeListingIntent('private').publishable, false);
  assert.equal(describeListingIntent('private').saleEnabled, false);
  assert.equal(describeListingIntent('rent').publishable, true);
  assert.equal(describeListingIntent('rent').saleEnabled, false);
  assert.equal(describeListingIntent('sale').publishable, true);
  assert.equal(describeListingIntent('sale').saleEnabled, true);
  assert.equal(describeListingIntent('sale').originalityGuardRequired, true);
  assert.equal(LISTING_INTENT_POLICY.saleSettlement, 'disabled');
  // Unknown values fail closed to private, never to a sale.
  assert.equal(describeListingIntent('buy-now').intent, 'private');
  assert.equal(isListingIntent('sale'), true);
  assert.equal(isListingIntent('auction'), false);
});

test('existing listings classify honestly, including rent + sale intent', () => {
  assert.equal(classifyListingIntent(null), 'private');
  assert.equal(classifyListingIntent({ status: 'draft', pricePfos: '100' }), 'private');
  assert.equal(
    classifyListingIntent({ status: 'published', pricePfos: '100', saleEnabled: false, salePricePfos: null }),
    'rent',
  );
  assert.equal(
    classifyListingIntent({ status: 'published', pricePfos: null, saleEnabled: true, salePricePfos: '500' }),
    'sale',
  );
  assert.equal(
    classifyListingIntent({ status: 'published', pricePfos: '100', saleEnabled: true, salePricePfos: '500' }),
    'rent_and_sale',
  );
  // A sale flag without a sale price is not presented as a sale.
  assert.equal(
    classifyListingIntent({ status: 'published', pricePfos: '100', saleEnabled: true, salePricePfos: null }),
    'rent',
  );
});

test('marketplace and studio both offer the intent choice with honest limits', async () => {
  const [market, studio, selector] = await Promise.all([
    readFile(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/RiskAgentGeneratorView.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/ListingIntentSelector.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(market, /name="marketplace-listing-intent"/);
  assert.match(market, /classifyListingIntent\(item\)/);
  assert.match(market, /intent="private"/);
  assert.match(market, /listingIntent === 'private'/);
  // The old bare sale checkbox is gone; sale derives from the intent.
  assert.doesNotMatch(market, /setSaleEnabled/);
  assert.match(studio, /name="studio-agent-intent"/);
  assert.match(studio, /name="studio-contract-intent"/);
  assert.match(selector, /\+15%/);
  assert.match(selector, /internal in-app points only, not Pi/);
  assert.match(selector, /no payment, ownership transfer or profit promise/);
  assert.match(selector, /anti-copy originality guard/);
});
