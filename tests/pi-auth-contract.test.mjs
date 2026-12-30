import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('official Pi SDK is loaded before hydration with a request nonce', async () => {
  const layout = await read('../app/layout.tsx');
  assert.match(layout, /https:\/\/sdk\.minepi\.com\/pi-sdk\.js/);
  assert.match(layout, /strategy="beforeInteractive"/);
  assert.match(layout, /nonce=\{nonce\}/);
  assert.match(layout, /PiSessionProvider/);
  assert.doesNotMatch(layout, /next\/font\/google/);
});

test('Pi SDK v2 is initialized only when the app session provider requests Pi auth', async () => {
  const sdk = await read('../lib/pi-sdk-client.ts');
  const provider = await read('../components/auth/PiSessionProvider.tsx');
  assert.match(sdk, /await initialization/);
  assert.match(sdk, /const sandbox = process\.env\.NEXT_PUBLIC_PI_SANDBOX_MODE === 'true'/);
  assert.match(sdk, /init\(\{ version: '2\.0', sandbox \}\)/);
  assert.match(provider, /authenticateWithPi/);
  assert.match(provider, /authenticateWithPi\(\['username'\]\)/);
  assert.match(provider, /\['username', \.\.\.requestedScopes\]/);
  assert.doesNotMatch(provider, /auth\.user\?\.wallet_address/);
  const walletCenter = await read('../components/WalletCenter.tsx');
  assert.match(walletCenter, /authenticateWithPi\(\['wallet_address'\]\)/);
  assert.match(provider, /scopes: \['username', 'wallet_address'\]/);
  assert.match(provider, /await initializePiSdk\(\)/);
});

test('Pi account control consumes one shared application session and does not authenticate itself', async () => {
  const login = await read('../components/PiAppStudioSignIn.tsx');
  const provider = await read('../components/auth/PiSessionProvider.tsx');
  assert.match(login, /usePiSession\(\)/);
  assert.match(login, /signIn\(\)/);
  assert.doesNotMatch(login, /Pi\.authenticate/);
  assert.match(provider, /authenticateWithPi\(\['username'\]\)/);
  assert.match(provider, /body: JSON\.stringify\(\{ accessToken: token \}\)/);
});

test('the root application provides one Pi session to every in-app route', async () => {
  const layout = await read('../app/layout.tsx');
  assert.match(layout, /<PiSessionProvider>/);
  assert.match(layout, /\{children\}/);
  assert.doesNotMatch(layout, /<PiAppStudioSignIn\s*\/>/);
});

test('App Studio verifies the access token server-side and never trusts browser uid or username', async () => {
  const route = await read('../app/api/pi/auth/route.ts');
  assert.match(route, /exchangePiAccessToken\(body\.accessToken\)/);
  assert.match(route, /user: verified\.user/);
  assert.match(route, /PI_APP_SESSION_COOKIE/);
  assert.match(route, /readPiAppStudioSessionCookies/);
  assert.match(route, /PI_OAUTH_SESSION_COOKIE/);
  assert.doesNotMatch(route, /body\.uid|body\.username/);
});

test('Pi verify route reads the shared app session and rejects financial operations', async () => {
  const route = await read('../app/api/pi/verify/route.ts');
  assert.match(route, /getPiRequestIdentity\(request\)/);
  assert.match(route, /action !== 'auth_me'/);
  assert.match(route, /getMainnetReleaseReadinessSnapshot\(\)/);
  assert.match(route, /const paymentConfigurationReady = readiness\.paymentsEnabled/);
  assert.match(route, /const paymentsEnabled = paymentConfigurationReady && backendReadiness\.subscriptionLedgerReady/);
  assert.match(route, /ledgerAvailable = backendReadiness\.availability === 'available'/);
  assert.match(route, /signingEnabled: false/);
  assert.match(route, /transfersEnabled: false/);
  assert.match(route, /status: 'financial_operations_disabled'/);
  assert.match(route, /\}, 403\);/);
  assert.doesNotMatch(route, /Authorization: 'Bearer '/);
});

