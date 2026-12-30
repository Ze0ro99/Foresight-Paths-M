import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261230180000_subscriber_outage_fourteen_day_compensation.sql', import.meta.url), 'utf8');

test('outage compensation is exactly fourteen days from the verified incident cohort', () => {
  assert.match(migration, /2026-12-16 00:00:00\+03/);
  assert.match(migration, /started_at <= i\.outage_start/);
  assert.match(migration, /expires_at > i\.outage_start/);
  assert.match(migration, /p\.network = 'Pi Network'/);
  assert.match(migration, /p\.plan_key = 'monthly-30d'/);
  assert.match(migration, /p\.completed_at <= i\.outage_start/);
  assert.match(migration, /granted_days in \(3, 14\)/);
  assert.match(migration, /expires_at \+ interval '14 days'/);
  assert.match(migration, /subscriber-outage-compensation-2026-12-16/);
});

test('compensation is idempotent and does not create or alter Pi payment status or amount', () => {
  assert.match(migration, /on conflict \(campaign_key, owner_pi_uid\) do nothing/i);
  assert.match(migration, /set entitlement_expires_at = x\.expires_at/i);
  assert.doesNotMatch(migration, /insert into public\.pi_subscription_payments/i);
  assert.doesNotMatch(migration, /set\s+(amount_stroops|status|metadata)\s*=/i);
  assert.doesNotMatch(migration, /\bdelete\s+from\b/i);
});
