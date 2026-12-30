import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCurrentMainSha } from '../scripts/assert-current-main-sha.mjs';

const repository = 'Ze0ro99/Foresight-Paths-M';
const currentSha = '01ac11d8c79049472d3e095f881bbda58a1185519e69660adb1200466bba743b';
const staleSha = '22b7f480788f102e2e8c147efcfa30a7e6685c13dd1f52c5bcdd800651b23b46';

test('promotion guard accepts only the exact current main SHA and sends a read-only authenticated GET', async () => {
  let captured;
  const result = await assertCurrentMainSha({
    repository,
    expectedSha: currentSha,
    token: 'fixture-token',
    apiBase: 'https://api.example.test/',
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return { ok: true, status: 200, json: async () => ({ sha: currentSha }) };
    },
  });

  assert.equal(result, currentSha);
  assert.equal(captured.url, 'https://api.example.test/repos/' + repository + '/commits/main');
  assert.equal(captured.options.method, 'GET');
  assert.equal(captured.options.headers.Authorization, 'Bearer fixture-token');
  assert.equal(captured.options.headers.Accept, 'application/vnd.github+json');
  assert.equal(captured.options.cache, 'no-store');
});

test('promotion guard refuses a candidate when main advanced after candidate build or smoke test', async () => {
  await assert.rejects(
    () => assertCurrentMainSha({
      repository,
      expectedSha: staleSha,
      token: 'fixture-token',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ sha: currentSha }),
      }),
    }),
    /Stale deployment candidate .*main now points to .*Production promotion is blocked/,
  );
});

test('promotion guard fails closed when GitHub cannot verify current main', async () => {
  await assert.rejects(
    () => assertCurrentMainSha({
      repository,
      expectedSha: currentSha,
      token: 'fixture-token',
      fetchImpl: async () => ({ ok: false, status: 403 }),
    }),
    /GitHub HTTP 403.*Production promotion is blocked/,
  );
});

test('promotion guard rejects missing or malformed repository, token and SHA before networking', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => ({ sha: currentSha }) };
  };
  await assert.rejects(() => assertCurrentMainSha({
    repository: 'not-a-repository', expectedSha: currentSha, token: 'fixture', fetchImpl,
  }), /GITHUB_REPOSITORY/);
  await assert.rejects(() => assertCurrentMainSha({
    repository, expectedSha: 'short-sha', token: 'fixture', fetchImpl,
  }), /TARGET_SHA/);
  await assert.rejects(() => assertCurrentMainSha({
    repository, expectedSha: currentSha, token: '', fetchImpl,
  }), /GH_TOKEN/);
  assert.equal(calls, 0);
});
