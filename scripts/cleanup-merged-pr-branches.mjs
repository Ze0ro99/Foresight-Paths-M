#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const API_BASE = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
const TOKEN = process.env.GITHUB_TOKEN;
const REPOSITORY = process.env.GITHUB_REPOSITORY;
const EVENT_NAME = process.env.GITHUB_EVENT_NAME;
const EVENT_PATH = process.env.GITHUB_EVENT_PATH;
const DEFAULT_BRANCH = process.env.DEFAULT_BRANCH || "main";
const MAX_PAGES = 20;
const APPROVED_SUPERSEDED_BRANCHES = Object.freeze([
  {
    ref: "fix/observability-d1-indexer-heartbeat-20261227",
    expectedSha: "759074a97948788be4a234a623528b57c3368edc29d7905eaba0bb4849406bce",
    pullNumber: 436,
    reason: "All five PR #436 code paths and regression tests are present on main through PR #443 and PR #444.",
  },
]);

export function selectMergedHeadBranches({ pullRequests, openPullRequests = [], branches, repository, defaultBranch = "main" }) {
  const branchByName = new Map(branches.map((branch) => [branch.name, branch]));
  const openHeadRefs = new Set(
    openPullRequests
      .filter((pull) => pull?.head?.repo?.full_name === repository)
      .map((pull) => pull?.head?.ref)
      .filter((ref) => typeof ref === "string" && ref.length > 0),
  );
  const candidates = new Map();

  for (const pull of pullRequests) {
    const ref = pull?.head?.ref;
    const headSha = pull?.head?.sha;
    const branch = branchByName.get(ref);

    if (
      !pull?.merged_at ||
      pull?.base?.ref !== defaultBranch ||
      pull?.head?.repo?.full_name !== repository ||
      typeof ref !== "string" ||
      ref.length === 0 ||
      ref === defaultBranch ||
      typeof headSha !== "string" ||
      !branch ||
      branch.protected === true ||
      branch.commit?.sha !== headSha ||
      openHeadRefs.has(ref)
    ) continue;

    candidates.set(ref, { ref, expectedSha: headSha, pullNumber: pull.number });
  }

  return [...candidates.values()].sort((a, b) => a.ref.localeCompare(b.ref));
}


export function selectExactDuplicateBranches({ branches, pullRequests = [], openPullRequests = [], repository, defaultBranch = "main" }) {
  const openHeadRefs = new Set(
    openPullRequests
      .filter((pull) => pull?.head?.repo?.full_name === repository)
      .map((pull) => pull?.head?.ref)
      .filter((ref) => typeof ref === "string" && ref.length > 0),
  );
  const mergedHeadShas = new Set(
    pullRequests
      .filter((pull) =>
        Boolean(pull?.merged_at) &&
        pull?.base?.ref === defaultBranch &&
        pull?.head?.repo?.full_name === repository &&
        typeof pull?.head?.sha === "string"
      )
      .map((pull) => pull.head.sha),
  );
  const bySha = new Map();
  for (const branch of branches) {
    const sha = branch?.commit?.sha;
    if (typeof sha !== "string" || !sha) continue;
    const group = bySha.get(sha) || [];
    group.push(branch);
    bySha.set(sha, group);
  }

  const duplicates = [];
  for (const [sha, group] of bySha.entries()) {
    const ordered = group
      .filter((branch) => typeof branch?.name === "string" && branch.name !== defaultBranch)
      .sort((left, right) => left.name.localeCompare(right.name));
    const shaWasMerged = mergedHeadShas.has(sha);

    if (!shaWasMerged) {
      if (group.length < 2) continue;
      if (ordered.length < 2 && !group.some((branch) => branch.name === defaultBranch)) continue;
    }

    const canonical = group.some((branch) => branch.name === defaultBranch)
      ? defaultBranch
      : ordered[0]?.name;
    for (const branch of ordered) {
      if (
        (!shaWasMerged && branch.name === canonical) ||
        branch.protected === true ||
        openHeadRefs.has(branch.name)
      ) continue;
      duplicates.push({
        ref: branch.name,
        expectedSha: branch.commit.sha,
        canonicalRef: shaWasMerged ? null : canonical,
      });
    }
  }

  return duplicates.sort((a, b) => a.ref.localeCompare(b.ref));
}


export function selectExplicitlySupersededBranches({
  pullRequests,
  openPullRequests = [],
  branches,
  repository,
  defaultBranch = "main",
  approved = [],
}) {
  const openHeadRefs = new Set(
    openPullRequests
      .filter((pull) => pull?.head?.repo?.full_name === repository)
      .map((pull) => pull?.head?.ref)
      .filter((ref) => typeof ref === "string" && ref.length > 0),
  );
  const branchByName = new Map(branches.map((branch) => [branch.name, branch]));
  const candidates = [];
  for (const entry of approved) {
    const pull = pullRequests.find((item) => item?.number === entry.pullNumber);
    const branch = branchByName.get(entry.ref);
    if (
      !pull ||
      pull?.state !== "closed" ||
      pull?.merged_at ||
      pull?.base?.ref !== defaultBranch ||
      pull?.head?.repo?.full_name !== repository ||
      pull?.head?.ref !== entry.ref ||
      pull?.head?.sha !== entry.expectedSha ||
      openHeadRefs.has(entry.ref) ||
      !branch ||
      branch.protected === true ||
      branch.commit?.sha !== entry.expectedSha
    ) continue;
    candidates.push({
      ref: entry.ref,
      expectedSha: entry.expectedSha,
      pullNumber: entry.pullNumber,
      reason: entry.reason,
    });
  }
  return candidates;
}

