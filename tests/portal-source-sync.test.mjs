import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateRegistry, isSensitivePath } from '../scripts/sync-portal-sources.mjs';

const registry = JSON.parse(readFileSync(new URL('../config/portal-repositories.json', import.meta.url), 'utf8'));

test('the registry contains exactly nine unique owned portal repositories', () => {
  assert.equal(validateRegistry(registry), true);
  assert.equal(registry.portals.length, 9);
  assert.equal(new Set(registry.portals.map((portal) => portal.repository)).size, 9);
  assert.equal(new Set(registry.portals.map((portal) => portal.id)).size, 9);
});

test('the destination is Mainnet and source sync cannot change production or payments', () => {
  assert.equal(registry.destination.network, 'mainnet');
  assert.equal(registry.destination.productionWritesAllowed, false);
  assert.equal(registry.synchronization.autoMerge, false);
  assert.equal(registry.synchronization.productionDeploy, false);
  assert.equal(registry.synchronization.executeImportedSource, false);
});

test('private environment files and key material are rejected', () => {
  for (const file of [
    '.env', '.env.production', 'server/id_rsa', 'tls/cert.pem',
    'keys/app.key', 'backup/db.sqlite', '.npmrc', '.pypirc', '.netrc',
    '.aws/credentials', '.docker/config.json', '.azure/profile',
    '.ssh/id_ed25519', '.kube/config', 'firebase/secrets.json',
    'certs/client.crt', 'certs/chain.der', 'keys/signing.jks',
    'terraform/prod.tfstate', 'kubeconfig'
  ]) {
    assert.equal(isSensitivePath(file), true, file);
  }
  assert.equal(isSensitivePath('.env.example'), false);
  assert.equal(isSensitivePath('README.md'), false);
});

test('every source branch and deployment URL is explicit', () => {
  for (const portal of registry.portals) {
    assert.equal(portal.branch, 'main');
    assert.match(portal.deploymentUrl, /^https:\/\//);
  }
});


test('portal source synchronization configures SHA-256 before actions/checkout initializes Git', () => {
  const workflow = readFileSync(new URL('../.github/workflows/portal-source-sync.yml', import.meta.url), 'utf8');
  const configure = workflow.indexOf('git config --file "$config_file" init.defaultObjectFormat sha256');
  const checkout = workflow.indexOf('uses: actions/checkout@v4');
  const verify = workflow.lastIndexOf('git rev-parse --show-object-format');
  assert.ok(configure >= 0, 'native SHA-256 default must be written to an explicit config file');
  assert.ok(checkout > configure, 'SHA-256 format must be configured before checkout');
  assert.ok(verify > checkout, 'checkout object format must be verified');
  assert.ok(workflow.includes('GIT_CONFIG_GLOBAL: ${{ runner.temp }}/portal-sync-gitconfig'));
  assert.ok(workflow.includes('GIT_CONFIG_GLOBAL="$config_file" git init --bare "$probe"'));
});


test('source clones use native SHA-256 Git objects alongside the read-only token header', () => {
  const script = readFileSync(new URL('../scripts/sync-portal-sources.mjs', import.meta.url), 'utf8');
  assert.ok(script.includes("GIT_CONFIG_COUNT: '2'"));
  assert.ok(script.includes("GIT_CONFIG_KEY_0: 'http.extraheader'"));
  assert.ok(script.includes("GIT_CONFIG_KEY_1: 'init.defaultObjectFormat'"));
  assert.ok(script.includes("GIT_CONFIG_VALUE_1: 'sha256'"));
});


test('portal source snapshots remain manually triggerable but are not polled during Mainnet recovery', () => {
  const workflow = readFileSync(new URL('../.github/workflows/portal-source-sync.yml', import.meta.url), 'utf8');
  assert.equal(workflow.includes('schedule:'), false);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:/);
});
