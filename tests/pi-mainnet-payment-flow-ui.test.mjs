import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Mainnet activity API requests only a bounded sample of successful native Pi payments for the graph', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /flow:\s*'pi_chain_recent_activity\\?select=/);
  assert.match(route, /operation_type=eq\\.payment/);
  assert.match(route, /asset_type=eq\\.native/);
  assert.match(route, /transaction_successful=eq\\.true/);
  assert.match(route, /limit=150/);
  assert.match(route, /signsOrSubmitsTransactions:\s*false/);
});

test('observatory renders the real account-to-account payment-flow graph', async () => {
  const page = await read('../app/portals/pi-mainnet-observatory/page.tsx');
  const component = await read('../components/observatory/PiTransactionFlowGraph.tsx');
  assert.match(page, /PiTransactionFlowGraph/);
  assert.match(page, /operations=\\{data\\?\\.flow \\?\\? \\[\\]\\}/);
  assert.match(component, /buildPiNativePaymentNetwork/);
  assert.match(component, /nodesDraggable/);
  assert.match(component, /panOnDrag/);
  assert.match(component, /zoomOnPinch/);
  assert.match(component, /onEdgeClick/);
  assert.match(component, /<animateMotion/);
  assert.match(component, /api\\.mainnet\\.minepi\\.com\\/transactions/);
  assert.doesNotMatch(component, /Math\\.random|randomUUID/);
});

test('agent selector filters to Mainnet-enabled, credential-free prototype templates', async () => {
  const cloud = await read('../components/CloudAgentView.tsx');
  assert.match(cloud, /mainnet_enabled: boolean/);
  assert.match(cloud, /item\\.mainnet_enabled === true/);
  assert.match(cloud, /\\['prototype', 'demo'\\]\\.includes\\(item\\.capability_level\\)/);
  assert.match(cloud, /item\\.requires_external_credentials === false/);
  assert.match(cloud, /user-triggered read-only analyses/i);
});
