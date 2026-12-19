export const MAINNET_SUPABASE_PROJECT_REF = 'zbnhrfndkonltgvwsiev';
export const MAINNET_SUPABASE_URL = `https://${MAINNET_SUPABASE_PROJECT_REF}.supabase.co`;

/**
 * Accept only the canonical Mainnet Supabase project URL.
 * Credentials, alternate ports, paths, queries, fragments, custom hosts and
 * the dedicated Testnet project are rejected before any request is made.
 */
export function isMainnetSupabaseUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === `${MAINNET_SUPABASE_PROJECT_REF}.supabase.co`
      && !url.username
      && !url.password
      && !url.port
      && url.pathname.replaceAll('/', '') === ''
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}
