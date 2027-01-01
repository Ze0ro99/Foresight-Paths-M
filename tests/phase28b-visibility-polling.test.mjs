import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createVisibilityPoller,
  defaultMaxBackoffMs,
  pollingBackoffDelayMs,
} from '../lib/visibility-polling.mjs';

/** Deterministic clock + timers + visibility/online switches. */
function fakeEnv() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const wakeListeners = new Set();
  const env = {
    visible: true,
    online: true,
    unsubscribed: 0,
    isVisible: () => env.visible,
    isOnline: () => env.online,
    addWakeListener: (cb) => {
      wakeListeners.add(cb);
      return () => {
        env.unsubscribed += 1;
        wakeListeners.delete(cb);
      };
    },
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    now: () => now,
    random: () => 0.5,
    wake: () => [...wakeListeners].forEach((cb) => cb()),
    timerCount: () => timers.size,
    async advance(ms) {
      // Settle any in-flight task at the current time first, as real
      // microtasks would before the clock moves.
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        // Let the async task settle and schedule its next timer.
        for (let i = 0; i < 5; i += 1) await Promise.resolve();
      }
      now = target;
      await Promise.resolve();
    },
  };
  return env;
}

test('visible cadence is unchanged and runs never overlap', async () => {
  const env = fakeEnv();
  let calls = 0;
  let release;
  const poller = createVisibilityPoller({
    intervalMs: 60_000,
    env,
    task: () => {
      calls += 1;
      return new Promise((resolve) => { release = resolve; });
    },
  });
  poller.start();
  assert.equal(calls, 1, 'immediate first run');
  // Wake/trigger during a flight coalesce instead of overlapping.
  env.wake();
  assert.equal(poller.trigger(), false);
  await env.advance(120_000);
  assert.equal(calls, 1, 'no second run while the first is in flight');
  release(true);
  await Promise.resolve();
  await Promise.resolve();
  // Flight outlasted the interval: short floor gap, not back-to-back.
  await env.advance(999);
  assert.equal(calls, 1);
  await env.advance(1);
  assert.equal(calls, 2);
  release(true);
  poller.stop();
});

test('hidden tab makes no requests and keeps no timer; return catches up once', async () => {
  const env = fakeEnv();
  let calls = 0;
  const poller = createVisibilityPoller({
    intervalMs: 60_000,
    env,
    task: async () => { calls += 1; },
  });
  poller.start();
  await env.advance(0);
  assert.equal(calls, 1);
  env.visible = false;
  await env.advance(10 * 60_000);
  assert.equal(calls, 1, 'zero requests while hidden for 10 intervals');
  assert.equal(env.timerCount(), 0, 'no timer kept alive while paused');
  env.visible = true;
  env.wake();
  await env.advance(0);
  assert.equal(calls, 2, 'immediate catch-up on return');
  await env.advance(60_000);
  assert.equal(calls, 3, 'normal cadence resumes');
  poller.stop();
});

test('brief tab switch does not refetch before the interval is due', async () => {
  const env = fakeEnv();
  let calls = 0;
  const poller = createVisibilityPoller({
    intervalMs: 300_000,
    env,
    task: async () => { calls += 1; },
  });
  poller.start();
  await env.advance(30_000);
  env.visible = false;
  await env.advance(30_000);
  env.visible = true;
  env.wake();
  await env.advance(0);
  assert.equal(calls, 1, 'not due yet: no early refetch');
  await env.advance(240_000);
  assert.equal(calls, 2, 'fires at the original due time');
  poller.stop();
});

test('offline pauses requests; reconnect catches up only when due', async () => {
  const env = fakeEnv();
  let calls = 0;
  const poller = createVisibilityPoller({
    intervalMs: 15_000,
    env,
    task: async () => { calls += 1; },
  });
  poller.start();
  await env.advance(0);
  env.online = false;
  await env.advance(120_000);
  assert.equal(calls, 1, 'zero requests while offline');
  env.online = true;
  env.wake();
  await env.advance(0);
  assert.equal(calls, 2, 'catch-up on reconnect');
  // Flapping offline/online inside one interval must not refetch.
  env.online = false;
  await env.advance(1_000);
  env.online = true;
  env.wake();
  await env.advance(0);
  assert.equal(calls, 2);
  poller.stop();
});

