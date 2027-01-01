import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Phase 26i: explicit light resource limits for a 4 GB host on both
// SoloHost packages. Every key used here (memswap_limit, pids_limit,
// stop_grace_period, logging rotation, init) was verified against the
// official pi-node/solohost hosted validator on 2027-01-01 (ok: true for
// both packages after the change). `profiles:` also passes the validator
// but must NOT be used: SoloHost installs with plain `docker compose up -d`,
// so a profiled sole service would never start. Selective operation is at
// the per-app level in Pi Desktop instead (see the runbook).

const PACKAGES = {
  'solohost/hermes': {
    memoryMiB: 768,
    cpus: 0.75,
    pids: 256,
    logMaxSize: '10m',
    logMaxFile: '3',
    stopGrace: '30s',
  },
  'solohost/foresight-compute-worker': {
    memoryMiB: 256,
    cpus: 0.5,
    pids: 128,
    logMaxSize: '5m',
    logMaxFile: '3',
    stopGrace: '15s',
  },
};

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

function parseLimits(compose) {
  const memory = compose.match(/^\s+memory:\s*(\d+)M$/m);
  const cpus = compose.match(/^\s+cpus:\s*"([\d.]+)"$/m);
  const pids = compose.match(/^\s+pids_limit:\s*(\d+)$/m);
  const memswap = compose.match(/^\s+memswap_limit:\s*(\d+)M$/m);
  assert.ok(memory && cpus && pids && memswap, 'all four resource caps must be explicit');
  return {
    memoryMiB: Number(memory[1]),
    cpus: Number(cpus[1]),
    pids: Number(pids[1]),
    memswapMiB: Number(memswap[1]),
  };
}

for (const [pkg, expected] of Object.entries(PACKAGES)) {
  test(`${pkg}: explicit mem/cpu/pids caps, no swap beyond RAM cap`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    const limits = parseLimits(compose);
    assert.equal(limits.memoryMiB, expected.memoryMiB);
    assert.equal(limits.cpus, expected.cpus);
    assert.equal(limits.pids, expected.pids);
    // memswap == memory means zero additional swap: on a spinning disk a
    // swap-thrashing container freezes the whole 4 GB device; killing the
    // one container (restart: unless-stopped revives it) is the safe fail.
    assert.equal(limits.memswapMiB, limits.memoryMiB);
    assert.match(compose, /restart: unless-stopped/);
    assert.match(compose, /init: true/);
  });

  test(`${pkg}: bounded rotating logs and graceful stop window`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    assert.match(compose, /logging:\s*\n\s+driver: json-file/);
    assert.match(compose, new RegExp(`max-size: "${expected.logMaxSize}"`));
    assert.match(compose, new RegExp(`max-file: "${expected.logMaxFile}"`));
    assert.match(compose, new RegExp(`stop_grace_period: ${expected.stopGrace}`));
  });

  test(`${pkg}: no profiles (SoloHost up -d would never start the service)`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    assert.doesNotMatch(compose, /^\s+profiles:/m);
  });
}

test('combined caps fit a 4 GB host budget (<=1 GiB, <=1.25 CPU, <=384 pids)', async () => {
  let memory = 0;
  let cpus = 0;
  let pids = 0;
  for (const pkg of Object.keys(PACKAGES)) {
    const limits = parseLimits(await read(`${pkg}/docker-compose.yml`));
    memory += limits.memoryMiB;
    cpus += limits.cpus;
    pids += limits.pids;
  }
  assert.ok(memory <= 1024, `combined memory cap ${memory}MiB exceeds 1 GiB`);
  assert.ok(cpus <= 1.25, `combined cpu cap ${cpus} exceeds 1.25`);
  assert.ok(pids <= 384, `combined pids cap ${pids} exceeds 384`);
});

test('worker Node heap stays well inside its 256M container cap', async () => {
  const compose = await read('solohost/foresight-compute-worker/docker-compose.yml');
  assert.match(compose, /NODE_OPTIONS=--max-old-space-size=128/);
});

test('4 GB runbook documents selective operation and data-safe stop', async () => {
  const runbook = await read('docs/SOLOHOST_LIGHT_4GB_RUNBOOK.md');
  assert.match(runbook, /1024M/);
  assert.match(runbook, /profiles/);
  // The destructive commands must be named as forbidden, never instructed.
  assert.match(runbook, /down -v/);
  assert.match(runbook, /volume prune/);
  assert.match(runbook, /ممنوع/);
  // Honest gates: validator OK is not a real-device proof.
  assert.match(runbook, /validator/);
});

test('runbook carries the cloud security-check gates without blind upgrades', async () => {
  const runbook = await read('docs/SOLOHOST_LIGHT_4GB_RUNBOOK.md');
  // Hermes v0.23.6 reported with 3 published vulnerabilities (2 high, 1
  // medium): do not reinstall it; v1.1.2 only on a separate test device.
  assert.match(runbook, /v0\.23\.6/);
  assert.match(runbook, /3 ثغرات/);
  assert.match(runbook, /v1\.1\.2/);
  assert.match(runbook, /جهاز\s*\n?اختبار منفصل/);
  // Do not run the Hermes-hosting installer or pi-node-docker on 4 GB.
  assert.match(runbook, /Hermes-hosting/);
  assert.match(runbook, /pi-node-docker/);
  // Official SoloHost (MIT) is the packaging reference.
  assert.match(runbook, /pi-node\/solohost/);
  assert.match(runbook, /MIT/);
  // The package image tag must not be blindly bumped in this phase.
  const compose = await read('solohost/hermes/docker-compose.yml');
  assert.match(compose, /image: nousresearch\/hermes-agent:v0\.23\.6/);
  assert.doesNotMatch(compose, /v1\.1\.2/);
});
