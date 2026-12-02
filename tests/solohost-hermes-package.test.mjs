import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const compose = await readFile(new URL('../solohost/hermes-agent/docker-compose.yml', import.meta.url), 'utf8');
const options = await readFile(new URL('../solohost/hermes-agent/config_options.yml', import.meta.url), 'utf8');
const skill = await readFile(new URL('../solohost/hermes-agent/skills/foresight-agent-builder/SKILL.md', import.meta.url), 'utf8');

test('SoloHost Hermes package uses pinned public images and a single primary UI port', () => {
  assert.match(compose, /image: nousresearch\/hermes-agent:v0\.23\.6/);
  assert.match(compose, /image: ghcr\.io\/nesquena\/hermes-webui:0\.52\.763/);
  assert.match(compose, /pi\.ui\.primary: "true"/);
  assert.match(compose, /127\.0\.0\.1:18787:8787/);
  assert.doesNotMatch(compose, /^\s*build:/m);
  assert.doesNotMatch(compose, /^version:/m);
});

test('SoloHost package connects Hermes only to the read-only Foresight MCP endpoint', () => {
  assert.match(compose, /FORESIGHT_MCP_URL/);
  assert.match(compose, /provider: gemini/);
  assert.match(compose, /get_global_news.*get_active_hazards.*get_risk_assessments.*get_source_status.*get_read_only_agent_templates/s);
  assert.match(options, /https:\/\/foresight-paths-mainnet\.vercel\.app\/api\/mcp/);
  assert.match(options, /GEMINI_API_KEY/);
  assert.match(options, /HERMES_WEBUI_PASSWORD/);
  assert.match(options, /preserve_if_blank: true/);
});

test('SoloHost detects UID/GID and preserves local secrets across form saves', () => {
  assert.match(options, /fixed_values:[\s\S]*name: UID[\s\S]*detect: uid[\s\S]*name: GID[\s\S]*detect: gid/);
  assert.match(options, /name: GEMINI_API_KEY[\s\S]*type: password[\s\S]*preserve_if_blank: true/);
  assert.match(options, /name: HERMES_WEBUI_PASSWORD[\s\S]*type: password[\s\S]*preserve_if_blank: true/);
  const fields = options.split('fields:')[1] || '';
  assert.doesNotMatch(fields, /name: UID|name: GID/);
});

test('Hermes WebUI authenticates to the private local gateway with an auto-generated key', () => {
  assert.match(compose, /API_SERVER_ENABLED: 'true'/);
  assert.match(compose, /API_SERVER_HOST: '0\.0\.0\.0'/);
  assert.match(compose, /secrets\.token_urlsafe\(48\)/);
  assert.match(compose, /export API_SERVER_KEY=/);
  assert.match(compose, /HERMES_API_URL: http:\/\/hermes-agent:8642/);
  assert.match(compose, /HERMES_WEBUI_GATEWAY_API_KEY/);
  assert.match(compose, /hermes_agent_src:\/home\/hermeswebui\/\.hermes\/hermes-agent:ro/);
});

test('Hermes receives a local workspace and the Foresight agent-builder skill', () => {
  assert.match(compose, /hermes_workspace:\/workspace/);
  assert.match(compose, /raw\.githubusercontent\.com\/Ze0ro99\/Foresight-Paths-M\/main\/solohost\/hermes-agent\/skills\/foresight-agent-builder\/SKILL\.md/);
  assert.match(skill, /get_global_news/);
  assert.match(skill, /local_only/);
  assert.match(skill, /Do not create signing keys/);
  assert.match(skill, /Use English by default/);
});
