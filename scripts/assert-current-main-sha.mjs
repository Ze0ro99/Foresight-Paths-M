import { pathToFileURL } from "node:url";

const DEFAULT_API_BASE = "https://api.github.com";

export async function assertCurrentMainSha({
  repository,
  expectedSha,
  token,
  fetchImpl = globalThis.fetch,
  apiBase = DEFAULT_API_BASE,
}) {
  if (typeof repository !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
    throw new Error("GITHUB_REPOSITORY must be supplied as owner/name.");
  }
  if (typeof expectedSha !== "string" || !/^[0-9a-f]{64}$/i.test(expectedSha)) {
    throw new Error("TARGET_SHA must be an exact 64-character SHA-256 commit.");
  }
  if (typeof token !== "string" || token.trim().length === 0) {
    throw new Error("GH_TOKEN is required to revalidate the current main commit.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("A Fetch-compatible implementation is required.");
  }

  const base = String(apiBase || DEFAULT_API_BASE).replace(/\/+$/, "");
  const response = await fetchImpl(
    base + "/repos/" + repository + "/commits/main",
    {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    },
  );

  if (!response?.ok) {
    throw new Error(
      "Unable to verify the current main commit (GitHub HTTP " +
      String(response?.status ?? "unknown") +
      "); Production promotion is blocked.",
    );
  }

  const payload = await response.json();
  const currentSha = String(payload?.sha ?? "");
  if (!/^[0-9a-f]{64}$/i.test(currentSha)) {
    throw new Error("GitHub returned an invalid current main SHA; Production promotion is blocked.");
  }
  if (currentSha.toLowerCase() !== expectedSha.toLowerCase()) {
    throw new Error(
      "Stale deployment candidate " + expectedSha +
      "; main now points to " + currentSha +
      ". Production promotion is blocked.",
    );
  }

  return currentSha;
}

async function main() {
  try {
    const sha = await assertCurrentMainSha({
      repository: process.env.GITHUB_REPOSITORY,
      expectedSha: process.env.TARGET_SHA,
      token: process.env.GH_TOKEN,
      apiBase: process.env.GITHUB_API_URL || DEFAULT_API_BASE,
    });
    process.stdout.write("Current main SHA revalidated immediately before Production promotion: " + sha + "\n");
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : "Current-main SHA validation failed.") + "\n");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
