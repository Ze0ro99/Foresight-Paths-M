import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('voice Broadcast sender identity is bound to the server-reserved peer UUID', async () => {
  const migration = await read('../supabase/migrations/20261218211959_pi_community_voice_signal_sender_binding.sql');
  assert.ok(migration.includes('private.community_voice_signal_sender_matches'));
  assert.ok(migration.includes("s.pi_uid = (select auth.jwt() ->> 'sub')"));
  assert.ok(migration.includes('s.peer_id::text = _peer_id'));
  assert.ok(migration.includes('s.expires_at > pg_catalog.now()'));
  assert.ok(migration.includes("m.status = 'active'"));
  assert.ok(migration.includes("payload ->> 'fromPeerId'"));
  assert.ok(migration.includes("extension = 'broadcast'"));
  assert.ok(migration.includes('private.community_can_voice_room'));
});

test('peer binding is a hardened private function, not an anonymous public endpoint', async () => {
  const migration = await read('../supabase/migrations/20261218211959_pi_community_voice_signal_sender_binding.sql');
  assert.ok(migration.includes('security definer'));
  assert.ok(migration.includes('set search_path = \'\''));
  assert.ok(migration.includes('from public, anon'));
  assert.ok(migration.includes('to authenticated'));
  assert.doesNotMatch(migration, /grant execute[^;]+to\s+(public|anon)/i);
});

test('room text broadcast permissions remain unchanged while voice signaling is broadcast-only', async () => {
  const migration = await read('../supabase/migrations/20261218211959_pi_community_voice_signal_sender_binding.sql');
  assert.ok(migration.includes("extension in ('broadcast', 'persistence')"));
  assert.ok(migration.includes("extension = 'broadcast'"));
  assert.ok(migration.includes("'^community:room:'"));
  assert.ok(migration.includes("'^community:voice:'"));
});
