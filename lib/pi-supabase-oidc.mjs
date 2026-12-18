import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign as cryptoSign,
} from 'node:crypto';

const DEFAULT_TTL_SECONDS = 300;
const MAX_TTL_SECONDS = 600;
const MIN_RSA_BITS = 2048;

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function normalizePrivateKey(value) {
  if (typeof value !== 'string' || value.trim().length < 100) {
    throw new Error('PI_SUPABASE_OIDC_PRIVATE_KEY is not configured.');
  }
  return value.trim().replace(/\\n/g, '\n');
}

function resolveIssuer(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('PI_SUPABASE_OIDC_ISSUER must be a valid HTTPS URL.');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== '/'
  ) {
    throw new Error('PI_SUPABASE_OIDC_ISSUER must be an HTTPS origin without a path, query, or fragment.');
  }
  return parsed.origin;
}

function createKeyMaterial(privateKeyPem) {
  const privateKey = createPrivateKey(normalizePrivateKey(privateKeyPem));
  if (privateKey.asymmetricKeyType !== 'rsa') {
    throw new Error('The Pi Supabase OIDC signing key must be RSA.');
  }
  const modulusLength = privateKey.asymmetricKeyDetails?.modulusLength ?? 0;
  if (modulusLength < MIN_RSA_BITS) {
    throw new Error('The Pi Supabase OIDC RSA key must be at least ' + MIN_RSA_BITS + ' bits.');
  }

  const publicKey = createPublicKey(privateKey);
  const exported = publicKey.export({ format: 'jwk' });
  if (
    exported.kty !== 'RSA' ||
    typeof exported.n !== 'string' ||
    typeof exported.e !== 'string'
  ) {
    throw new Error('Unable to derive the public RSA JWK.');
  }

  const thumbprintInput = JSON.stringify({
    e: exported.e,
    kty: 'RSA',
    n: exported.n,
  });
  const kid = createHash('sha256')
    .update(thumbprintInput, 'utf8')
    .digest('base64url');

  const jwk = {
    kty: 'RSA',
    n: exported.n,
    e: exported.e,
    use: 'sig',
    alg: 'RS256',
    kid,
  };

  return { privateKey, jwk, kid };
}

export function createPiSupabaseOidcDiscovery({ issuer }) {
  const normalizedIssuer = resolveIssuer(issuer);
  return {
    issuer: normalizedIssuer,
    jwks_uri: normalizedIssuer + '/.well-known/jwks.json',
    subject_types_supported: ['public'],
    response_types_supported: ['id_token'],
    id_token_signing_alg_values_supported: ['RS256'],
    claims_supported: [
      'iss',
      'sub',
      'aud',
      'exp',
      'iat',
      'nbf',
      'jti',
      'role',
      'app_metadata',
      'user_metadata',
    ],
  };
}

export function createPiSupabaseJwks({ privateKey }) {
  const { jwk } = createKeyMaterial(privateKey);
  return { keys: [jwk] };
}

export function signPiSupabaseAccessToken({
  identity,
  issuer,
  privateKey,
  isModerator = false,
  now = Date.now(),
  ttlSeconds = DEFAULT_TTL_SECONDS,
}) {
  const uid = identity?.user?.uid;
  const username = identity?.user?.username;
  if (typeof uid !== 'string' || uid.trim().length < 3 || uid.length > 256) {
    throw new Error('A verified Pi UID is required.');
  }
  if (typeof username !== 'string' || username.trim().length < 1 || username.length > 64) {
    throw new Error('A verified Pi username is required.');
  }
  if (
    !Number.isInteger(ttlSeconds) ||
    ttlSeconds < 60 ||
    ttlSeconds > MAX_TTL_SECONDS
  ) {
    throw new Error('Pi Supabase token lifetime must be between 60 and ' + MAX_TTL_SECONDS + ' seconds.');
  }

  const normalizedIssuer = resolveIssuer(issuer);
  const { privateKey: signingKey, kid } = createKeyMaterial(privateKey);
  const issuedAt = Math.floor(now / 1000);
  const header = encodeJson({ alg: 'RS256', kid, typ: 'JWT' });
  const claims = encodeJson({
    iss: normalizedIssuer,
    sub: uid.trim(),
    aud: 'authenticated',
    role: 'authenticated',
    iat: issuedAt,
    nbf: issuedAt - 2,
    exp: issuedAt + ttlSeconds,
    jti: randomUUID(),
    app_metadata: {
      community_role: isModerator ? 'moderator' : 'member',
    },
    user_metadata: {
      username: username.trim(),
      identity_provider: 'pi-network',
    },
  });
  const signingInput = header + '.' + claims;
  const signature = cryptoSign('RSA-SHA256', Buffer.from(signingInput), signingKey)
    .toString('base64url');

  return {
    accessToken: signingInput + '.' + signature,
    expiresAt: issuedAt + ttlSeconds,
    issuer: normalizedIssuer,
    subject: uid.trim(),
    communityRole: isModerator ? 'moderator' : 'member',
  };
}

export function isPiCommunityModerator(uid, allowlist = '') {
  if (typeof uid !== 'string' || typeof allowlist !== 'string') return false;
  return allowlist
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .includes(uid);
}

export function getPiSupabaseOidcIssuer({
  requestOrigin,
  configuredIssuer,
}) {
  return resolveIssuer(
    typeof configuredIssuer === 'string' && configuredIssuer.trim()
      ? configuredIssuer.trim()
      : requestOrigin,
  );
}
