export const PI_PLATFORM_API_BASE = 'https://api.minepi.com/v2';

const WALLET_ADDRESS_RE = /^G[A-Z2-7]{55}$/;

export class PiAppStudioAuthError extends Error {
  constructor(message, status = 502) { super(message); this.name = 'PiAppStudioAuthError'; this.status = status; }
}

/**
 * Verify a Pi Browser access token against the official Platform API GET /me.
 * The wallet address is trusted only when Pi reports both the wallet_address
 * consent scope and a valid address in this server-side response. Browser SDK
 * user objects are deliberately never used as wallet-identity evidence.
 */
export async function exchangePiAccessToken(accessToken, fetchImpl = fetch) {
  const token = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (!token || token.length > 8192) throw new PiAppStudioAuthError('A valid Pi access token is required.', 400);
  let response;
  try {
    response = await fetchImpl(`${PI_PLATFORM_API_BASE}/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new PiAppStudioAuthError('Pi Platform API is unavailable.', 502);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new PiAppStudioAuthError('Pi Platform API rejected the access token.', response.status === 401 || response.status === 403 ? 401 : 502);
  const uid = payload?.uid;
  const username = payload?.username;
  const hasReportedScopes = Array.isArray(payload?.credentials?.scopes);
  const scopes = hasReportedScopes
    ? payload.credentials.scopes.filter((scope) => typeof scope === 'string')
    : [];
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 256 || typeof username !== 'string' || !username.trim() || username.length > 64) {
    throw new PiAppStudioAuthError('Pi Platform API returned an invalid identity.', 502);
  }

  const walletAddressValue = typeof payload?.wallet_address === 'string'
    ? payload.wallet_address.trim()
    : '';
  const walletAddress = WALLET_ADDRESS_RE.test(walletAddressValue) &&
    (!hasReportedScopes || scopes.includes('wallet_address'))
    ? walletAddressValue
    : null;
  // Pi /v2/me returns consented optional fields only when the requested scope
  // was granted. Some responses omit credentials.scopes, so the server-returned
  // wallet field itself is the consent evidence in that documented case.
  const verifiedScopes = hasReportedScopes
    ? scopes
    : ['username', ...(walletAddress ? ['wallet_address'] : [])];

  return {
    sessionToken: token,
    scopes: verifiedScopes,
    user: {
      uid: uid.trim(),
      username: username.trim(),
      ...(walletAddress ? { wallet_address: walletAddress } : {}),
    },
  };
}
