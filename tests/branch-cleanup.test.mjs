import assert from "node:assert/strict";
import test from "node:test";
import { classifyBranchDeleteResponse, selectMergedHeadBranches, selectExactDuplicateBranches, selectExplicitlySupersededBranches } from "../scripts/cleanup-merged-pr-branches.mjs";

const repository = "Ze0ro99/Foresight-Paths-M";
const mergedPull = (overrides = {}) => ({
  number: 10,
  merged_at: "2026-12-27T20:05:03Z",
  base: { ref: "main" },
  head: { ref: "feat/completed", sha: "abc123", repo: { full_name: repository } },
  ...overrides,
});
const branch = (overrides = {}) => ({
  name: "feat/completed",
  protected: false,
  commit: { sha: "abc123" },
  ...overrides,
});

test("cleanup selects only merged same-repository branches whose exact head is now on main", () => {
  const selected = selectMergedHeadBranches({
    pullRequests: [mergedPull()],
    branches: [branch()],
    repository,
  });
  assert.deepEqual(selected, [{ ref: "feat/completed", expectedSha: "abc123", pullNumber: 10 }]);
});

test("cleanup never removes unmerged, draft-equivalent, cross-repository, or non-main PR branches", () => {
  const candidates = [
    mergedPull({ merged_at: null }),
    mergedPull({ head: { ref: "feat/fork", sha: "x", repo: { full_name: "contributor/fork" } } }),
    mergedPull({ base: { ref: "develop" } }),
    mergedPull({ head: { ref: "main", sha: "abc123", repo: { full_name: repository } } }),
  ];
  const selected = selectMergedHeadBranches({
    pullRequests: candidates,
    branches: [branch()],
    repository,
  });
  assert.deepEqual(selected, []);
});

test("cleanup preserves branches that moved after merge, are protected, or are still used by an open PR", () => {
  const selected = selectMergedHeadBranches({
    pullRequests: [mergedPull()],
    openPullRequests: [
      { head: { ref: "feat/completed", repo: { full_name: repository } } },
    ],
    branches: [branch()],
    repository,
  });
  assert.deepEqual(selected, []);

  const advanced = selectMergedHeadBranches({
    pullRequests: [mergedPull()],
    branches: [branch({ commit: { sha: "newer-commit" } })],
    repository,
  });
  assert.deepEqual(advanced, []);

  const protectedBranch = selectMergedHeadBranches({
    pullRequests: [mergedPull()],
    branches: [branch({ protected: true })],
    repository,
  });
  assert.deepEqual(protectedBranch, []);
});

test("cleanup deduplicates merged PRs that point to the same exact branch head", () => {
  const selected = selectMergedHeadBranches({
    pullRequests: [mergedPull({ number: 10 }), mergedPull({ number: 11 })],
    branches: [branch()],
    repository,
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].ref, "feat/completed");
});


test("exact duplicate refs keep one deterministic canonical branch and remove only the redundant name", () => {
  const selected = selectExactDuplicateBranches({
    branches: [
      { name: "fix/pi-d1-proxy-empty-binding-20261221", protected: false, commit: { sha: "same-sha" } },
      { name: "portal/pi-d1-proxy-empty-binding-20261221", protected: false, commit: { sha: "same-sha" } },
      { name: "feat/unrelated", protected: false, commit: { sha: "other-sha" } },
    ],
    repository,
  });
  assert.deepEqual(selected, [{
    ref: "portal/pi-d1-proxy-empty-binding-20261221",
    expectedSha: "same-sha",
    canonicalRef: "fix/pi-d1-proxy-empty-binding-20261221",
  }]);
});

test("exact duplicate cleanup preserves protected refs, branches used by open PRs, and unrelated SHAs", () => {
  const branches = [
    { name: "main", protected: true, commit: { sha: "same-sha" } },
    { name: "feat/keep-open", protected: false, commit: { sha: "same-sha" } },
    { name: "feat/protected", protected: true, commit: { sha: "same-sha" } },
    { name: "feat/unique", protected: false, commit: { sha: "unique-sha" } },
  ];
  const selected = selectExactDuplicateBranches({
    branches,
    openPullRequests: [{ head: { ref: "feat/keep-open", repo: { full_name: repository } } }],
    repository,
  });
  assert.deepEqual(selected, []);
});


