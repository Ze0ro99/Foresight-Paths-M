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
  for (const file of ['.env', '.env.production', 'server/id_rsa', 'tls/cert.pem', 'keys/app.key', 'backup/db.sqlite']) {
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
