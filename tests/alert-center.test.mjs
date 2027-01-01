import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeAlertPrefs, selectNewAlerts } from '../lib/alert-center.mjs';

const sig = (id, sev) => ({ id, magnitudeOrSeverity: sev, title: id, locationName: 'X' });

test('prefs normalize safely', () => {
  assert.deepEqual(normalizeAlertPrefs(null), { enabled: false, minSeverity: 5 });
  assert.deepEqual(normalizeAlertPrefs({ enabled: true, minSeverity: 99 }), {
    enabled: true,
    minSeverity: 5,
  });
});

test('first run primes silently, then only new above-floor alerts fire', () => {
  const prefs = { enabled: true, minSeverity: 5 };
  const first = selectNewAlerts([sig('a', 9)], [], prefs);
  assert.equal(first.primed, true);
  assert.equal(first.alerts.length, 0);
  const second = selectNewAlerts([sig('a', 9), sig('b', 6), sig('c', 2)], first.nextSeen, prefs);
  assert.deepEqual(second.alerts.map((a) => a.id), ['b']);
  const third = selectNewAlerts([sig('b', 6)], second.nextSeen, prefs);
  assert.equal(third.alerts.length, 0);
});

test('disabled prefs never alert but still track seen', () => {
  const r = selectNewAlerts([sig('a', 9)], ['seed'], { enabled: false, minSeverity: 0 });
  assert.equal(r.alerts.length, 0);
  assert.ok(r.nextSeen.includes('a'));
});

test('panel is mounted in profile and copy is honest about no push server', () => {
  const page = readFileSync('components/PiProfileOverview.tsx', 'utf8');
  const panel = readFileSync('components/AlertCenterPanel.tsx', 'utf8');
  assert.match(page, /<AlertCenterPanel \/>/);
  assert.match(panel, /لا يوجد خادم إشعارات دفع/);
  assert.match(panel, /useVisibilityPolling\(poll, ALERT_POLL_MS/);
});
