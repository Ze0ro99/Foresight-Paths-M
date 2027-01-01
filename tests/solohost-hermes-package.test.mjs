import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const compose = await readFile(new URL('../solohost/hermes/docker-compose.yml', import.meta.url), 'utf8');
const options = await readFile(new URL('../solohost/hermes/config_options.yml', import.meta.url), 'utf8');
const skill = await readFile(new URL('../solohost/hermes/skills/foresight-agent-builder/SKILL.md', import.meta.url), 'utf8');
const readme = await readFile(new URL('../solohost/hermes/README.md', import.meta.url), 'utf8');

test('SoloHost uses the pinned official Hermes image and a loopback-only primary dashboard', () => {
  assert.match(compose, /image: nousresearch\/hermes-agent:v0\.23\.6/);
  assert.match(compose, /pi\.ui\.primary: "true"/);
  assert.match(compose, /127\.0\.0\.1:19119:9119/);
  assert.equal((compose.match(/^\s+- "127\.0\.0\.1:/gm) || []).length, 1);
  assert.match(compose, /hermes_workspace:\/workspace/);
  assert.match(compose, /init: true/);
  assert.match(compose, /pids_limit: 256/);
  assert.match(compose, /cpus: "0\.75"/);
  assert.match(compose, /memory: 768M/);
  // Cloud context is 16384; the opt-in local DMR branch stays capped at 2048.
  assert.match(compose, /"context_length": min\(int\(os\.environ\.get\("HERMES_CONTEXT_LENGTH", "16384"\)\), 2048\)/);
  assert.match(compose, /- HERMES_CONTEXT_LENGTH=16384/);
  assert.match(compose, /- HERMES_CONTEXT_SIZE=16384/);
  assert.match(compose, /^    context_size: 2048$/m);
  assert.match(readme, /caps the Hermes service at \*\*768 MiB RAM\*\*/);
  assert.match(readme, /4 GB Windows device is below Docker Desktop's documented Windows RAM requirement/);
  assert.doesNotMatch(compose, /^version:/m);
  assert.doesNotMatch(compose, /^    privileged:/m);
});

test('SoloHost configures only the allowlisted read-only Foresight MCP tools', () => {
  assert.match(compose, /FORESIGHT_MCP_URL/);
  assert.match(compose, /foresight_paths/);
  assert.match(compose, /get_4d_observatory_snapshot.*get_global_news.*get_active_hazards.*get_risk_assessments.*get_source_status.*get_scenario_forecasts.*get_read_only_agent_templates.*get_agent_catalog_drafts.*get_pi_mainnet_fee_quote/s);
  assert.match(options, /https:\/\/foresight-paths-mainnet\.vercel\.app\/api\/mcp/);
  assert.match(options, /name: FORESIGHT_MCP_URL[\s\S]*type: hidden/);
  assert.match(readme, /one-way, read-only MCP connection/);
  assert.match(compose, /get_4d_observatory_snapshot/);
  assert.match(compose, /foresight-runtime/);
  assert.match(compose, /heartbeat\.mjs/);
  assert.match(compose, /generateKeyPairSync\("ed25519"/);
  assert.match(compose, /device-private\.pem/);
  assert.match(options, /FORESIGHT_HERMES_PAIRING_CODE/);
  assert.match(options, /FORESIGHT_SUPABASE_PUBLISHABLE_KEY[\s\S]*service_role key/);
});

test('SoloHost retains local DMR, Gemini, and custom provider options without sharing Vercel secrets', () => {
  assert.match(options, /value: dmr/);
  assert.match(options, /value: gemini/);
  assert.match(options, /value: custom/);
  assert.match(options, /name: GEMINI_API_KEY[\s\S]*type: password[\s\S]*preserve_if_blank: true/);
  assert.match(options, /name: HERMES_CUSTOM_API_KEY[\s\S]*type: password[\s\S]*preserve_if_blank: true/);
  assert.match(options, /name: HERMES_DASHBOARD_BASIC_AUTH_PASSWORD[\s\S]*type: password[\s\S]*preserve_if_blank: true/);
  assert.doesNotMatch(compose, /PINETWORK_API_KEY|PI_APP_SESSION_SECRET|SUPABASE_SECRET_KEY|PI_MAINNET_WALLET_SEED/);
});

test('Hermes refreshes the Foresight agent-builder skill from a pinned revision and keeps outputs local-only', () => {
  assert.ok(compose.includes('https://raw.githubusercontent.com/Ze0ro99/Foresight-Paths-M/'));
  assert.ok(compose.includes('skill_revision = "f1bccbbf84a868664e8ffbf18c36f1e09b43ea9f3f2babd233b0f6bcc45cdd18"'));
  assert.ok(compose.includes('"/solohost/hermes/skills/"'));
  assert.ok(compose.includes('"/SKILL.md"'));
  assert.match(skill, /get_scenario_forecasts/);
  assert.match(skill, /get_pi_mainnet_fee_quote/);
  assert.match(skill, /local_only/);
  assert.match(skill, /draft_not_deployed/);
  assert.match(skill, /Do not create signing keys/);
  assert.match(skill, /Use English by default/);
});

test('phase32b: cloud provider is the default and browser/shell toolsets are disabled', () => {
  assert.match(options, /name: HERMES_MODEL_PROVIDER[\s\S]*?default: gemini/);
  assert.match(compose, /HERMES_MODEL_PROVIDER=\$\{HERMES_MODEL_PROVIDER:-gemini\}/);
  assert.match(compose, /os\.environ\.get\("HERMES_MODEL_PROVIDER", "gemini"\)/);
  // Local DMR remains available only as an explicit opt-in.
  assert.match(options, /value: dmr/);
  for (const toolset of ['browser', 'terminal', 'code_execution', 'cronjob']) {
    assert.ok(compose.includes(`"${toolset}"`), `disabled_toolsets must include ${toolset}`);
  }
  assert.match(compose, /agent_config\["disabled_toolsets"\] = disabled/);
  // Resource caps unchanged: 768M / 0.75 CPU, no swap beyond the cap.
  assert.match(compose, /memswap_limit: 768M/);
});
