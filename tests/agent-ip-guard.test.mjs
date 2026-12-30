import test from 'node:test';
import assert from 'node:assert/strict';
import { assessListingOriginality, listingFingerprint, listingSimilarity } from '../lib/agent-ip-guard.mjs';

const existing = [{ id: 'a1', title: 'Hazard alert agent', summary: 'Watches USGS earthquakes and GDACS floods and sends risk summaries to teams' }];

test('exact copy is blocked', () => {
  const result = assessListingOriginality({ title: 'Hazard alert agent', summary: 'Watches USGS earthquakes and GDACS floods and sends risk summaries to teams' }, existing);
  assert.equal(result.verdict, 'exact_copy');
  assert.equal(result.allowed, false);
});

test('near copy needs declared differentiation', () => {
  const candidate = { title: 'Hazard alert agent pro', summary: 'Watches USGS earthquakes and GDACS floods and sends risk summaries to teams daily' };
  assert.equal(assessListingOriginality(candidate, existing).allowed, false);
  const ok = assessListingOriginality({ ...candidate, differentiation: 'Runs on SoloHost with half the effort and adds Arabic voice alerts' }, existing);
  assert.equal(ok.allowed, true);
  assert.equal(ok.verdict, 'differentiated');
});

test('distinct listing passes and fingerprint is stable', () => {
  const result = assessListingOriginality({ title: 'Pi fee estimator', summary: 'Quotes dynamic service fees from one stroop with transparent network fee' }, existing);
  assert.equal(result.verdict, 'distinct');
  assert.equal(listingFingerprint('Fee Estimator!'), listingFingerprint('fee estimator'));
  assert.equal(listingSimilarity('', 'x'), 0);
});
