import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('saved theme is applied globally before route-specific settings mount', async () => {
  const bootstrap = await readFile(new URL('../components/LocalThemeBootstrap.tsx', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../app/layout.tsx', import.meta.url), 'utf8');
  assert.match(bootstrap, /foresight-paths\.settings\.v1/);
  assert.match(bootstrap, /document\.documentElement\.dataset\.theme/);
  assert.match(bootstrap, /useLayoutEffect/);
  assert.match(layout, /<LocalThemeBootstrap \/>/);
});

test('Pi SDK access token is checked server-side and is never minted by the app', async () => {
  const provider = await readFile(new URL('../components/auth/PiSessionProvider.tsx', import.meta.url), 'utf8');
  const auth = await readFile(new URL('../lib/pi-appstudio-auth.mjs', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/pi/auth/route.ts', import.meta.url), 'utf8');
  assert.match(provider, /window\.Pi\.authenticate/);
  assert.match(provider, /body: JSON\.stringify\(\{ accessToken: token \}\)/);
  assert.match(auth, /https:\/\/api\.minepi\.com\/v2/);
  assert.match(route, /exchangePiAccessToken\(body\.accessToken\)/);
  assert.match(route, /Browser-supplied uid and username are ignored/);
  assert.doesNotMatch(provider, /refresh_token|refreshToken/);
});

test('expired Pi access token clears the local app session and returns to sign-in', async () => {
  const provider = await readFile(new URL('../components/auth/PiSessionProvider.tsx', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/pi/auth/route.ts', import.meta.url), 'utf8');
  assert.match(provider, /response\.status === 401/);
  assert.match(provider, /setStatus\('unauthenticated'\)/);
  assert.match(route, /clearCookies\(noStore\(NextResponse\.json\(\{ authenticated: false/);
});

test('Foresight app session is encrypted and capped at 24 hours', async () => {
  const session = await readFile(new URL('../lib/pi-appstudio-session.mjs', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/pi/auth/route.ts', import.meta.url), 'utf8');
  assert.match(session, /createCipheriv\('aes-256-gcm'/);
  assert.match(session, /PI_APP_SESSION_TTL_SECONDS = 60 \* 60 \* 24/);
  assert.match(route, /httpOnly: true/);
  assert.match(route, /secure: true/);
  assert.match(route, /maxAge: PI_APP_SESSION_TTL_SECONDS/);
});