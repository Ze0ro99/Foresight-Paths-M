import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyPiOAuthAccessToken, PI_OAUTH_ME_URL } from '../lib/pi-oauth-auth.mjs';

test('verifies OAuth access tokens against Pi /v2/me and trusts only the response identity', async () => {
  let captured;
  const identity = await verifyPiOAuthAccessToken('oauth-access-token', async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify({ uid: 'verified-uid', username: 'verified-user', credentials: { scopes: ['username'] } }), { status: 200 });
  });
  assert.equal(captured.url, PI_OAUTH_ME_URL);
  assert.equal(captured.init.method, 'GET');
  assert.equal(captured.init.headers.Authorization, 'Bearer oauth-access-token');
  assert.deepEqual(identity.user, { uid: 'verified-uid', username: 'verified-user' });
  assert.equal(identity.sessionToken, 'oauth-access-token');
  assert.deepEqual(identity.scopes, ['username']);
});

test('returns a wallet address only when the verified OAuth response includes wallet consent', async () => {
  const walletAddress = 'G' + 'B'.repeat(55);
  const identity = await verifyPiOAuthAccessToken('oauth-access-token', async () => new Response(JSON.stringify({
    uid: 'verified-uid',
    username: 'verified-user',
    wallet_address: walletAddress,
    credentials: { scopes: ['username', 'wallet_address'] },
  }), { status: 200 }));

  assert.equal(identity.user.wallet_address, walletAddress);
  assert.ok(identity.scopes.includes('wallet_address'));
});

test('rejects wallet addresses not accompanied by the wallet_address scope', async () => {
  const identity = await verifyPiOAuthAccessToken('oauth-access-token', async () => new Response(JSON.stringify({
    uid: 'verified-uid',
    username: 'verified-user',
    wallet_address: 'G' + 'B'.repeat(55),
    credentials: { scopes: ['username'] },
  }), { status: 200 }));

  assert.equal(Object.hasOwn(identity.user, 'wallet_address'), false);
});

test('rejects empty tokens before making a request', async () => {
  let called = false;
  await assert.rejects(verifyPiOAuthAccessToken(' ', async () => { called = true; }), /valid Pi OAuth access token/);
  assert.equal(called, false);
});

test('rejects invalid token and malformed identity responses', async () => {
  await assert.rejects(verifyPiOAuthAccessToken('token', async () => new Response('{}', { status: 401 })), /rejected/);
  await assert.rejects(verifyPiOAuthAccessToken('token', async () => new Response(JSON.stringify({ uid: 'uid', username: '' }), { status: 200 })), /invalid identity/);
});


test('accepts the verified wallet field from Pi /me when optional scope metadata is omitted', async () => {
  const walletAddress = 'G' + 'B'.repeat(55);
  const identity = await verifyPiOAuthAccessToken('oauth-access-token', async () => new Response(JSON.stringify({
    uid: 'verified-uid',
    username: 'verified-user',
    wallet_address: walletAddress,
  }), { status: 200 }));
  assert.equal(identity.user.wallet_address, walletAddress);
  assert.ok(identity.scopes.includes('wallet_address'));
});
