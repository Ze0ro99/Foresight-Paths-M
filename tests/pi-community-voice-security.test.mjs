import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('voice admission schema is short-lived, private and bounded to four peers and thirty minutes', async () => {
  const migration = await read('../supabase/migrations/20261218110338_pi_community_p2p_voice.sql');
  assert.ok(migration.includes('private.community_voice_sessions'));
  assert.ok(migration.includes('unique (room_id, pi_uid)'));
  assert.ok(migration.includes('community_voice_sessions_deny_api_roles'));
  assert.ok(migration.includes('v_participant_count >= 4'));
  assert.ok(migration.includes('_session_minutes > 30'));
  assert.ok(migration.includes("'maxParticipants', 4"));
  assert.ok(migration.includes("'mediaRecording', false"));
  assert.ok(migration.includes("'mediaRelay', false"));
  assert.ok(migration.includes("'transport', 'webrtc-p2p'"));
});

test('public voice PostgREST wrappers are invoker-only and require authenticated access', async () => {
  const hardening = await read('../supabase/migrations/20261218111815_pi_community_voice_rpc_invoker_hardening.sql');
  for (const wrapper of ['community_join_voice_room', 'community_leave_voice_room']) {
    const marker = 'create or replace function public.' + wrapper + '(';
    const start = hardening.indexOf(marker);
    assert.notEqual(start, -1, wrapper + ' wrapper must exist');
    const next = hardening.indexOf('create or replace function', start + marker.length);
    const definition = hardening.slice(start, next === -1 ? hardening.length : next);
    assert.match(definition, /\nsecurity invoker\n/);
  }
  assert.ok(hardening.includes('from public, anon, authenticated, service_role'));
  assert.ok(hardening.includes('grant execute on function public.community_join_voice_room'));
  assert.ok(hardening.includes('grant execute on function public.community_leave_voice_room'));
  assert.ok(hardening.includes('grant execute on function private.community_join_voice_room_core'));
  assert.ok(hardening.includes('grant execute on function private.community_leave_voice_room_core'));
});

test('voice room authorization relies on verified Pi identity and active Community membership', async () => {
  const migration = await read('../supabase/migrations/20261218110338_pi_community_p2p_voice.sql');
  assert.ok(migration.includes('private.community_is_pi_identity()'));
  assert.ok(migration.includes("auth.jwt() ->> 'sub'"));
  assert.ok(migration.includes("m.status = 'active'"));
  assert.ok(migration.includes("r.status = 'open'"));
  assert.ok(migration.includes('private.community_can_voice_room'));
});

test('voice contains no paid SFU, TURN, media recording or audio persistence dependency', async () => {
  const migration = await read('../supabase/migrations/20261218110338_pi_community_p2p_voice.sql');
  assert.ok(migration.includes('WebRTC'));
  assert.ok(migration.toLowerCase().includes('no sfu, turn relay or paid media provider'));
  assert.doesNotMatch(migration, /insert into public\.community_messages[\s\S]*audio|media_url|recording_blob/i);
});

test('voice signaling is broadcast-only and cannot persist SDP or ICE events', async () => {
  const migration = await read('../supabase/migrations/20261218110338_pi_community_p2p_voice.sql');
  const insertPolicy = migration.slice(migration.indexOf('create policy community_realtime_insert_broadcast_pi'));
  const voicePolicyStart = insertPolicy.indexOf("'^community:voice:'");
  assert.notEqual(voicePolicyStart, -1, 'voice channel policy must exist');
  const voicePolicy = insertPolicy.slice(voicePolicyStart);
  assert.ok(voicePolicy.includes("extension = 'broadcast'"));
  assert.ok(!voicePolicy.includes("extension in ('broadcast', 'persistence')"));
  const roomPolicy = insertPolicy.slice(0, voicePolicyStart);
  assert.ok(roomPolicy.includes("extension in ('broadcast', 'persistence')"));
});
