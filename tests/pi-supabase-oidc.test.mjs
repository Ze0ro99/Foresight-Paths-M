import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPublicKey,
  generateKeyPairSync,
  verify as cryptoVerify,
} from 'node:crypto';
import {
  createPiSupabaseJwks,
  createPiSupabaseOidcDiscovery,
  getPiSupabaseOidcIssuer,
  isPiCommunityModerator,
  signPiSupabaseAccessToken,
} from '../lib/pi-supabase-oidc.mjs';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicKey = keys.publicKey;

function decodePart(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}

test('Pi OIDC JWKS exposes one public RS256 key with a stable RFC 7638 thumbprint', () => {
  const first = createPiSupabaseJwks({ privateKey });
  const second = createPiSupabaseJwks({ privateKey });
  assert.equal(first.keys.length, 1);
  assert.equal(first.keys[0].alg, 'RS256');
  assert.equal(first.keys[0].use, 'sig');
  assert.equal(first.keys[0].kid, second.keys[0].kid);
  assert.deepEqual(Object.keys(first.keys[0]).sort(), ['alg', 'e', 'kid', 'kty', 'n', 'use']);
  assert.doesNotMatch(JSON.stringify(first), /"d"|"p"|"q"|"dp"|"dq"|"qi"/);
});

test('Pi Supabase discovery uses the configured HTTPS issuer and matching JWKS route', () => {
  const discovery = createPiSupabaseOidcDiscovery({ issuer: 'https://foresight-paths-mainnet.vercel.app' });
  assert.equal(discovery.issuer, 'https://foresight-paths-mainnet.vercel.app');
  assert.equal(discovery.jwks_uri, 'https://foresight-paths-mainnet.vercel.app/.well-known/jwks.json');
  assert.deepEqual(discovery.id_token_signing_alg_values_supported, ['RS256']);
  assert.ok(discovery.claims_supported.includes('role'));
});

test('Pi Supabase access token binds trusted Pi UID and signed server metadata', () => {
  const token = signPiSupabaseAccessToken({
    identity: { user: { uid: 'pi-user-123', username: 'pioneer' } },
    issuer: 'https://foresight-paths-mainnet.vercel.app',
    privateKey,
    isModerator: false,
    now: 1_800_000_000_000,
  });
  const [headerPart, payloadPart, signaturePart] = token.accessToken.split('.');
  const header = decodePart(headerPart);
  const claims = decodePart(payloadPart);
  const jwk = createPiSupabaseJwks({ privateKey }).keys[0];
  assert.equal(header.alg, 'RS256');
  assert.equal(header.kid, jwk.kid);
  assert.equal(claims.iss, 'https://foresight-paths-mainnet.vercel.app');
  assert.equal(claims.sub, 'pi-user-123');
  assert.equal(claims.role, 'authenticated');
  assert.equal(claims.aud, 'authenticated');
  assert.equal(claims.app_metadata.community_role, 'member');
  assert.equal(claims.user_metadata.username, 'pioneer');
  assert.equal(claims.exp - claims.iat, 300);
  const signingInput = headerPart + '.' + payloadPart;
  assert.equal(
    cryptoVerify('RSA-SHA256', Buffer.from(signingInput), publicKey, Buffer.from(signaturePart, 'base64url')),
    true,
  );
});

test('moderator role is granted only by an exact server-side Pi UID allowlist entry', () => {
  assert.equal(isPiCommunityModerator('pi-mod-123', 'pi-mod-123,pi-mod-456'), true);
  assert.equal(isPiCommunityModerator('pi-mod-123', 'pi-mod-1234'), false);
  assert.equal(isPiCommunityModerator('pi-other-999', 'pi-mod-123,pi-mod-456'), false);
  assert.equal(isPiCommunityModerator('pi-mod-123', ''), false);
});

test('OIDC issuer rejects non-HTTPS origins, paths, credentials and alternate host injection', () => {
  for (const issuer of [
    'http://foresight-paths-mainnet.vercel.app',
    'https://foresight-paths-mainnet.vercel.app/path',
    'https://user:pass@foresight-paths-mainnet.vercel.app',
    'https://foresight-paths-mainnet.vercel.app?x=1',
    'https://foresight-paths-mainnet.vercel.app#fragment',
  ]) {
    assert.throws(() => createPiSupabaseOidcDiscovery({ issuer }));
  }
});

test('Pi token rejects malformed identity, weak keys and excessive lifetimes', () => {
  assert.throws(() => signPiSupabaseAccessToken({
    identity: { user: { uid: 'x', username: 'pioneer' } },
    issuer: 'https://foresight-paths-mainnet.vercel.app',
    privateKey,
  }));
  assert.throws(() => signPiSupabaseAccessToken({
    identity: { user: { uid: 'pi-user-123', username: 'pioneer' } },
    issuer: 'https://foresight-paths-mainnet.vercel.app',
    privateKey: 'not-a-private-key',
  }));
  assert.throws(() => signPiSupabaseAccessToken({
    identity: { user: { uid: 'pi-user-123', username: 'pioneer' } },
    issuer: 'https://foresight-paths-mainnet.vercel.app',
    privateKey,
    ttlSeconds: 3600,
  }));
});

test('configured OIDC issuer overrides the request origin after HTTPS validation', () => {
  assert.equal(
    getPiSupabaseOidcIssuer({
      requestOrigin: 'https://preview.example',
      configuredIssuer: 'https://foresight-paths-mainnet.vercel.app',
    }),
    'https://foresight-paths-mainnet.vercel.app',
  );
  assert.equal(
    getPiSupabaseOidcIssuer({ requestOrigin: 'https://preview.example', configuredIssuer: '' }),
    'https://preview.example',
  );
});
