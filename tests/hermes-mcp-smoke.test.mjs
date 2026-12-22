import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_MCP_ENDPOINT,
  MCP_PROTOCOL_VERSION,
  REQUIRED_READ_ONLY_TOOLS,
  normalizeMcpEndpoint,
  runMcpSmoke,
} from '../scripts/smoke-foresight-mcp.mjs';

const mockTools = REQUIRED_READ_ONLY_TOOLS.map((name) => ({
  name,
  annotations: { readOnlyHint: true, destructiveHint: false },
}));

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

test('MCP endpoint accepts only the canonical HTTPS production route', () => {
  assert.equal(normalizeMcpEndpoint(), DEFAULT_MCP_ENDPOINT);
  assert.throws(() => normalizeMcpEndpoint('http://foresight-paths-mainnet.vercel.app/api/mcp'));
  assert.throws(() => normalizeMcpEndpoint('https://example.com/api/mcp'));
  assert.throws(() => normalizeMcpEndpoint('https://foresight-paths-mainnet.vercel.app/'));
  assert.throws(() => normalizeMcpEndpoint('https://foresight-paths-mainnet.vercel.app/api/mcp?debug=1'));
  assert.throws(() => normalizeMcpEndpoint('https://user:pass@foresight-paths-mainnet.vercel.app/api/mcp'));
});

test('production smoke negotiates MCP, checks the exact safe tool allowlist, and calls both source status and the 4D aggregate snapshot', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const request = JSON.parse(init.body);
    calls.push({ url, init, request });

    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: 'foresight-paths-mainnet', version: '2.0.0' },
        },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') {
      return jsonResponse({ jsonrpc: '2.0', id: request.id, result: { tools: mockTools } });
    }
    if (request.method === 'tools/call') {
      if (request.params.name === 'get_source_status') {
        assert.deepEqual(request.params.arguments, { limit: 1 });
        return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          isError: false,
          structuredContent: { ok: true, data: { records: [{ source_key: 'test-source' }], count: 1, availability: 'available' } },
        },
      });
      }
      if (request.params.name === 'get_4d_observatory_snapshot') {
        assert.deepEqual(request.params.arguments, {});
        return jsonResponse({
          jsonrpc: '2.0', id: request.id,
          result: { isError: false, structuredContent: { ok: true, data: {
            schema: 'foresight.neural4d.snapshot.v1',
            safety: { walletSigning: false },
            hermes: { availableToPublicMcp: false },
            piMainnet: {
              status: 'stale',
              latestLedgerSequence: 30218941,
              totalResources: 2,
              indexerResources: [{ resource: 'operations', status: 'healthy' }, { resource: 'transactions', status: 'healthy' }],
            },
            availability: {
              ledger: 'available',
              activityWindows: 'deferred',
              indexerStatus: 'available',
              sourceRegistry: 'available',
            },
            partial: true,
          } } },
        });
      }
    }
    throw new Error('Unexpected MCP method: ' + request.method);
  };

  const result = await runMcpSmoke({ fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.toolCount, 9);
  assert.equal(result.observatorySnapshotSchema, 'foresight.neural4d.snapshot.v1');
  assert.equal(result.piMainnetStatus, 'stale');
  assert.equal(result.degraded, true);
  assert.equal(result.availability.activityWindows, 'deferred');
  assert.equal(result.sourceStatusAvailability, 'available');
  assert.equal(result.sourceStatusRecords, 1);
  assert.equal(result.dataReadiness, 'degraded');
  assert.equal(result.endpoint, DEFAULT_MCP_ENDPOINT);
  assert.deepEqual(calls.map((item) => item.request.method), [
    'initialize',
    'notifications/initialized',
    'ping',
    'tools/list',
    'tools/call',
    'tools/call',
  ]);
  assert.equal(calls[0].init.headers['Mcp-Protocol-Version'], undefined);
  for (const call of calls.slice(1)) {
    assert.equal(call.init.headers['Mcp-Protocol-Version'], MCP_PROTOCOL_VERSION);
  }
  assert.equal(calls.at(-2).request.params.name, 'get_source_status');
  assert.equal(calls.at(-1).request.params.name, 'get_4d_observatory_snapshot');
});

test('smoke test fails closed when a tool is not explicitly read-only', async () => {
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: 'foresight-paths-mainnet' },
        },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') {
      const unsafe = mockTools.map((tool) => ({ ...tool }));
      unsafe[0] = {
        ...unsafe[0],
        annotations: { readOnlyHint: false, destructiveHint: false },
      };
      return jsonResponse({ jsonrpc: '2.0', id: request.id, result: { tools: unsafe } });
    }
    throw new Error('The smoke test must stop before calling a tool.');
  };

  await assert.rejects(runMcpSmoke({ fetchImpl }), /read-only safety annotations/);
});

test('smoke test rejects missing or unexpected MCP tools', async () => {
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: 'foresight-paths-mainnet' },
        },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: { tools: mockTools.slice(0, -1) },
      });
    }
    throw new Error('The smoke test must stop before calling a tool.');
  };

  await assert.rejects(runMcpSmoke({ fetchImpl }), /expected nine-tool read-only allowlist/);
});

