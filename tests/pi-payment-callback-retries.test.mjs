import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRetryablePiPaymentCallback } from '../lib/pi-payment-callbacks.mjs';

test('a failed Pi callback can be retried and becomes terminal only after success', async () => {
  let calls = 0;
  const callback = createRetryablePiPaymentCallback(async (paymentId) => {
    calls += 1;
    assert.equal(paymentId, 'payment-12345678');
    if (calls === 1) throw new Error('temporary network failure');
  });

  await assert.rejects(callback('payment-12345678'), /temporary network failure/);
  await callback('payment-12345678');
  await callback('payment-12345678');
  assert.equal(calls, 2);
});

test('overlapping Pi callback retries share one in-flight server operation', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const callback = createRetryablePiPaymentCallback(async (paymentId, txid) => {
    calls += 1;
    assert.equal(paymentId, 'payment-12345678');
    assert.equal(txid, 'a'.repeat(64));
    await gate;
  });

  const first = callback('payment-12345678', 'a'.repeat(64));
  const second = callback('payment-12345678', 'a'.repeat(64));
  await Promise.resolve();
  assert.equal(calls, 1);
  release();
  await Promise.all([first, second]);
  await callback('payment-12345678', 'a'.repeat(64));
  assert.equal(calls, 1);
});

test('Link Sentinel and Premium use retryable wrappers for approval and completion', async () => {
  const [link, premium] = await Promise.all([
    readFile(new URL('../components/LinkScannerPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/PiMonthlySubscriptionPanel.tsx', import.meta.url), 'utf8'),
  ]);

  for (const [name, source] of [['Link Sentinel', link], ['Premium', premium]]) {
    assert.match(source, /createRetryablePiPaymentCallback/, name);
    assert.match(source, /onReadyForServerApproval:\s*approvalCallback/, name);
    assert.match(source, /onReadyForServerCompletion:\s*completionCallback/, name);
  }
  assert.doesNotMatch(link, /completionStarted\s*=\s*true/);
});
