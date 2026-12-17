import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const panel = await readFile(new URL('../components/PiMonthlySubscriptionPanel.tsx', import.meta.url), 'utf8');
const provider = await readFile(new URL('../components/auth/PiSessionProvider.tsx', import.meta.url), 'utf8');

test('the Premium panel reads the app-wide Pi session and does not show a second sign-in control', () => {
  assert.match(panel, /usePiSession\(\)/);
  assert.match(panel, /piSessionStatus !== 'authenticated'/);
  assert.match(panel, /Sign in once using the Pi account control in the app header/);
  assert.doesNotMatch(panel, /async function signInAndRefresh/);
  assert.doesNotMatch(panel, /window\.Pi\.authenticate/);
});

test('payment scope is requested inside the explicit checkout path only', () => {
  assert.match(panel, /async function authenticatePiSession\(\)/);
  assert.match(panel, /authenticateWithPi\(\['username', 'payments'\]\)/);
  const buy = panel.indexOf('async function buyMonthlyPass()');
  const auth = panel.indexOf('await authenticatePiSession()', buy);
  const effect = panel.indexOf('useEffect(() =>');
  assert.ok(buy >= 0 && auth > buy);
  assert.ok(effect >= 0 && effect < buy);
  assert.equal((panel.match(/authenticateWithPi\(\['username', 'payments'\]\)/g) || []).length, 1);
  assert.match(provider, /authenticateWithPi\(\['username'\]\)/);
});

test('the server rechecks entitlement and checkout readiness before a new wallet payment', () => {
  const purchaseStart = panel.indexOf('async function buyMonthlyPass()');
  const checkoutStart = panel.indexOf('window.Pi!.createPayment', purchaseStart);
  assert.ok(purchaseStart >= 0 && checkoutStart > purchaseStart);
  const guardBlock = panel.slice(purchaseStart, checkoutStart);
  assert.match(guardBlock, /authenticatePiSession\(\)/);
  assert.match(guardBlock, /const current = await refresh\(\)/);
  assert.match(guardBlock, /current\?\.authenticated !== true \|\| current\.status === 'ledger_unavailable'/);
  assert.match(guardBlock, /current\.paymentsReady !== true/);
  assert.match(guardBlock, /current\.active === true && \(recoveredIncomplete \|\| !renewalRequested\)/);
  assert.match(guardBlock, /setMessage\(copy\.active\);[\s\S]*?return;/);
});

test('refresh returns the freshly fetched entitlement to checkout guards', () => {
  assert.match(
    panel,
    /const payload = await response\.json\(\)\.catch\(\(\) => \(\{\}\)\) as PaymentEntitlement;[\s\S]*?return payload;/,
  );
});
