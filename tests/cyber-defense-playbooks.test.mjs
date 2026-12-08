import test from 'node:test';
import assert from 'node:assert/strict';
import { getCyberDefensePlaybooks } from '../lib/cyber-defense-playbooks.mjs';

for (const locale of ['en', 'ar']) {
  test(`${locale} defense playbooks contain the five operational layers`, () => {
    const copy = getCyberDefensePlaybooks(locale);
    assert.equal(copy.stages.length, 5);
    assert.deepEqual(copy.stages.map((stage) => stage.id), ['isolate', 'support', 'clean-layer', 'migrate', 'monitor']);
    assert.ok(copy.stages.every((stage) => stage.tasks.length >= 4));
    assert.ok(copy.stages.every((stage) => stage.exit.length > 20));
    assert.ok(copy.safety.length > 40);
  });
}

test('unsupported locales safely fall back to English', () => {
  assert.deepEqual(getCyberDefensePlaybooks('fr'), getCyberDefensePlaybooks('en'));
});

test('playbooks are planning checklists, not automated containment or migration commands', () => {
  const serialized = JSON.stringify(getCyberDefensePlaybooks('en')).toLowerCase();
  assert.match(serialized, /does not isolate devices/);
  assert.match(serialized, /owner-approved/);
  assert.doesNotMatch(serialized, /\b(rm -rf|iptables -f|format c:|wipe disk)\b/);
});
