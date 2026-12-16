import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261210143000_public_recent_map_hazards_rpc.sql', import.meta.url),
  'utf8',
);

test('public map RPC exposes only bounded source-attributed hazard fields', () => {
  const sql = migration.replace(/^\s*--.*$/gm, '');
  assert.match(sql, /security\s+invoker/i);
  assert.doesNotMatch(sql, /security\s+definer/i);
  assert.match(sql, /set\s+search_path\s*=\s*''/i);
  assert.match(sql, /h\.observed_at\s*>=\s*now\(\)\s*-\s*interval\s+'6 hours'/i);
  assert.match(sql, /limit\s+50/i);
  assert.match(sql, /usgs-earthquakes/);
  assert.match(sql, /nasa-eonet/);
  assert.match(sql, /gdacs-global-disasters/);
  assert.match(sql, /h\.latitude\s+between\s+-90\s+and\s+90/i);
  assert.match(sql, /h\.longitude\s+between\s+-180\s+and\s+180/i);
  assert.match(sql, /revoke\s+all\s+on\s+function/i);
  assert.match(sql, /grant\s+execute\s+on\s+function.*to\s+anon,\s*authenticated/i);
  assert.doesNotMatch(sql, /\b(drop|truncate|delete)\s+(table|from)\b/i);
  assert.doesNotMatch(sql, /wallet|payment|ledger|user_email|email_address/i);
});



test('current public map RPC exposes only bounded GDACS event identifiers for permalink resolution', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261216000100_public_recent_map_hazard_event_metadata.sql', import.meta.url),
    'utf8',
  );
  const sql = migration.toLowerCase();
  assert.ok(sql.includes('drop function if exists public.get_recent_public_map_hazards()'));
  assert.ok(sql.includes("h.properties ->> 'event_id'"));
  assert.ok(sql.includes("h.properties ->> 'episode_id'"));
  assert.ok(sql.includes("h.properties ->> 'event_type'"));
  assert.ok(sql.includes('security invoker'));
  assert.ok(sql.includes("interval '6 hours'"));
  assert.ok(sql.includes('limit 50'));
  assert.ok(sql.includes('revoke all on function'));
  assert.ok(sql.includes('grant execute on function public.get_recent_public_map_hazards() to anon, authenticated, service_role'));
  assert.ok(sql.includes("notify pgrst, 'reload schema'"));
  assert.ok(!sql.includes('security definer'));
  assert.ok(!sql.includes('wallet'));
  assert.ok(!sql.includes('payment'));
  assert.ok(!sql.includes('ledger'));
  assert.ok(!sql.includes('user_email'));
  assert.ok(!sql.includes('drop table'));
  assert.ok(!sql.includes('truncate table'));
  assert.ok(!sql.includes('delete from'));
});
