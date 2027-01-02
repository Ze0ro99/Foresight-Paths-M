import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fetchGatewayStatuses,
  normalizeMcpGatewayStatus,
  normalizePiGatewayStatus,
} from '../lib/gateway-status.mjs';

const MCP_PAYLOAD = {
  protocol: 'MCP tool discovery',
  status: 'read_only_discovery',
  paidExecution: 'disabled',
  settlement: 'not_implemented',
  tools: [{ name: 'decode_gematria_audit', description: 'Experimental.' }],
};

// Shape verified live against /api/pi/verify on 2027-01-02.
const PI_PAYLOAD = {
  service: 'Pi identity',
  network: 'Pi Network',
  status: 'configured',
  identityReady: true,
  paymentsEnabled: true,
  a2uEnabled: false,
  signingEnabled: false,
  transfersEnabled: false,
  x402SettlementEnabled: false,
};

function jsonResponse(payload, ok = true) {
  return { ok, status: ok ? 200 : 503, json: async () => payload };
}

test('pi gateway status reads the live paymentsEnabled field', () => {
  const normalized = normalizePiGatewayStatus(PI_PAYLOAD);
  assert.equal(normalized.paymentsEnabled, true);
  assert.equal(normalized.identityReady, true);
  assert.equal(normalized.a2uEnabled, false);
  // Legacy alias still accepted, absence never invents enabled payments.
  assert.equal(normalizePiGatewayStatus({ ...PI_PAYLOAD, paymentsEnabled: undefined, paymentEnabled: true }).paymentsEnabled, true);
  assert.equal(normalizePiGatewayStatus({ service: 'Pi identity', status: 'configured' }).paymentsEnabled, false);
  assert.equal(normalizePiGatewayStatus(null), null);
  assert.equal(normalizePiGatewayStatus({ status: 'configured' }), null);
});

test('mcp gateway status requires protocol and status, bounds tools', () => {
  const normalized = normalizeMcpGatewayStatus(MCP_PAYLOAD);
  assert.equal(normalized.protocol, 'MCP tool discovery');
  assert.equal(normalized.tools.length, 1);
  assert.equal(normalizeMcpGatewayStatus({ status: 'ok' }), null);
  assert.equal(normalizeMcpGatewayStatus('nope'), null);
});

test('one gateway failing never discards the other gateway status', async () => {
  const piDown = async (url) => {
    if (url === '/api/pi/verify') throw new TypeError('network down');
    return jsonResponse(MCP_PAYLOAD);
  };
  const first = await fetchGatewayStatuses(piDown);
  assert.equal(first.mcp.available, true);
  assert.equal(first.mcp.data.status, 'read_only_discovery');
  assert.deepEqual(first.pi, { available: false, data: null });

  const mcpNonJson = async (url) => {
    if (url === '/api/x402/mcp') {
      return { ok: false, status: 502, json: async () => { throw new SyntaxError('html'); } };
    }
    return jsonResponse(PI_PAYLOAD);
  };
  const second = await fetchGatewayStatuses(mcpNonJson);
  assert.deepEqual(second.mcp, { available: false, data: null });
  assert.equal(second.pi.available, true);
  assert.equal(second.pi.data.paymentsEnabled, true);

  const bothDown = await fetchGatewayStatuses(async () => { throw new TypeError('offline'); });
  assert.equal(bothDown.mcp.available, false);
  assert.equal(bothDown.pi.available, false);
});

test('protocol gateway view isolates gateway reads and uses the real field', () => {
  const component = readFileSync(
    new URL('../components/ProtocolGatewayView.tsx', import.meta.url),
    'utf8',
  );
  assert.match(component, /fetchGatewayStatuses\(\)/);
  assert.doesNotMatch(component, /Promise\.all\(\[\s*fetch\('\/api\/x402\/mcp'\)/);
  assert.match(component, /piGatewayInfo\.paymentsEnabled/);
  assert.doesNotMatch(component, /piGatewayInfo\?\.paymentEnabled/);
});
