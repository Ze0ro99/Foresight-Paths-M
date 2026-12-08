import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSelectedTemporalIndicators } from '../lib/selected-risk-temporal.mjs';

const now = Date.parse('2026-12-08T12:00:00.000Z');

test('computes selected record age and rolling workspace velocity', () => {
  const result = computeSelectedTemporalIndicators({
    selectedItem: { kind: 'event', id: 'e1' },
    events: [
      { id: 'e1', timestamp: '2026-12-08T10:30:00.000Z', marketImpactBps: -125 },
      { id: 'e2', timestamp: '2026-12-08T11:15:00.000Z' },
      { id: 'e3', timestamp: '2026-12-08T11:45:00.000Z' },
      { id: 'e4', timestamp: '2026-12-08T10:15:00.000Z' },
    ],
    signals: [{ id: 's1', publishedAtIso: '2026-12-08T11:50:00.000Z' }],
    now,
  });
  assert.equal(result.ageHours, 1.5);
  assert.equal(result.recordsLastHour, 3);
  assert.equal(result.recordsPreviousHour, 1);
  assert.equal(result.velocityChangePct, 200);
  assert.equal(result.economicImpactBps, -125);
});

test('does not invent an acceleration percentage when the previous window is empty', () => {
  const result = computeSelectedTemporalIndicators({
    selectedItem: { kind: 'global_signal', id: 's1' },
    signals: [{ id: 's1', publishedAtIso: '2026-12-08T11:55:00.000Z' }],
    now,
  });
  assert.equal(result.recordsPerHour, 1);
  assert.equal(result.velocityChangePct, null);
});

test('returns unavailable time and economic values when source timestamps are missing', () => {
  const result = computeSelectedTemporalIndicators({
    selectedItem: { kind: 'event', id: 'e1' },
    events: [{ id: 'e1', title: 'Untimed record' }],
    now,
  });
  assert.equal(result.ageHours, null);
  assert.equal(result.recordsPerHour, 0);
  assert.equal(result.economicImpactBps, null);
});

test('rejects missing selections and missing selected records', () => {
  assert.equal(computeSelectedTemporalIndicators({ selectedItem: null, now }), null);
  assert.equal(computeSelectedTemporalIndicators({
    selectedItem: { kind: 'event', id: 'missing' }, events: [], now,
  }), null);
});
