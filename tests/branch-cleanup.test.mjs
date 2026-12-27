import assert from "node:assert/strict";
import test from "node:test";
import { selectMergedHeadBranches } from "../scripts/cleanup-merged-pr-branches.mjs";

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
