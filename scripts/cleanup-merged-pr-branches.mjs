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
  {
    ref: "feat/complete-africa-world-map",
    expectedSha: "766f5687d195b07dcca677079ea68e7b18b43a7f9f02e55423190dc56b7ce4fc",
    pullNumber: null,
    reason: "The Africa boundary data and tests are byte-identical to main; the map component and locale implementation on main are newer and more complete.",
  },
  {
    ref: "feat/maplibre-africa-integrated",
    expectedSha: "cd20eff5f814e3a4bcf7a3e1bb1fa067ddc659a2cb5119d868ff6e3dc9b957e1",
    pullNumber: null,
    reason: "The old MapLibre canvas, evidence layer and middleware are superseded by the current main implementation with globe projection, vector-boundary fallback, locale fallback and hardened source evidence.",
  },
  {
    ref: "feat/obsidian-offline-encrypted-backup-20261226",
    expectedSha: "aac02f3e07beec71850edf9aa34d828be36c01815acd96150ee15d77299cea79",
    pullNumber: null,
    reason: "The local AES-GCM crypto, type declarations, tests and docs are byte-identical to main; the Mainnet component on main now contains those capabilities plus the private D1 encrypted copy.",
  },
  {
    ref: "feat/obsidian-encrypted-free-d1-cloud-backup-20261227",
    expectedSha: "9c428e562ea7f3fae40b9a2c76c273f9beff44591eb5b66496b110e3aec8a039",
    pullNumber: null,
    reason: "The D1-only encrypted backup route, worker handler, migration, UI and tests have been carried into main; the separate D1 feature remains gated by its deployed schema acceptance.",
  },
  {
    ref: "fix/obsidian-cloud-backup-atomic-limit-and-failover-20261227",
    expectedSha: "88e7cad978aa5fa98fb417e32f762736f706719172ca4d8bc7a45bad25dcbcee",
    pullNumber: null,
    reason: "The atomic D1 storage-ceiling writes, failover proxy, regression tests and Mainnet backup configuration are already present on main.",
  },
  {
    ref: "feat/enable-free-pioneer-vault-cloud-copy-mainnet-20261227",
    expectedSha: "0d66456fdd2026f12c2a3243ba6cf14e50c8bebf6ee703f27271372eccd779f5",
    pullNumber: null,
    reason: "The Mainnet D1 encrypted-copy flag and private D1 route are already present on main; this branch also carries an older public-cache flag state.",
  },
  {
    ref: "feat/obsidian-encrypted-cloud-vault-sync-20261223",
    expectedSha: "c4121d635bc7df937290f45f87e26fcd80a2d0f353a63aaefef4554655b5874d",
    pullNumber: 417,
    reason: "The unique direct cloud restore/delete controls are being ported to the canonical private D1 route in PR #446; retain the D1 backend instead of adding a second Supabase storage plane.",
  },
  {
    ref: "feat/abu-saiden-local-4d-context-20261219",
    expectedSha: "5faed7b069940ea33b7bb61d44cece2575e3b9e414e82bbfbd1452361fd4aaf8",
    pullNumber: 358,
    reason: "The authenticated local Neural 4D handoff, one-shot UI request, sanitizer, shared limiter checks and regression tests are already present on main.",
  },
  {
    ref: "feat/agent-activity-flow-graph-20261213",
    expectedSha: "f1429ab9ad8bcba502e8608acd36c9f1619d93a70aa68a0ce5ed98b0ece762c9",
    pullNumber: 259,
    reason: "The activity-flow normalizer and tests are identical to main; the main React graph is a newer expanded implementation.",
  },
  {
    ref: "feat/deterministic-ai-analysis-fallback",
    expectedSha: "e9abb9e08a21a3e0c7e1d515927475a74a0064fb6db12b47878ddde4312af37e",
    pullNumber: 130,
    reason: "The deterministic analysis library/tests and the model-fallback path are already present in the current main route.",
  },
  {
    ref: "feat/deterministic-analysis-fallback-rebased",
    expectedSha: "0740f799c989d4ab2c01d24c45daaf122e0fc86fe60afa9e7e4a1c3d410bfcea",
    pullNumber: 141,
    reason: "This rebased duplicate of the deterministic analysis fallback is superseded by the same tested main implementation.",
  },
  {
    ref: "feat/geospatial-crosscheck-and-agent-ops",
    expectedSha: "82da1f11fb94a4d137d64f8964826d05efb3135160f9ec3c7909ec12a0a2c9ae",
    pullNumber: 13,
    reason: "The current main geospatial cross-check includes the older EONET/FIRMS coverage plus GDACS matching, expanded tests and an updated route.",
  },
  {
    ref: "feat/actionable-link-roadmap-pfo-workplan",
    expectedSha: "9e20932766b78e38c8f85fe91f76a3edd61485616c2f9735c04ef06ae2b72ae9",
    pullNumber: 192,
    reason: "PR #192 was directly rechecked after the legacy closed-PR list omitted this old item: its exact head is this SHA, it is closed unmerged, no open PR uses the branch, and its roadmap, deterministic economics/PFO allocator/tests/route are already represented by the newer main implementation.",

  },
  {
    ref: "feat/cisa-indicator-driven-defense-drafts",
    expectedSha: "e34e51d56130c5a4e46835f67172cb869c41d885ddb8c08772c07db36f4090ca",
    pullNumber: 194,
    reason: "The indicator-driven defense logic, tests and documentation are already in main; the main UI contains newer localization and presentation.",
  },
]);