test('failures back off with bounded jitter and success resets', async () => {
  assert.equal(defaultMaxBackoffMs(60_000), 240_000);
  assert.equal(defaultMaxBackoffMs(300_000), 900_000, 'capped at 15 minutes');
  assert.equal(defaultMaxBackoffMs(3_600_000), 3_600_000, 'hourly panels never back off past their interval');
  assert.equal(pollingBackoffDelayMs(60_000, 0), 60_000);
  assert.equal(pollingBackoffDelayMs(60_000, 1), 60_000, 'first retry at normal interval');
  assert.equal(pollingBackoffDelayMs(60_000, 2, { random: () => 0.5 }), 120_000);
  const jittered = pollingBackoffDelayMs(60_000, 3, { random: () => 1 });
  assert.ok(jittered > 240_000 && jittered <= 288_000, 'jitter within +20%');
  assert.equal(pollingBackoffDelayMs(60_000, 9, { random: () => 0.5 }), 240_000, 'hard cap');

  const env = fakeEnv();
  let calls = 0;
  let fail = true;
  const poller = createVisibilityPoller({
    intervalMs: 60_000,
    env,
    task: async () => { calls += 1; return !fail; },
  });
  poller.start();
  await env.advance(60_000);
  assert.equal(calls, 2, 'first failure retries after one interval');
  await env.advance(60_000);
  assert.equal(calls, 2, 'second failure waits 2x');
  await env.advance(60_000);
  assert.equal(calls, 3);
  fail = false;
  await env.advance(240_000);
  assert.equal(calls, 4, 'third failure waited 4x (capped)');
  assert.equal(poller.getState().failures, 0, 'success resets backoff');
  await env.advance(60_000);
  assert.equal(calls, 5, 'healthy cadence restored');
  poller.stop();
});

test('thrown errors count as failures, not crashes', async () => {
  const env = fakeEnv();
  let calls = 0;
  const poller = createVisibilityPoller({
    intervalMs: 10_000,
    env,
    task: async () => { calls += 1; throw new Error('upstream down'); },
  });
  poller.start();
  await env.advance(10_000);
  assert.equal(calls, 2);
  assert.equal(poller.getState().failures, 2);
  poller.stop();
});

test('runImmediately=false waits one interval; local clocks ignore offline', async () => {
  const env = fakeEnv();
  let ticks = 0;
  const poller = createVisibilityPoller({
    intervalMs: 15_000,
    runImmediately: false,
    pauseWhenOffline: false,
    env,
    task: async () => { ticks += 1; },
  });
  poller.start();
  await env.advance(14_999);
  assert.equal(ticks, 0);
  env.online = false;
  await env.advance(1);
  assert.equal(ticks, 1, 'local clock keeps ticking offline while visible');
  env.visible = false;
  await env.advance(60_000);
  assert.equal(ticks, 1, 'but pauses while hidden');
  env.visible = true;
  env.wake();
  await env.advance(0);
  assert.equal(ticks, 2, 'clock refreshes immediately on return');
  poller.stop();
});

test('stop clears timer and listeners; late completion never reschedules', async () => {
  const env = fakeEnv();
  let calls = 0;
  let release;
  const poller = createVisibilityPoller({
    intervalMs: 60_000,
    env,
    task: () => {
      calls += 1;
      return new Promise((resolve) => { release = resolve; });
    },
  });
  poller.start();
  poller.stop();
  assert.equal(env.unsubscribed, 1);
  release(true);
  await env.advance(600_000);
  env.wake();
  await env.advance(0);
  assert.equal(calls, 1);
  assert.equal(env.timerCount(), 0);
});

test('starting while hidden defers the first run until visible', async () => {
  const env = fakeEnv();
  env.visible = false;
  let calls = 0;
  const poller = createVisibilityPoller({
    intervalMs: 60_000,
    env,
    task: async () => { calls += 1; },
  });
  poller.start();
  await env.advance(120_000);
  assert.equal(calls, 0);
  env.visible = true;
  env.wake();
  await env.advance(0);
  assert.equal(calls, 1);
  poller.stop();
});

test('converted panels use the shared hook with unchanged live intervals', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const converted = [
    ['components/AlertCenterPanel.tsx', 'ALERT_POLL_MS'],
    ['components/CisaKevPanel.tsx', '15 * 60 * 1000'],
    ['components/DollarStressIndexPanel.tsx', '3600_000'],
    ['components/MarketIndicatorsPanel.tsx', '300_000'],
    ['components/LiveNewsPanel.tsx', '120000'],
    ['components/CommunityPortal.tsx', '15000'],
    ['components/ObsidianCanvasWorkbench.tsx', '600_000'],
    ['components/ResearchWorkspace.tsx', 'GLOBAL_SENSE_POLL_INTERVAL_MS'],
    ['components/observatory/PiPublicWalletActivity.tsx', '300000'],
    ['components/DisasterArchivePanel.tsx', '60000'],
    ['components/MapSignalHud.tsx', '15_000'],
    ['components/AgentContractStudioPortal.tsx', '3200'],
  ];
  for (const [path, interval] of converted) {
    const source = read(path);
    assert.ok(source.includes('useVisibilityPolling'), `${path} uses shared hook`);
    assert.ok(source.includes(interval), `${path} keeps interval ${interval}`);
    assert.ok(!source.includes('setInterval'), `${path} has no raw setInterval left`);
  }
  // Session renewal must keep running in a hidden tab or the voice
  // session expires; it is deliberately not visibility-paused.
  const voice = read('components/community/VoiceRoomPanel.tsx');
  assert.ok(voice.includes('setInterval'), 'voice heartbeat stays always-on');
  assert.ok(voice.includes('must not pause'), 'voice heartbeat documents why');
});