test('smoke reports explicit Supabase and Pi ledger outages as degraded without inventing records', async () => {
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: 'foresight-paths-mainnet', version: '2.0.0' },
        },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: { tools: mockTools } });
    if (request.method === 'tools/call' && request.params.name === 'get_source_status') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: { isError: false, structuredContent: { ok: true, data: {
          records: [],
          count: 0,
          availability: 'temporarily_unavailable',
          errorCode: 'MCP_SOURCE_REGISTRY_UNAVAILABLE',
        } } },
      });
    }
    if (request.method === 'tools/call' && request.params.name === 'get_4d_observatory_snapshot') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: {
          isError: false,
          structuredContent: { ok: true, data: {
            schema: 'foresight.neural4d.snapshot.v1',
            safety: { walletSigning: false },
            hermes: { availableToPublicMcp: false },
            piMainnet: {
              status: 'unavailable',
              latestLedgerSequence: null,
              totalResources: 0,
              indexerResources: [],
            },
            partial: true,
            availability: {
              ledger: 'temporarily_unavailable',
              activityWindows: 'deferred',
              indexerStatus: 'temporarily_unavailable',
              sourceRegistry: 'temporarily_unavailable',
            },
          } },
        },
      });
    }
    throw new Error('Unexpected MCP call');
  };
  const result = await runMcpSmoke({ fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.degraded, true);
  assert.equal(result.dataReadiness, 'degraded');
  assert.equal(result.sourceStatusAvailability, 'temporarily_unavailable');
  assert.equal(result.sourceStatusRecords, 0);
  assert.equal(result.piMainnetStatus, 'unavailable');
  assert.equal(result.availability.ledger, 'temporarily_unavailable');
  assert.equal(result.availability.indexerStatus, 'temporarily_unavailable');
});


test('smoke test rejects empty core ledger/indexer rows even when requests return HTTP success', async () => {
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: 'foresight-paths-mainnet', version: '2.0.0' },
        },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: { tools: mockTools } });
    if (request.method === 'tools/call' && request.params.name === 'get_source_status') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: { isError: false, structuredContent: { ok: true, data: { records: [], count: 0, availability: 'available' } } },
      });
    }
    if (request.method === 'tools/call' && request.params.name === 'get_4d_observatory_snapshot') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: {
          isError: false,
          structuredContent: { ok: true, data: {
            schema: 'foresight.neural4d.snapshot.v1',
            safety: { walletSigning: false },
            hermes: { availableToPublicMcp: false },
            piMainnet: { status: 'unavailable', latestLedgerSequence: null, totalResources: 0, indexerResources: [] },
            partial: false,
            availability: {
              ledger: 'available',
              activityWindows: 'available',
              indexerStatus: 'available',
              sourceRegistry: 'available',
            },
          } },
        },
      });
    }
    throw new Error('Unexpected MCP call');
  };
  await assert.rejects(
    runMcpSmoke({ fetchImpl }),
    /marked the ledger available without a valid ledger sequence/,
  );
});

test('smoke test rejects a snapshot missing a required core Pi indexer resource', async () => {
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    if (request.method === 'initialize') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: { protocolVersion: MCP_PROTOCOL_VERSION, serverInfo: { name: 'foresight-paths-mainnet', version: '2.0.0' } },
      });
    }
    if (request.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (request.method === 'ping') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: {} });
    if (request.method === 'tools/list') return jsonResponse({ jsonrpc: '2.0', id: request.id, result: { tools: mockTools } });
    if (request.method === 'tools/call' && request.params.name === 'get_source_status') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: { isError: false, structuredContent: { ok: true, data: { records: [], count: 0, availability: 'available' } } },
      });
    }
    if (request.method === 'tools/call' && request.params.name === 'get_4d_observatory_snapshot') {
      return jsonResponse({
        jsonrpc: '2.0', id: request.id,
        result: { isError: false, structuredContent: { ok: true, data: {
          schema: 'foresight.neural4d.snapshot.v1',
          safety: { walletSigning: false },
          hermes: { availableToPublicMcp: false },
          piMainnet: {
            status: 'live',
            latestLedgerSequence: 30218941,
            totalResources: 1,
            indexerResources: [{ resource: 'unrelated_resource', status: 'healthy' }],
          },
          availability: {
            ledger: 'available',
            activityWindows: 'deferred',
            indexerStatus: 'available',
            sourceRegistry: 'available',
          },
          partial: true,
        } } },
      });
    }
    throw new Error('Unexpected MCP call');
  };
  await assert.rejects(
    runMcpSmoke({ fetchImpl }),
    /marked the indexer available without its required core resources/,
  );
});

test('Hermes MCP smoke is manual/post-deploy only during database recovery', async () => {
  const workflow = await readFile(
    new URL('../.github/workflows/hermes-mcp-production-smoke.yml', import.meta.url),
    'utf8',
  );
  assert.equal(workflow.includes('schedule:'), false);
  assert.match(workflow, /workflow_run:/);
  assert.match(workflow, /permissions:\s+contents: read/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /npm run smoke:mcp/);
  assert.doesNotMatch(workflow, /secrets\./);
  assert.doesNotMatch(workflow, /id-token:\s*write/);
  assert.doesNotMatch(workflow, /contents:\s*write/);
});