test("cleanup deletes every non-protected branch at a merged PR head SHA", () => {
  const merged = mergedPull({
    head: { ref: "feat/completed", sha: "same-sha", repo: { full_name: repository } },
  });
  const selected = selectExactDuplicateBranches({
    pullRequests: [merged],
    branches: [
      { name: "feat/completed", protected: false, commit: { sha: "same-sha" } },
      { name: "feat/legacy-alias", protected: false, commit: { sha: "same-sha" } },
    ],
    repository,
  });
  assert.deepEqual(selected.map((item) => item.ref), ["feat/completed", "feat/legacy-alias"]);
  assert.ok(selected.every((item) => item.canonicalRef === null));
});


test("cleanup removes an explicitly superseded closed PR branch only at its reviewed SHA", () => {
  const superseded = {
    number: 436,
    state: "closed",
    merged_at: null,
    base: { ref: "main" },
    head: {
      ref: "fix/observability-d1-indexer-heartbeat-20261227",
      sha: "759074a97948788be4a234a623528b57c3368edc29d7905eaba0bb4849406bce",
      repo: { full_name: repository },
    },
  };
  const selected = selectExplicitlySupersededBranches({
    pullRequests: [superseded],
    branches: [{
      name: superseded.head.ref,
      protected: false,
      commit: { sha: superseded.head.sha },
    }],
    repository,
    approved: [{
      ref: superseded.head.ref,
      expectedSha: superseded.head.sha,
      pullNumber: 436,
      reason: "superseded by main",
    }],
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].ref, superseded.head.ref);
  assert.equal(selected[0].expectedSha, superseded.head.sha);
});

test("explicit supersession never removes a moved, open, protected, merged or unapproved branch", () => {
  const ref = "fix/observability-d1-indexer-heartbeat-20261227";
  const sha = "759074a97948788be4a234a623528b57c3368edc29d7905eaba0bb4849406bce";
  const pull = {
    number: 436, state: "closed", merged_at: null,
    base: { ref: "main" }, head: { ref, sha, repo: { full_name: repository } },
  };
  const approved = [{ ref, expectedSha: sha, pullNumber: 436, reason: "covered" }];
  const branches = [{ name: ref, protected: false, commit: { sha } }];

  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [pull], branches: [ { ...branches[0], commit: { sha: "advanced" } } ],
    repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [{ ...pull, state: "open" }], branches, repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [{ ...pull, merged_at: "2026-12-27T20:05:03Z" }], branches, repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [pull], openPullRequests: [{ head: { ref, repo: { full_name: repository } } }],
    branches, repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [pull], branches: [{ ...branches[0], protected: true }], repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [pull], branches, repository, approved: [],
  }), []);
});


test("cleanup removes only explicitly reviewed no-PR feature branches at their exact recorded SHA", () => {
  const selected = selectExplicitlySupersededBranches({
    pullRequests: [],
    branches: [
      { name: "feat/complete-africa-world-map", protected: false, commit: { sha: "africa-sha" } },
    ],
    repository,
    approved: [{
      ref: "feat/complete-africa-world-map",
      expectedSha: "africa-sha",
      pullNumber: null,
      reason: "All unique files verified on main",
    }],
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].expectedSha, "africa-sha");
  assert.equal(selected[0].pullNumber, null);
});

test("no-PR allowlist entries are retained when any PR still refers to the branch", () => {
  const ref = "feat/complete-africa-world-map";
  const sha = "africa-sha";
  const approved = [{ ref, expectedSha: sha, pullNumber: null, reason: "reviewed" }];
  const branches = [{ name: ref, protected: false, commit: { sha } }];
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [{
      number: 500, state: "closed", merged_at: null, base: { ref: "main" },
      head: { ref, sha, repo: { full_name: repository } },
    }],
    branches, repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [],
    openPullRequests: [{ head: { ref, repo: { full_name: repository } } }],
    branches, repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [], branches: [{ ...branches[0], protected: true }],
    repository, approved,
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [], branches: [{ ...branches[0], commit: { sha: "moved" } }],
    repository, approved,
  }), []);
});