test('protocol gateway identity probe uses the shared session rather than showing another Pi login', async () => {
  const protocol = await read('../components/ProtocolGatewayView.tsx');
  assert.match(protocol, /fetch\('\/api\/pi\/verify'/);
  assert.match(protocol, /credentials: 'same-origin'/);
  assert.doesNotMatch(protocol, /window\.Pi\.authenticate/);
  assert.doesNotMatch(protocol, /initializePiSdk/);
});

test('service panels do not authenticate independently and use the app-wide session', async () => {
  const files = [
    '../components/LinkScannerPanel.tsx',
    '../components/AgentMarketplacePanel.tsx',
    '../components/CloudAgentView.tsx',
    '../components/AgentCatalogPage.tsx',
  ];
  for (const path of files) {
    const source = await read(path);
    assert.match(source, /usePiSession\(\)/, path);
    assert.doesNotMatch(source, /window\.Pi\.authenticate/, path);
    assert.doesNotMatch(source, /initializePiSdk/, path);
  }
  const wallet = await read('../components/WalletCenter.tsx');
  assert.match(wallet, /authenticateWithPi\(\['wallet_address'\]\)/);
});

test('payment scopes are requested only inside explicit checkout functions', async () => {
  const link = await read('../components/LinkScannerPanel.tsx');
  const membership = await read('../components/PiMonthlySubscriptionPanel.tsx');
  assert.match(link, /authenticateWithPi\(\['username', 'payments'\]\)/);
  assert.match(membership, /authenticateWithPi\(\['username', 'payments'\]\)/);
  assert.doesNotMatch(link, /useEffect\([\s\S]{0,400}authenticateWithPi/);
  assert.doesNotMatch(membership, /useEffect\([\s\S]{0,400}authenticateWithPi/);
});

test('Pi app sessions use encrypted HttpOnly cookies and a single migration-compatible cookie reader', async () => {
  const route = await read('../app/api/pi/auth/route.ts');
  const session = await read('../lib/pi-appstudio-session.mjs');
  assert.match(route, /httpOnly:\s*true/);
  assert.match(route, /secure:\s*true/);
  assert.match(route, /sameSite:\s*'none'/);
  assert.match(session, /aes-256-gcm/);
  assert.match(session, /readPiAppStudioSessionCookies/);
  assert.match(session, /PI_OAUTH_SESSION_COOKIE/);
});

test('same-origin service routes use the shared identity resolver', async () => {
  for (const path of [
    '../app/api/links/analyze/route.ts',
    '../app/api/links/preflight/route.ts',
    '../app/api/pi/services/link-inspection/credits/route.ts',
    '../app/api/pi/services/link-inspection/approve/route.ts',
    '../app/api/pi/services/link-inspection/complete/route.ts',
    '../app/api/pi/subscriptions/approve/route.ts',
    '../app/api/pi/subscriptions/complete/route.ts',
    '../app/api/agents/workbench/route.ts',
    '../app/api/links/ideas/route.ts',
    '../app/api/analyze-event/route.ts',
  ]) {
    const source = await read(path);
    assert.match(source, /getPiRequestIdentity/, path);
  }
});

test('public Pi verification status does not disclose secret names or key formats', async () => {
  const route = await read('../app/api/pi/verify/route.ts');
  assert.doesNotMatch(route, /missingRequirements|appSessionSecretConfigured|appValidationKeyConfigured|supabaseServerKeyKind/);
});

test('successful Pi sign-in refreshes server-rendered routes after the HttpOnly session is established', async () => {
  const provider = await read('../components/auth/PiSessionProvider.tsx');
  assert.ok(provider.includes("import { useRouter } from 'next/navigation';"));

  const sdkSignIn = provider.indexOf("await authenticateWithPi(['username']);");
  const sdkRefresh = provider.indexOf('router.refresh();', sdkSignIn);
  assert.ok(sdkSignIn >= 0 && sdkRefresh > sdkSignIn, 'Pi SDK sign-in must refresh server-rendered routes after verification');

  const oauthSignIn = provider.indexOf('await acceptVerifiedSession(oauthToken as string);');
  const oauthRefresh = provider.indexOf('router.refresh();', oauthSignIn);
  assert.ok(oauthSignIn >= 0 && oauthRefresh > oauthSignIn, 'validated OAuth callback must refresh server-rendered routes after verification');
});
