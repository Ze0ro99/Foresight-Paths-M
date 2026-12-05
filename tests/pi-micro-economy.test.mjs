import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PI_MICRO_ECONOMY,
  calculateClaimableMainnetFpo,
  calculateRentalAllocation,
  calculateUtilityAllocation,
  fpoToScaled10,
  formatPfosAsFpo,
  formatScaledFpo,
  parseFpoToPfos,
  parsePfos,
  piToPfos,
} from '../lib/pi-micro-economy.mjs';

test('declares the exact Pi, Stroops, FPO and PFO unit ratios', () => {
  assert.deepEqual(PI_MICRO_ECONOMY, {
    stroopsPerPi: '10000000',
    fpoPerPi: '10000',
    pfosPerFpo: '10000',
    pfosPerPi: '100000000',
    fpoBurnBps: 0,
    defaultCreatorShareBps: 7000,
  });
});

test('converts Pi to integer PFOs without floating point or fiat units', () => {
  assert.equal(piToPfos('1'), '100000000');
  assert.equal(piToPfos('0.0000001'), '10');
  assert.equal(piToPfos('314.159'), '31415900000');
  assert.equal(piToPfos('0.00000001'), null);
  assert.equal(piToPfos('-1'), null);
  assert.equal(piToPfos('1e-7'), null);
});

test('parses PFO integers and FPO prices at four decimal places', () => {
  assert.equal(parsePfos('1'), '1');
  assert.equal(parsePfos('0'), null);
  assert.equal(parsePfos('0', { allowZero: true }), '0');
  assert.equal(parsePfos('1.0'), null);
  assert.equal(parsePfos('9223372036854775808'), null);
  assert.equal(parseFpoToPfos('1'), '10000');
  assert.equal(parseFpoToPfos('0.0001'), '1');
  assert.equal(parseFpoToPfos('0.00001'), null);
  assert.equal(formatPfosAsFpo('10001'), '1.0001');
  assert.equal(formatPfosAsFpo('10000'), '1');
});

test('rental allocates creator FPO before distributing the 30% platform fee', () => {
  const allocation = calculateRentalAllocation('10000', 7000);
  assert.deepEqual(allocation, {
    pricePfos: '10000',
    creatorShareBps: 7000,
    creatorFpoScaled10: '7000000000',
    platformFeeFpoScaled10: '3000000000',
    treasuryBucketEachFpoScaled10: '750000000',
    totalPfosBurned: '10000',
    totalFpoBurned: '0',
  });
  assert.equal(formatScaledFpo(allocation.creatorFpoScaled10), '0.7');
  assert.equal(formatScaledFpo(allocation.platformFeeFpoScaled10), '0.3');
  assert.equal(formatScaledFpo(allocation.treasuryBucketEachFpoScaled10), '0.075');
});

test('sub-PFO and fractional FPO earnings retain the smallest exact accounting units', () => {
  const allocation = calculateRentalAllocation('1', 7000);
  assert.equal(formatScaledFpo(allocation.creatorFpoScaled10), '0.00007');
  assert.equal(formatScaledFpo(allocation.platformFeeFpoScaled10), '0.00003');
  assert.equal(formatScaledFpo(allocation.treasuryBucketEachFpoScaled10), '0.0000075');
});

test('utility fees burn internal PFOs and distribute one quarter to each treasury bucket', () => {
  const allocation = calculateUtilityAllocation('10000');
  assert.deepEqual(allocation, {
    costPfos: '10000',
    treasuryBucketEachFpoScaled10: '2500000000',
    totalPfosBurned: '10000',
    totalFpoBurned: '0',
  });
  assert.equal(formatScaledFpo(allocation.treasuryBucketEachFpoScaled10), '0.25');
  assert.equal(calculateUtilityAllocation('0'), null);
});

test('claimable Mainnet FPO is rental earnings plus approved rewards only', () => {
  assert.equal(calculateClaimableMainnetFpo('2.125', '0.5'), '2.625');
  assert.equal(calculateClaimableMainnetFpo('0.00007', '0.00003'), '0.0001');
  assert.equal(calculateClaimableMainnetFpo('-1', '1'), null);
});

test('FPO values are bounded and exact to ten internal decimal places', () => {
  assert.equal(fpoToScaled10('0.0000000001'), '1');
  assert.equal(fpoToScaled10('0.00000000001'), null);
  assert.equal(fpoToScaled10('01'), null);
});
