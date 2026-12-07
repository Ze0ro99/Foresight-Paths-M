import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Mainnet activity API returns a bounded native payment sample for the graph', async () => {
  const route = await read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /flow:\s*'pi_chain_recent_activity\?select=/);
  assert.match(route, /operation_type=eq\.payment/);
  assert.match(route, /asset_type=eq\.native/);
  assert.match(route, /transaction_successful=eq\.true/);
  assert.match(route, /limit=150/);
  assert.match(route, /signsOrSubmitsTransactions:\s*false/);
  assert.match(route, /agentExecution:\s*false/);
});

test('Pi transaction graph uses only indexed payment operations and real sender-recipient pairs', async () => {
  const helper = await read('../lib/pi-transaction-flow.mjs');
  const component = await read('../components/observatory/PiTransactionFlowGraph.tsx');
  assert.match(helper, /row\.operation_type !== 'payment'/);
  assert.match(helper, /row\.asset_type !== 'native'/);
  assert.match(helper, /row\.transaction_successful !== true/);
  assert.match(helper, /!from \|\| !to \|\| from === to/);
  assert.match(helper, /options\.maxAccounts \?\? 28/);
  assert.match(helper, /options\.maxEdges \?\? 44/);
  assert.match(component, /buildPiNativePaymentNetwork/);
  assert.match(component, /<animateMotion/);
  assert.match(component, /nodesDraggable/);
  assert.match(component, /panOnDrag/);
  assert.match(component, /zoomOnPinch/);
  assert.match(component, /onEdgeClick/);
  assert.match(component, /full Pi Mainnet history|تاريخ Pi Mainnet/);
  assert.doesNotMatch(component, /Math\.random|randomUUID/);
});

test('Pi Mainnet Observatory exposes the user-triggered read-only agent workbench', async () => {
  const page = await read('../app/portals/pi-mainnet-observatory/page.tsx');
  const cloud = await read('../components/CloudAgentView.tsx');
  assert.match(page, /PiTransactionFlowGraph/);
  assert.match(page, /operations=\{data\?\.flow/);
  assert.match(page, /id="agent-workbench"/);
  assert.match(page, /<CloudAgentView/);
  assert.match(page, /EMPTY_ACTIVE_SIGNALS/);
  assert.match(page, /agentsSection/);
  assert.match(cloud, /item\.mainnet_enabled === true/);
  assert.match(cloud, /requires_external_credentials === false/);
  assert.match(cloud, /\['prototype', 'demo'\]/);
  assert.match(cloud, /user-triggered read-only analyses/i);
  assert.match(cloud, /every run is a read-only simulation/);
});

test('agent run API records simulation mode and cannot submit transactions or grant entitlements', async () => {
  const edge = await read('../supabase/functions/agent-workbench/index.ts');
  const workbench = await read('../supabase/functions/agent-workbench/workbench.mjs');
  assert.match(edge, /isMainnetReadOnlyAgentTemplate/);
  assert.match(edge, /claim_agent_run_slot/);
  assert.match(edge, /execution_mode:\s*"simulation"/);
  assert.match(edge, /run_status:\s*summary\.status/);
  assert.match(workbench, /externalActionsExecuted:\s*0/);
  assert.match(workbench, /transactionsSubmitted:\s*0/);
  assert.match(workbench, /entitlementsGranted:\s*0/);
});

test('public health reports bounded user-triggered agents while payments and transfers remain separately gated', async () => {
  const health = await read('../app/api/health/route.ts');
  assert.match(health, /agents:\s*'user_triggered_read_only_simulation'/);
  assert.match(health, /agentExternalActions:\s*'disabled'/);
  assert.match(health, /agentWalletSigning:\s*'disabled'/);
  assert.match(health, /a2u:\s*'disabled'/);
  assert.match(health, /transfers:\s*'disabled'/);
});
