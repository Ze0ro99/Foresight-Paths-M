import assert from "node:assert/strict";
import test from "node:test";
import { selectMergedHeadBranches, selectExactDuplicateBranches, selectExplicitlySupersededBranches } from "../scripts/cleanup-merged-pr-branches.mjs";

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
