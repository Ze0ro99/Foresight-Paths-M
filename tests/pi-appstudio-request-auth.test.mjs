import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PI_APP_SESSION_COOKIE,
  PI_OAUTH_SESSION_COOKIE,
  readPiAppStudioSessionCookies,
  sealPiAppStudioSession,
} from '../lib/pi-appstudio-session.mjs';
import { getPiRequestIdentity } from '../lib/pi-appstudio-request-auth.mjs';

const secret = 'test-only-unified-pi-session-secret-long-enough-for-aes';

function requestWithCookies(cookies, { origin = 'https://foresight.example', authorization = '', method = 'GET' } = {}) {
  return {
    url: 'https://foresight.example/api/test',
    method,
    headers: new Headers({
      ...(origin ? { origin } : {}),
      ...(authorization ? { authorization } : {}),
    }),
    cookies: {
      get(name) {
        return cookies[name] ? { value: cookies[name] } : undefined;
      },
    },
  };
}

function encryptedSession(uid, username, token, now = Date.now()) {
  return sealPiAppStudioSession({
    sessionToken: token,
    user: { uid, username },
  }, secret, now);
}

test('unified session reader prefers the application cookie', () => {
  const now = 1_800_000_000_000;
  const app = encryptedSession('main-uid', 'main-user', 'main-session-token', now);
  const oauth = encryptedSession('oauth-uid', 'oauth-user', 'oauth-session-token', now);
  const result = readPiAppStudioSessionCookies(app, oauth, secret, now + 1000);
  assert.equal(result.source, 'app');
  assert.equal(result.session.uid, 'main-uid');
  assert.equal(result.session.sessionToken, 'main-session-token');
});

test('unified session reader migrates a valid legacy OAuth cookie', () => {
  const now = 1_800_000_000_000;
  const oauth = encryptedSession('oauth-uid', 'oauth-user', 'oauth-session-token', now);
  const result = readPiAppStudioSessionCookies('', oauth, secret, now + 1000);
  assert.equal(result.source, 'legacy_oauth');
  assert.equal(result.session.uid, 'oauth-uid');
  assert.equal(result.encryptedCookie, oauth);
});

test('request identity resolves a Pi cookie and checks its stored UID against Pi Platform', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  let capturedAuthorization = '';
  globalThis.fetch = async (_url, init) => {
    capturedAuthorization = init.headers.Authorization;
    return new Response(JSON.stringify({
      uid: 'pioneer-123',
      username: 'pioneer',
      credentials: { scopes: ['username'] },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('pioneer-123', 'pioneer', 'valid-pi-access-token');
  const request = requestWithCookies({ [PI_APP_SESSION_COOKIE]: cookie });
  const identity = await getPiRequestIdentity(request);
  assert.equal(identity.user.uid, 'pioneer-123');
  assert.equal(identity.user.username, 'pioneer');
  assert.deepEqual(identity.scopes, ['username']);
  assert.equal(identity.source, 'app');
  assert.equal(capturedAuthorization, 'Bearer valid-pi-access-token');
});

test('request identity reads the same encrypted app cookie from a standard Fetch Request', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  globalThis.fetch = async () => new Response(JSON.stringify({
    uid: 'standard-request-uid',
    username: 'standard-user',
    credentials: { scopes: ['username'] },
  }), { status: 200 });
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('standard-request-uid', 'standard-user', 'valid-standard-request-token');
  const request = new Request('https://foresight.example/api/test', {
    method: 'GET',
    headers: {
      origin: 'https://foresight.example',
      cookie: PI_APP_SESSION_COOKIE + '=' + encodeURIComponent(cookie),
    },
  });
  const identity = await getPiRequestIdentity(request);
  assert.equal(identity.user.uid, 'standard-request-uid');
  assert.equal(identity.source, 'app');
});

test('request identity accepts legacy OAuth cookie during migration', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  globalThis.fetch = async () => new Response(JSON.stringify({
    uid: 'oauth-123', username: 'oauth-user', credentials: { scopes: ['username'] },
  }), { status: 200 });
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('oauth-123', 'oauth-user', 'valid-oauth-access-token');
  const identity = await getPiRequestIdentity(requestWithCookies({ [PI_OAUTH_SESSION_COOKIE]: cookie }));
  assert.equal(identity.user.uid, 'oauth-123');
  assert.equal(identity.source, 'legacy_oauth');
});

test('request identity rejects a cross-origin cookie request before calling Pi Platform', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('pioneer-123', 'pioneer', 'valid-pi-access-token');
  const request = requestWithCookies({ [PI_APP_SESSION_COOKIE]: cookie }, { origin: 'https://attacker.example' });
  assert.equal(await getPiRequestIdentity(request), null);
  assert.equal(called, false);
});

test('request identity requires a same-origin Origin on cookie-authenticated writes', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('pioneer-123', 'pioneer', 'valid-pi-access-token');
  const request = requestWithCookies({ [PI_APP_SESSION_COOKIE]: cookie }, { origin: '', method: 'POST' });
  assert.equal(await getPiRequestIdentity(request), null);
  assert.equal(called, false);
});

test('request identity rejects UID changes between encrypted session and Pi Platform', async (t) => {
  const previousSecret = process.env.PI_APP_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.PI_APP_SESSION_SECRET = secret;
  globalThis.fetch = async () => new Response(JSON.stringify({
    uid: 'different-uid', username: 'pioneer', credentials: { scopes: ['username'] },
  }), { status: 200 });
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.PI_APP_SESSION_SECRET;
    else process.env.PI_APP_SESSION_SECRET = previousSecret;
  });

  const cookie = encryptedSession('pioneer-123', 'pioneer', 'valid-pi-access-token');
  assert.equal(await getPiRequestIdentity(requestWithCookies({ [PI_APP_SESSION_COOKIE]: cookie })), null);
});

test('request identity keeps Bearer compatibility for existing clients', async (t) => {
  const previousFetch = globalThis.fetch;
  let capturedAuthorization = '';
  globalThis.fetch = async (_url, init) => {
    capturedAuthorization = init.headers.Authorization;
    return new Response(JSON.stringify({
      uid: 'legacy-uid', username: 'legacy-user', credentials: { scopes: ['username'] },
    }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  const identity = await getPiRequestIdentity(requestWithCookies({}, {
    origin: 'https://foresight.example',
    authorization: 'Bearer legacy-access-token-value',
  }));
  assert.equal(identity.user.uid, 'legacy-uid');
  assert.equal(identity.source, 'bearer');
  assert.equal(capturedAuthorization, 'Bearer legacy-access-token-value');
});
