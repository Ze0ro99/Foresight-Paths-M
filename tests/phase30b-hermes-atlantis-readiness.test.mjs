import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  AGENT_CAPABILITIES,
  deriveHermesReadiness,
  HERMES_PAIRING_STEP_IDS,
} from '../lib/hermes-readiness.mjs';
import { deriveHermesDeviceLiveness } from '../lib/obsidian/hermes-liveness.mjs';

const NOW = Date.parse('2027-01-01T21:00:00.000Z');
const device = (lastSeenAt, status = 'active') => ({ status, last_seen_at: lastSeenAt });

test('readiness states are distinct and fail closed', () => {
  assert.equal(deriveHermesReadiness({ signedIn: false, now: NOW }).state, 'signed_out');
  assert.equal(deriveHermesReadiness({ signedIn: true, checking: true, now: NOW }).state, 'checking');
  // A failed status check is unknown, never "unpaired".
  const unknown = deriveHermesReadiness({ signedIn: true, statusKnown: false, devices: [], now: NOW });
  assert.equal(unknown.state, 'unavailable');
  assert.equal(unknown.nextAction, 'refresh_before_assuming_unpaired');
  assert.equal(deriveHermesReadiness({ signedIn: true, statusKnown: true, devices: [], now: NOW }).state, 'unpaired');
  // Paired without any heartbeat is waiting, not connected.
  const waiting = deriveHermesReadiness({ signedIn: true, statusKnown: true, devices: [device(null)], now: NOW });
  assert.equal(waiting.state, 'waiting_heartbeat');
  assert.equal(waiting.paired, true);
  assert.equal(waiting.live, false);
  const live = deriveHermesReadiness({
    signedIn: true, statusKnown: true, now: NOW,
    devices: [device('2027-01-01T20:56:00.000Z')],
  });
  assert.equal(live.state, 'live');
  assert.equal(live.heartbeatAgeSeconds, 240);
  const stale = deriveHermesReadiness({
    signedIn: true, statusKnown: true, now: NOW,
    devices: [device('2027-01-01T20:30:00.000Z')],
  });
  assert.equal(stale.state, 'stale');
  assert.equal(stale.paired, true);
  assert.equal(stale.live, false);
  assert.equal(stale.nextAction, 'check_device_power_and_solohost');
  // Revoked devices never count as paired or live.
  const revoked = deriveHermesReadiness({
    signedIn: true, statusKnown: true, now: NOW,
    devices: [device('2027-01-01T20:59:00.000Z', 'revoked')],
  });
  assert.equal(revoked.state, 'unpaired');
  assert.equal(revoked.live, false);
  for (const result of [unknown, waiting, live, stale, revoked]) {
    assert.equal(result.remoteExecution, false);
  }
});

test('pairing remains true when an active device heartbeat is missing or stale', () => {
  const waiting = deriveHermesDeviceLiveness([device(null)], NOW);
  assert.equal(waiting.status, 'stale');
  assert.equal(waiting.paired, true);
  assert.equal(waiting.deviceCount, 1);

  const stale = deriveHermesDeviceLiveness(
    [device('2027-01-01T20:30:00.000Z')],
    NOW,
  );
  assert.equal(stale.status, 'stale');
  assert.equal(stale.paired, true);
  assert.equal(stale.deviceCount, 1);

  const revoked = deriveHermesDeviceLiveness(
    [device('2027-01-01T20:59:00.000Z', 'revoked')],
    NOW,
  );
  assert.equal(revoked.status, 'unpaired');
  assert.equal(revoked.paired, false);
  assert.equal(revoked.deviceCount, 0);
});

test('clock skew allowance is 60 seconds, not 60 milliseconds', () => {
  // 30s ahead of the server clock: skew, still live with age clamped to 0.
  const skewed = deriveHermesReadiness({
    signedIn: true, statusKnown: true, now: NOW,
    devices: [device('2027-01-01T21:00:30.000Z')],
  });
  assert.equal(skewed.state, 'live');
  assert.equal(skewed.heartbeatAgeSeconds, 0);
  // 2 minutes in the future: fail closed, not live.
  const future = deriveHermesReadiness({
    signedIn: true, statusKnown: true, now: NOW,
    devices: [device('2027-01-01T21:02:00.000Z')],
  });
  assert.equal(future.state, 'stale');
  assert.equal(future.live, false);
  assert.equal(future.heartbeatAgeSeconds, null);
  // Same boundary in the liveness helper used by /api/hermes/status.
  assert.equal(
    deriveHermesDeviceLiveness([device('2027-01-01T21:00:30.000Z')], NOW).status,
    'live',
  );
  assert.equal(
    deriveHermesDeviceLiveness([device('2027-01-01T21:02:00.000Z')], NOW).status,
    'stale',
  );
});

test('capabilities never claim Atlantis or remote execution', () => {
  assert.equal(AGENT_CAPABILITIES.atlantis.state, 'not_connected');
  assert.equal(AGENT_CAPABILITIES.atlantis.evidence, 'owner_reported');
  assert.equal(AGENT_CAPABILITIES.atlantis.tunnelUrlRequired, true);
  assert.equal(AGENT_CAPABILITIES.mcpReadOnly.pairingRequired, false);
  assert.equal(AGENT_CAPABILITIES.mcpReadOnly.toolCount, 9);
  assert.equal(AGENT_CAPABILITIES.hermesPackage.installBlockedPendingSecurityReview, true);
  assert.equal(AGENT_CAPABILITIES.hermesPackage.memoryMiB, 768);
  assert.equal(AGENT_CAPABILITIES.computeWorkerPackage.memoryMiB, 256);
  for (const capability of Object.values(AGENT_CAPABILITIES)) {
    assert.equal(capability.remoteExecution, false);
  }
  assert.deepEqual([...HERMES_PAIRING_STEP_IDS], [
    'sign_in_pi_and_premium',
    'create_one_time_code',
    'enter_code_in_solohost',
    'restart_solohost_app',
    'wait_for_heartbeat',
    'clear_code_after_pairing',
  ]);
});

test('panel explains Atlantis, TUNNEL_URL, limits, and exact pairing in user language', async () => {
  const panel = await readFile(new URL('../components/HermesReadinessPanel.tsx', import.meta.url), 'utf8');
  const view = await readFile(new URL('../components/CloudAgentView.tsx', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/hermes/status/route.ts', import.meta.url), 'utf8');
  assert.match(panel, /Atlantis: داخل SoloHost، غير متصل بـForesight/);
  assert.match(panel, /TUNNEL_URL/);
  assert.match(panel, /sb_publishable_/);
  assert.match(panel, /service_role/);
  assert.match(panel, /30 دقيقة/);
  assert.match(panel, /التنفيذ عن بُعد معطّل/);
  assert.match(panel, /ثغرات منشورة/);
  assert.match(panel, /جهاز منفصل/);
  assert.doesNotMatch(panel, /Atlantis (is )?connected(?!.*not)/i);
  assert.match(view, /HermesReadinessPanel/);
  // Raw device status strings are no longer printed to users.
  assert.doesNotMatch(view, /\{device\.status\} ·/);
  assert.match(route, /readinessState/);
  assert.match(route, /remoteExecution: false/);
});
