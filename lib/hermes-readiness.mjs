// Phase 30b: one honest readiness model for Hermes / Atlantis / SoloHost.
//
// The portal previously buried pairing under reward counters, printed the
// raw device status string, and never mentioned Atlantis or the SoloHost
// remote gateway at all — so a user could not tell what works now, what
// needs their own device, and what is simply not connected. This module is
// the single source for that distinction. It is pure and fail-closed:
// unknown input never becomes "connected", and no capability here enables
// remote execution, signing, payments, A2U, x402, or a Link Sentinel sale.

export const HERMES_HEARTBEAT_INTERVAL_SECONDS = 300;
export const HERMES_LIVENESS_WINDOW_SECONDS = 660;
export const HERMES_PAIRING_CODE_TTL_MINUTES = 30;
export const HERMES_MAX_ACTIVE_DEVICES = 3;
// A heartbeat timestamped slightly ahead of the server clock is clock skew,
// not proof of liveness from the future. Beyond this, fail closed.
export const HERMES_MAX_CLOCK_SKEW_SECONDS = 60;

export const AGENT_CAPABILITIES = Object.freeze({
  // Public, read-only Foresight MCP: works today, no pairing, no login.
  mcpReadOnly: Object.freeze({
    state: 'available_now',
    toolCount: 9,
    pairingRequired: false,
    remoteExecution: false,
  }),
  // In-app AI agents: saved, user-triggered, read-only simulations only.
  inAppAgent: Object.freeze({
    state: 'available_now',
    mode: 'read_only_simulation',
    remoteExecution: false,
  }),
  // SoloHost package definitions in this repository. Not published/listed,
  // and the pinned Hermes image is under published vulnerabilities, so it
  // must not be installed or blindly upgraded; a newer build is tested on
  // a separate device first (owner gate).
  hermesPackage: Object.freeze({
    state: 'package_ready_not_published',
    image: 'nousresearch/hermes-agent:v0.23.6',
    installBlockedPendingSecurityReview: true,
    memoryMiB: 768,
    cpus: 0.75,
    loopbackPort: 19119,
    remoteExecution: false,
  }),
  computeWorkerPackage: Object.freeze({
    state: 'package_ready_not_published',
    memoryMiB: 256,
    cpus: 0.5,
    loopbackPort: 19219,
    remoteExecution: false,
  }),
  // Atlantis lives inside SoloHost in Pi Desktop (owner-reported). It is
  // NOT connected to Foresight: the SoloHost remote gateway is not
  // installed/verified and requires TUNNEL_URL on the owner's device.
  atlantis: Object.freeze({
    state: 'not_connected',
    surface: 'solohost_in_pi_desktop',
    evidence: 'owner_reported',
    remoteGateway: 'not_installed_or_unverified',
    tunnelUrlRequired: true,
    remoteExecution: false,
  }),
});

// Ordered pairing steps, rendered in user language by the panel. The order
// matters: Premium-gated code first, device-side entry second, heartbeat
// proof last. Clearing the code is part of pairing, not an afterthought.
export const HERMES_PAIRING_STEP_IDS = Object.freeze([
  'sign_in_pi_and_premium',
  'create_one_time_code',
  'enter_code_in_solohost',
  'restart_solohost_app',
  'wait_for_heartbeat',
  'clear_code_after_pairing',
]);

function activeDevices(devices) {
  if (!Array.isArray(devices)) return [];
  return devices.filter((device) => device && device.status === 'active');
}

function latestHeartbeat(devices) {
  let latest = null;
  for (const device of devices) {
    const value = typeof device.last_seen_at === 'string' ? device.last_seen_at : null;
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    if (!latest || time > latest.time) latest = { value, time };
  }
  return latest;
}

/**
 * Derive the user-facing readiness state.
 * input: { signedIn, checking, statusKnown, devices, now }
 * - statusKnown=false means the status request failed; that is
 *   'unavailable', never 'unpaired'.
 * - 'paired' (a device record exists) is kept distinct from 'live'
 *   (a fresh signed heartbeat). A paired device with no heartbeat yet is
 *   'waiting_heartbeat', not connected.
 */
export function deriveHermesReadiness(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  const base = {
    activeDeviceCount: 0,
    maxActiveDevices: HERMES_MAX_ACTIVE_DEVICES,
    heartbeatIntervalSeconds: HERMES_HEARTBEAT_INTERVAL_SECONDS,
    livenessWindowSeconds: HERMES_LIVENESS_WINDOW_SECONDS,
    lastSeenAt: null,
    heartbeatAgeSeconds: null,
    remoteExecution: false,
  };
  if (!input.signedIn) {
    return { ...base, state: 'signed_out', paired: false, live: false, nextAction: 'sign_in_pi_and_premium' };
  }
  if (input.checking) {
    return { ...base, state: 'checking', paired: false, live: false, nextAction: 'wait' };
  }
  if (!input.statusKnown) {
    return { ...base, state: 'unavailable', paired: false, live: false, nextAction: 'refresh_before_assuming_unpaired' };
  }
  const devices = activeDevices(input.devices);
  const latest = latestHeartbeat(devices);
  const ageSeconds = latest ? Math.floor((now - latest.time) / 1000) : null;
  const clockValid = ageSeconds !== null && ageSeconds >= -HERMES_MAX_CLOCK_SKEW_SECONDS;
  const live = clockValid && ageSeconds <= HERMES_LIVENESS_WINDOW_SECONDS;
  const shared = {
    ...base,
    activeDeviceCount: devices.length,
    lastSeenAt: latest ? latest.value : null,
    heartbeatAgeSeconds: clockValid ? Math.max(0, ageSeconds) : null,
    paired: devices.length > 0,
    live,
  };
  if (devices.length === 0) {
    return { ...shared, state: 'unpaired', nextAction: 'create_one_time_code' };
  }
  if (live) {
    return { ...shared, state: 'live', nextAction: 'clear_code_after_pairing' };
  }
  if (!latest) {
    return { ...shared, state: 'waiting_heartbeat', nextAction: 'wait_for_heartbeat' };
  }
  // Stale or future-dated heartbeat: fail closed, do not claim liveness,
  // and do not tell the user to re-pair before checking the device itself.
  return { ...shared, state: 'stale', nextAction: 'check_device_power_and_solohost' };
}