export function classifyBranchDeleteResponse(response) {
  const status = Number(response?.status);
  if (status === 404) return "already-absent";
  if (status === 422) return "rejected";
  if (!response?.ok) return "error";
  return "deleted";
}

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
    const branch = branchByName.get(entry.ref);
    const associatedPullRequests = pullRequests.filter((item) =>
      item?.head?.repo?.full_name === repository &&
      item?.head?.ref === entry.ref
    );
    const hasExplicitPull = Number.isInteger(entry.pullNumber);
    const pull = hasExplicitPull
      ? associatedPullRequests.find((item) => item?.number === entry.pullNumber)
      : null;
    if (
      !branch ||
      entry.ref === defaultBranch ||
      openHeadRefs.has(entry.ref) ||
      branch.protected === true ||
      branch.commit?.sha !== entry.expectedSha ||
      (hasExplicitPull && (
        !pull ||
        pull?.state !== "closed" ||
        Boolean(pull?.merged_at) ||
        pull?.base?.ref !== defaultBranch ||
        pull?.head?.sha !== entry.expectedSha
      )) ||
      (!hasExplicitPull && associatedPullRequests.length > 0)
    ) continue;
    candidates.push({
      ref: entry.ref,
      expectedSha: entry.expectedSha,
      pullNumber: hasExplicitPull ? entry.pullNumber : null,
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
  const deletionResult = classifyBranchDeleteResponse(response);
  if (deletionResult === "error") {
    throw new Error(`GitHub API could not delete branch ${ref} (HTTP ${response.status}).`);
  }
  return deletionResult;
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
  const isClosedPr = EVENT_NAME === "pull_request" && event?.action === "closed" && event?.pull_request?.state === "closed";

  if (!isMainPush && !isClosedPr) {
    console.log("No Mainnet branch cleanup is required for this event.");
    return;
  }

  const [branches, openPullRequests, listedClosedPullRequests] = await Promise.all([
    listAll(`repos/${REPOSITORY}/branches`),
    listAll(`repos/${REPOSITORY}/pulls?state=open`),
    isMainPush
      ? listAll(`repos/${REPOSITORY}/pulls?state=closed`)
      : Promise.resolve([event.pull_request]),
  ]);

  // The closed-PR collection can omit old records. Re-fetch every reviewed
  // PR number directly so allowlisted superseded work remains pinned to the
  // real PR state and exact head instead of falling back to the branch name.
  const reviewedClosedPullRequests = await Promise.all(
    APPROVED_SUPERSEDED_BRANCHES
      .filter((entry) => Number.isInteger(entry.pullNumber))
      .map((entry) => requestJson(`repos/${REPOSITORY}/pulls/${entry.pullNumber}`)),
  );
  const closedByNumber = new Map();
  for (const pull of [...listedClosedPullRequests, ...reviewedClosedPullRequests]) {
    if (Number.isInteger(pull?.number)) closedByNumber.set(pull.number, pull);
  }
  const closedPullRequests = [...closedByNumber.values()];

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
  let skippedRejected = 0;
  const mergedRefs = new Set(candidates.map((candidate) => candidate.ref));
  for (const candidate of candidates) {
    const result = await deleteRef(candidate.ref, candidate.expectedSha);
    if (result === "deleted") deleted += 1;
    else if (result === "already-absent") absent += 1;
    else if (result === "advanced") skippedChanged += 1;
    else if (result === "protected") skippedProtected += 1;
    else if (result === "rejected") skippedRejected += 1;
    console.log(`${result}: ${candidate.ref} (merged PR #${candidate.pullNumber}, exact head SHA verified)`);
  }

  let supersededDeleted = 0;
  if (isMainPush || isClosedPr) {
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
      else if (result === "rejected") skippedRejected += 1;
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
      else if (result === "rejected") skippedRejected += 1;
      else if (result === "already-absent") absent += 1;
      console.log(`${result}: duplicate ref ${duplicate.ref}; retained canonical ${duplicate.canonicalRef} (same SHA ${duplicate.expectedSha})`);
    }
  }

  console.log(`Branch cleanup complete: ${deleted} merged heads deleted, ${supersededDeleted} explicitly superseded branches deleted, ${duplicateDeleted} exact duplicate refs deleted, ${absent} refs already absent, ${skippedChanged} moved branches, ${skippedProtected} protected refs kept and ${skippedRejected} GitHub-rejected refs kept.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Merged-branch cleanup failed.");
    process.exitCode = 1;
  });
}
