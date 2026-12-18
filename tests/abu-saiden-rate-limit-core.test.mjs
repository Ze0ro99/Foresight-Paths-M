import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABU_SAIDEN_RATE_LIMITS,
  evaluateAbuSaidenQuota,
} from '../lib/abu-saiden-rate-limit-core.mjs';

test('uses conservative shared assistant quota defaults', () => {
  assert.deepEqual(ABU_SAIDEN_RATE_LIMITS, { perMinute: 3, perDay: 10 });
});

test('allows three requests in a minute and denies the fourth', () => {
  const start = Date.UTC(2026, 11, 18, 12, 0, 5);
  let state = null;
  for (let i = 0; i < 3; i += 1) {
    const result = evaluateAbuSaidenQuota(state, start + i * 1000);
    assert.equal(result.allowed, true);
    state = result.next;
  }
  const denied = evaluateAbuSaidenQuota(state, start + 3000);
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'minute_limit');
  assert.equal(denied.retryAfterSeconds, 52);
});

test('minute rollover preserves the daily count', () => {
  const start = Date.UTC(2026, 11, 18, 12, 0, 5);
  let state = null;
  for (let i = 0; i < 3; i += 1) {
    state = evaluateAbuSaidenQuota(state, start + i * 1000).next;
  }
  const nextMinute = evaluateAbuSaidenQuota(state, start + 60_000);
  assert.equal(nextMinute.allowed, true);
  assert.equal(nextMinute.dailyRemaining, 6);
  assert.equal(nextMinute.minuteRemaining, 2);
});

test('daily cap is enforced across minute-window changes', () => {
  const start = Date.UTC(2026, 11, 18, 12, 0, 5);
  let state = null;
  for (let i = 0; i < 10; i += 1) {
    const now = start + Math.floor(i / 3) * 60_000 + (i % 3) * 1000;
    const result = evaluateAbuSaidenQuota(state, now);
    assert.equal(result.allowed, true);
    state = result.next;
  }
  const denied = evaluateAbuSaidenQuota(state, start + 10 * 60_000);
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'daily_limit');
  assert.ok(denied.retryAfterSeconds > 0);
});

test('UTC day rollover resets daily usage', () => {
  const previousDay = Date.UTC(2026, 11, 18, 23, 59, 59, 999);
  const state = evaluateAbuSaidenQuota(null, previousDay).next;
  const nextDay = evaluateAbuSaidenQuota(state, Date.UTC(2026, 11, 19, 0, 0, 0));
  assert.equal(nextDay.allowed, true);
  assert.equal(nextDay.dailyRemaining, 9);
});

test('does not mutate previous state or expose identity material', () => {
  const previous = {
    minuteWindow: 10,
    minuteCount: 1,
    dayWindow: 1,
    dayCount: 2,
    uid: 'must-not-be-stored',
  };
  const before = structuredClone(previous);
  const result = evaluateAbuSaidenQuota(previous, 600_000);
  assert.deepEqual(previous, before);
  assert.equal('uid' in result, false);
  assert.equal(JSON.stringify(result).includes('must-not-be-stored'), false);
});

test('rejects invalid clocks and quota settings', () => {
  assert.throws(() => evaluateAbuSaidenQuota(null, -1), /timestamp/);
  assert.throws(() => evaluateAbuSaidenQuota(null, 1.5), /timestamp/);
  assert.throws(() => evaluateAbuSaidenQuota(null, 1, { perMinute: 0, perDay: 10 }), /limits/);
});