test("approved superseded entries are pinned to the reviewed closed PR number and exact SHA", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../scripts/cleanup-merged-pr-branches.mjs", import.meta.url), "utf8");
  const approved = [
    ["feat/abu-saiden-local-4d-context-20261219", "5faed7b069940ea33b7bb61d44cece2575e3b9e414e82bbfbd1452361fd4aaf8", 358],
    ["feat/agent-activity-flow-graph-20261213", "f1429ab9ad8bcba502e8608acd36c9f1619d93a70aa68a0ce5ed98b0ece762c9", 259],
    ["feat/deterministic-ai-analysis-fallback", "e9abb9e08a21a3e0c7e1d515927475a74a0064fb6db12b47878ddde4312af37e", 130],
    ["feat/deterministic-analysis-fallback-rebased", "0740f799c989d4ab2c01d24c45daaf122e0fc86fe60afa9e7e4a1c3d410bfcea", 141],
    ["feat/geospatial-crosscheck-and-agent-ops", "82da1f11fb94a4d137d64f8964826d05efb3135160f9ec3c7909ec12a0a2c9ae", 13],
    ["feat/actionable-link-roadmap-pfo-workplan", "9e20932766b78e38c8f85fe91f76a3edd61485616c2f9735c04ef06ae2b72ae9", 192],
    ["feat/cisa-indicator-driven-defense-drafts", "e34e51d56130c5a4e46835f67172cb869c41d885ddb8c08772c07db36f4090ca", 194],
  ];
  for (const [ref, sha, number] of approved) {
    assert.ok(source.includes(`ref: "${ref}"`), ref);
    assert.ok(source.includes(`expectedSha: "${sha}"`), ref);
    if (number === null) {
      assert.ok(source.includes(`pullNumber: null`) && source.includes(`reviewedClosedPullNumber: 192`), ref);
    } else {
      assert.ok(source.includes(`pullNumber: ${number}`), ref);
    }
  }
});


test("closed unmerged PFO roadmap allowlist is pinned to PR 192, exact head, and no-open-PR safety", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../scripts/cleanup-merged-pr-branches.mjs", import.meta.url), "utf8");
  assert.match(source, /ref: "feat\/actionable-link-roadmap-pfo-workplan"/);
  assert.match(source, /expectedSha: "9e20932766b78e38c8f85fe91f76a3edd61485616c2f9735c04ef06ae2b72ae9"/);
  assert.match(source, /pullNumber: 192/);
  assert.match(source, /entry\.pullNumber/);
  assert.match(source, /closedByNumber/);
  const ref = "feat/actionable-link-roadmap-pfo-workplan";
  const sha = "9e20932766b78e38c8f85fe91f76a3edd61485616c2f9735c04ef06ae2b72ae9";
  const selected = selectExplicitlySupersededBranches({
    pullRequests: [],
    branches: [{ name: ref, protected: false, commit: { sha } }],
    repository,
    approved: [{ ref, expectedSha: sha, pullNumber: null, reason: "reviewed PR #192" }],
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].expectedSha, sha);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [],
    openPullRequests: [{ head: { ref, repo: { full_name: repository } } }],
    branches: [{ name: ref, protected: false, commit: { sha } }],
    repository,
    approved: [{ ref, expectedSha: sha, pullNumber: null, reason: "reviewed PR #192" }],
  }), []);
});


test("PFO PR 192 is selectable only with its directly fetched closed-unmerged record", () => {
  const ref = "feat/actionable-link-roadmap-pfo-workplan";
  const sha = "9e20932766b78e38c8f85fe91f76a3edd61485616c2f9735c04ef06ae2b72ae9";
  const entry = { ref, expectedSha: sha, pullNumber: 192, reason: "reviewed PR #192" };
  const branch = { name: ref, protected: false, commit: { sha } };
  const closed = {
    number: 192, state: "closed", merged_at: null, base: { ref: "main" },
    head: { ref, sha, repo: { full_name: repository } },
  };
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [closed], branches: [branch], repository, approved: [entry],
  }).map(x => x.pullNumber), [192]);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [], branches: [branch], repository, approved: [entry],
  }), []);
  assert.deepEqual(selectExplicitlySupersededBranches({
    pullRequests: [{ ...closed, merged_at: "2026-12-27T21:00:00Z" }],
    branches: [branch], repository, approved: [entry],
  }), []);
});


test("branch cleanup treats GitHub HTTP 422 as a safely retained ref", () => {
  assert.equal(classifyBranchDeleteResponse({ status: 204, ok: true }), "deleted");
  assert.equal(classifyBranchDeleteResponse({ status: 404, ok: false }), "already-absent");
  assert.equal(classifyBranchDeleteResponse({ status: 422, ok: false }), "rejected");
  assert.equal(classifyBranchDeleteResponse({ status: 403, ok: false }), "error");
  assert.equal(classifyBranchDeleteResponse({ status: 500, ok: false }), "error");
});