function requireEnvironment() {
  if (!TOKEN || !REPOSITORY || !EVENT_NAME || !EVENT_PATH) {
    throw new Error("Missing required GitHub Actions environment configuration.");
  }
}

async function requestJson(path) {
  const response = await fetch(`${API_BASE}/${path.replace(/^\/+/, "")}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`GitHub API GET failed with HTTP ${response.status} for ${path.split("?")[0]}.`);
  return await response.json();
}

async function deleteRef(ref, expectedSha) {
  const branchPath = `repos/${REPOSITORY}/branches/${encodeURIComponent(ref)}`;
  const branchResponse = await fetch(`${API_BASE}/${branchPath}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });
  if (branchResponse.status === 404) return "already-absent";
  if (!branchResponse.ok) throw new Error(`GitHub API could not recheck branch ${ref} (HTTP ${branchResponse.status}).`);
  const currentBranch = await branchResponse.json();
  if (currentBranch?.protected === true) return "protected";
  if (currentBranch?.commit?.sha !== expectedSha) return "advanced";

  const path = `repos/${REPOSITORY}/git/refs/heads/${ref}`;
  const response = await fetch(`${API_BASE}/${path}`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (response.status === 404) return "already-absent";
  if (!response.ok) throw new Error(`GitHub API could not delete branch ${ref} (HTTP ${response.status}).`);
  return "deleted";
}

async function listAll(path) {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const batch = await requestJson(`${path}${separator}per_page=100&page=${page}`);
    if (!Array.isArray(batch)) throw new Error(`GitHub API returned an invalid collection for ${path.split("?")[0]}.`);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
  throw new Error(`GitHub API pagination exceeded ${MAX_PAGES} pages for ${path.split("?")[0]}.`);
}

async function main() {
  requireEnvironment();
  const event = JSON.parse(await readFile(EVENT_PATH, "utf8"));
  const isMainPush = EVENT_NAME === "push" && event?.ref === `refs/heads/${DEFAULT_BRANCH}`;
  const isMergedPrClose = EVENT_NAME === "pull_request" && event?.action === "closed" && event?.pull_request?.merged === true;

  if (!isMainPush && !isMergedPrClose) {
    console.log("No merged-main branch cleanup is required for this event.");
    return;
  }

  const [branches, openPullRequests, closedPullRequests] = await Promise.all([
    listAll(`repos/${REPOSITORY}/branches`),
    listAll(`repos/${REPOSITORY}/pulls?state=open`),
    isMainPush
      ? listAll(`repos/${REPOSITORY}/pulls?state=closed`)
      : Promise.resolve([event.pull_request]),
  ]);

  const candidates = selectMergedHeadBranches({
    pullRequests: closedPullRequests,
    openPullRequests,
    branches,
    repository: REPOSITORY,
    defaultBranch: DEFAULT_BRANCH,
  });

  let deleted = 0;
  let absent = 0;
  let skippedChanged = 0;
  let skippedProtected = 0;
  const mergedRefs = new Set(candidates.map((candidate) => candidate.ref));
  for (const candidate of candidates) {
    const result = await deleteRef(candidate.ref, candidate.expectedSha);
    if (result === "deleted") deleted += 1;
    else if (result === "already-absent") absent += 1;
    else if (result === "advanced") skippedChanged += 1;
    else if (result === "protected") skippedProtected += 1;
    console.log(`${result}: ${candidate.ref} (merged PR #${candidate.pullNumber}, exact head SHA verified)`);
  }

  let supersededDeleted = 0;
  if (isMainPush) {
    const superseded = selectExplicitlySupersededBranches({
      pullRequests: closedPullRequests,
      openPullRequests,
      branches,
      repository: REPOSITORY,
      defaultBranch: DEFAULT_BRANCH,
      approved: APPROVED_SUPERSEDED_BRANCHES,
    });
    for (const candidate of superseded) {
      const result = await deleteRef(candidate.ref, candidate.expectedSha);
      if (result === "deleted") supersededDeleted += 1;
      else if (result === "advanced") skippedChanged += 1;
      else if (result === "protected") skippedProtected += 1;
      else if (result === "already-absent") absent += 1;
      console.log(`${result}: explicitly superseded ${candidate.ref} (PR #${candidate.pullNumber}; ${candidate.reason})`);
    }
  }

  let duplicateDeleted = 0;
  if (isMainPush) {
    const removedRefs = new Set([...mergedRefs, ...APPROVED_SUPERSEDED_BRANCHES.map((entry) => entry.ref)]);
    const remainingBranches = branches.filter((branch) => !removedRefs.has(branch.name));
    const duplicates = selectExactDuplicateBranches({
      branches: remainingBranches,
      pullRequests: closedPullRequests,
      openPullRequests,
      repository: REPOSITORY,
      defaultBranch: DEFAULT_BRANCH,
    });
    for (const duplicate of duplicates) {
      const result = await deleteRef(duplicate.ref, duplicate.expectedSha);
      if (result === "deleted") duplicateDeleted += 1;
      else if (result === "advanced") skippedChanged += 1;
      else if (result === "protected") skippedProtected += 1;
      else if (result === "already-absent") absent += 1;
      console.log(`${result}: duplicate ref ${duplicate.ref}; retained canonical ${duplicate.canonicalRef} (same SHA ${duplicate.expectedSha})`);
    }
  }

  console.log(`Branch cleanup complete: ${deleted} merged heads deleted, ${supersededDeleted} explicitly superseded branches deleted, ${duplicateDeleted} exact duplicate refs deleted, ${absent} refs already absent, ${skippedChanged} moved branches and ${skippedProtected} protected refs kept.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Merged-branch cleanup failed.");
    process.exitCode = 1;
  });
}
