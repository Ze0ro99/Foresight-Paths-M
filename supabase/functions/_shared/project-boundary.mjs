/**
 * Validate the canonical Supabase URL for a specific deployment.
 * Reject cross-project targets, non-HTTPS origins, URL credentials, custom ports,
 * and path/query/fragment overrides before any privileged request is issued.
 */
export const MAINNET_SUPABASE_HOST = "zbnhrfndkonltgvwsiev.supabase.co";
export const TESTNET_SUPABASE_HOST = "mlrbbnjoczpfmbgewgrm.supabase.co";

export function isExpectedSupabaseProjectUrl(value, expectedHost) {
  if (typeof value !== "string" || typeof expectedHost !== "string" || !expectedHost.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:"
      && url.hostname.toLowerCase() === expectedHost.trim().toLowerCase()
      && !url.username
      && !url.password
      && !url.port
      && url.pathname === "/"
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

/**
 * Resolve the expected project from the explicit Pi runtime mode.
 * Mainnet is the safe default for this repository; explicit Testnet or matched
 * Sandbox flags select the isolated Testnet Supabase project.
 * Contradictory or malformed mode settings fail closed.
 */
export function getExpectedSupabaseProjectHost(env = {}) {
  const serverSandbox = typeof env.PI_SANDBOX_MODE === "string" ? env.PI_SANDBOX_MODE.trim().toLowerCase() : null;
  const clientSandbox = typeof env.NEXT_PUBLIC_PI_SANDBOX_MODE === "string" ? env.NEXT_PUBLIC_PI_SANDBOX_MODE.trim().toLowerCase() : null;
  const validFlags = (value) => value === null || value === "true" || value === "false";
  if (!validFlags(serverSandbox) || !validFlags(clientSandbox)) return null;
  if (serverSandbox !== null && clientSandbox !== null && serverSandbox !== clientSandbox) return null;

  const sandbox = serverSandbox === "true" || clientSandbox === "true";
  const mainnetEnabled = env.PI_MAINNET_APP_ENABLED === "true";
  const networks = [env.PI_NETWORK, env.NEXT_PUBLIC_PI_NETWORK]
    .filter((value) => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());
  if (networks.some((value) => value !== "Pi Network" && value !== "Pi Testnet")) return null;
  if (new Set(networks).size > 1) return null;
  const network = networks[0] ?? null;

  if (mainnetEnabled && (sandbox || network === "Pi Testnet")) return null;
  if (sandbox || network === "Pi Testnet") return TESTNET_SUPABASE_HOST;
  return MAINNET_SUPABASE_HOST;
}

export function isConfiguredSupabaseProjectUrl(value, env = {}) {
  const expectedHost = getExpectedSupabaseProjectHost(env);
  return expectedHost !== null && isExpectedSupabaseProjectUrl(value, expectedHost);
}
