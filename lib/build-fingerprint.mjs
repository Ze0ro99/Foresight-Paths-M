/**
 * Public build fingerprint (phase 27a).
 *
 * Deployment surfaces previously exposed no commit identity at all
 * (/api/version 404, /api/health carried no SHA), so a live surface could
 * not be tied to the exact commit it was built from. This pure helper
 * resolves the build commit from the CI-provided environment variables,
 * in priority order:
 *
 *   1. VERCEL_GIT_COMMIT_SHA   (Vercel builds)
 *   2. WORKERS_CI_COMMIT_SHA   (Cloudflare Workers Builds)
 *   3. GITHUB_SHA              (GitHub Actions)
 *   4. BUILD_SHA               (injected at build time by next.config.ts,
 *                               or set explicitly by an operator)
 *
 * Only a validated hex commit id is accepted, shortened to 12 chars.
 * Anything missing or malformed resolves to 'unknown' — the fingerprint
 * is never guessed, and no other environment value is ever exposed.
 */
export const BUILD_SHA_ENV_KEYS = [
  'VERCEL_GIT_COMMIT_SHA',
  'WORKERS_CI_COMMIT_SHA',
  'GITHUB_SHA',
  'BUILD_SHA',
];

const COMMIT_SHA_PATTERN = /^[0-9a-f]{7,64}$/;

/**
 * @param {Record<string, unknown>} [env]
 * @returns {string} 12-char lowercase commit prefix, or 'unknown'.
 */
export function resolveBuildSha(env = {}) {
  if (!env || typeof env !== 'object') return 'unknown';
  for (const key of BUILD_SHA_ENV_KEYS) {
    const raw = env[key];
    if (typeof raw !== 'string') continue;
    const candidate = raw.trim().toLowerCase();
    if (COMMIT_SHA_PATTERN.test(candidate)) return candidate.slice(0, 12);
  }
  return 'unknown';
}

/**
 * @param {Record<string, unknown>} [env]
 * @returns {{ sha: string }}
 */
export function getBuildFingerprint(env = {}) {
  return { sha: resolveBuildSha(env) };
}
