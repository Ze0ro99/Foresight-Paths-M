import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Community exposes voice only to a signed-in member of an open room', async () => {
  const portal = await read('../components/CommunityPortal.tsx');
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  assert.ok(portal.includes("import VoiceRoomPanel from '@/components/community/VoiceRoomPanel'"));
  assert.ok(portal.includes('<VoiceRoomPanel client={client} roomId={activeRoom.id} locale={locale} />'));
  assert.ok(portal.includes("joinedRoomIds.includes(activeRoom.id)"));
  assert.ok(voice.includes("client.rpc('community_join_voice_room'"));
  assert.ok(voice.includes("client.rpc('community_leave_voice_room'"));
});

test('voice requests microphone permission only after an explicit click and never opens a camera', async () => {
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  assert.ok(voice.includes('onClick={() => void startVoice()}'));
  assert.match(voice, /getUserMedia\(\{\s*audio:\s*true,\s*video:\s*false\s*\}\)/);
  assert.doesNotMatch(voice, /getDisplayMedia|MediaRecorder|video:\s*true/);
});

test('voice signaling uses private room topics and forwards only bounded, direct peer messages', async () => {
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  assert.ok(voice.includes("'community:voice:' + roomId"));
  assert.ok(voice.includes('private: true'));
  assert.ok(voice.includes('parseVoiceSignal'));
  assert.ok(voice.includes('value.description.sdp.length > 16000'));
  assert.ok(voice.includes('value.candidate.candidate.length > 4096'));
  assert.ok(voice.includes("type: 'broadcast'"));
  assert.ok(voice.includes("event: 'signal'"));
  assert.ok(voice.includes('toPeerId'));
});

test('voice uses deterministic offer ownership to avoid WebRTC offer glare', async () => {
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  assert.ok(voice.includes('localeCompare(signal.fromPeerId) < 0'));
  assert.ok(voice.includes('signal.fromPeerId.localeCompare(selfPeerId) >= 0'));
  assert.ok(voice.includes('setRemoteDescription'));
  assert.ok(voice.includes('createOffer'));
  assert.ok(voice.includes('createAnswer'));
  assert.ok(voice.includes('addIceCandidate'));
});

test('voice is audio-only, direct P2P, unrecorded and bounded to four participants by the database', async () => {
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  const migration = await read('../supabase/migrations/20261218110338_pi_community_p2p_voice.sql');
  assert.ok(voice.includes('stun:stun.l.google.com:19302'));
  assert.ok(voice.includes('video: false'));
  assert.ok(voice.includes('No camera'));
  assert.ok(migration.includes('v_participant_count >= 4'));
  assert.ok(migration.includes("'maxParticipants', 4"));
  assert.ok(migration.includes("'mediaRecording', false"));
  assert.ok(migration.includes("'mediaRelay', false"));
  assert.ok(migration.includes("extension = 'broadcast'"));
});

test('voice cleans up local media, peer connections and the server reservation', async () => {
  const voice = await read('../components/community/VoiceRoomPanel.tsx');
  assert.ok(voice.includes('localStreamRef.current?.getTracks().forEach((track) => track.stop())'));
  assert.ok(voice.includes('peerConnectionsRef.current.forEach((entry) => entry.connection.close())'));
  assert.ok(voice.includes("client.rpc('community_leave_voice_room'"));
  assert.ok(voice.includes('client.removeChannel(channel)'));
  assert.ok(voice.includes('setInterval'));
  assert.ok(voice.includes('setStatus(connected ?'));
});
