/**
 * Validate the canonical Supabase URL for a specific deployment.
 * Reject cross-project targets, non-HTTPS origins, URL credentials, custom ports,
 * and path/query/fragment overrides before any privileged request is issued.
 */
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
