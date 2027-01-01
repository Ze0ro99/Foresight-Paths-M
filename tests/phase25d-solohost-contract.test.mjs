import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Phase 25d: both SoloHost packages are checked against the official
// pi-node/solohost package contract (commit e5bb52ed, read 2027-01-01),
// including the install-checklist rules the hosted validator does NOT
// enforce (pi.ui.primary label, loopback UI port, pinned image tag).
// Passing the validator alone can still render a blank Pi Desktop tab.

const PACKAGES = ['solohost/hermes', 'solohost/foresight-compute-worker'];

async function read(path) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

for (const pkg of PACKAGES) {
  test(`${pkg}: exactly one pi.ui.primary service with one loopback port`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    const labels = compose.match(/pi\.ui\.primary:\s*"true"/g) ?? [];
    assert.equal(labels.length, 1, 'exactly one UI service must be labelled');
    const ports = compose.match(/"127\.0\.0\.1:\d+:\d+"/g) ?? [];
    assert.equal(ports.length, 1, 'exactly one loopback-published port');
    assert.doesNotMatch(compose, /"0\.0\.0\.0:\d+:\d+"/);
    assert.doesNotMatch(compose, /container_name:/);
  });

  test(`${pkg}: images pinned, no build, no blocked constructs`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    const images = [...compose.matchAll(/^\s+image:\s*(\S+)$/gm)].map((m) => m[1]);
    assert.ok(images.length >= 1);
    for (const image of images) {
      assert.doesNotMatch(image, /:latest$/, `${image} must not float on latest`);
      assert.match(image, /:v?\d+\.\d+\.\d+/, `${image} must pin a full version tag`);
    }
    assert.doesNotMatch(compose, /^\s+build:/m);
    for (const blocked of [
      'privileged:', 'cap_add:', 'security_opt:', 'devices:',
      'network_mode: host', 'userns_mode:', 'pid: host', 'ipc: host',
      'external: true',
    ]) {
      assert.ok(!compose.includes(blocked), `blocked construct present: ${blocked}`);
    }
  });

  test(`${pkg}: no colon inside a \${VAR:-default} (SoloHost parser trap)`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    for (const match of compose.matchAll(/\$\{[A-Za-z_][A-Za-z0-9_]*:-([^}]*)\}/g)) {
      assert.ok(!match[1].includes(':'), `colon default breaks SoloHost parsing: ${match[0]}`);
    }
  });

  test(`${pkg}: every compose variable is declared in config_options.yml`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    const config = await read(`${pkg}/config_options.yml`);
    const declared = new Set(
      [...config.matchAll(/^\s+- name:\s*([A-Za-z_][A-Za-z0-9_]*)$/gm)].map((m) => m[1]),
    );
    const used = new Set(
      [...compose.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]),
    );
    for (const name of used) {
      assert.ok(declared.has(name), `${name} used in compose but not declared`);
    }
  });

  test(`${pkg}: secret fields preserve their saved value on re-save`, async () => {
    const config = await read(`${pkg}/config_options.yml`);
    const blocks = config.split(/^\s+- name:/m).slice(1);
    for (const block of blocks) {
      if (/type:\s*password/.test(block)) {
        assert.match(block, /preserve_if_blank:\s*true/);
      }
    }
    assert.doesNotMatch(config, /^\s+(placeholder|min|max):/m);
  });

  test(`${pkg}: healthcheck present so Desktop does not open a dead tab`, async () => {
    const compose = await read(`${pkg}/docker-compose.yml`);
    assert.match(compose, /healthcheck:/);
  });
}

test('package READMEs never claim a SoloHost listing that is not proven', async () => {
  for (const pkg of PACKAGES) {
    const readme = await read(`${pkg}/README.md`);
    // Strip explicit negations ("not published or listed on SoloHost")
    // before checking for an affirmative unproven claim.
    const affirmative = readme.replace(/not (published|listed)[^.]*\./gi, '');
    assert.doesNotMatch(
      affirmative,
      /(published|listed) (on|in) (the )?(SoloHost|Discover)/i,
      `${pkg} README claims an unproven SoloHost publication`,
    );
  }
  const audit = await read('docs/HERMES_SOLOHOST_REPO_AUDIT_2027-01-01.md');
  assert.match(audit, /(not published|neither package is published)/i);
  assert.match(audit, /Hermes-hosting/);
  assert.match(audit, /pi-node\/solohost/);
});
