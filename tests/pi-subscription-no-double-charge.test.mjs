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


test('an incomplete Premium intent without a transaction ID blocks a second wallet payment', () => {
  const recoveryStart = panel.indexOf('async function completeInterruptedPayment(');
  const authStart = panel.indexOf('async function authenticatePiSession()');
  const buyStart = panel.indexOf('async function buyMonthlyPass()');
  const checkoutStart = panel.indexOf('window.Pi!.createPayment', buyStart);
  assert.ok(recoveryStart >= 0 && authStart > recoveryStart && buyStart > authStart);
  const authBlock = panel.slice(authStart, buyStart);
  assert.match(authBlock, /interrupted\?\.metadata\?\.planKey === 'monthly-30d'/);
  assert.match(authBlock, /await completeInterruptedPayment\(interrupted\)/);
  assert.match(panel, /if \(!paymentId \|\| !txid\) throw new Error\(copy\.previousIncomplete\)/);
  const checkoutBlock = panel.slice(buyStart, checkoutStart);
  assert.match(checkoutBlock, /await authenticatePiSession\(\)/);
  const authenticateCall = panel.indexOf('await authenticatePiSession()', buyStart);
  assert.ok(authenticateCall > buyStart && authenticateCall < checkoutStart,
    'Pi session/incomplete-payment recovery must finish before a new wallet payment starts');
});

test('Premium does not open Pi Wallet when the final Horizon quote is unavailable or not viable', () => {
  const buyStart = panel.indexOf('async function buyMonthlyPass()');
  const checkoutStart = panel.indexOf('window.Pi!.createPayment', buyStart);
  const checkoutBlock = panel.slice(buyStart, checkoutStart);
  const quote = checkoutBlock.indexOf('const latestNetworkFeeQuote = await loadNetworkFeeQuote()');
  const unavailableGuard = checkoutBlock.indexOf("if (latestNetworkFeeQuote.status !== 'available')");
  const viabilityGuard = checkoutBlock.indexOf('if (latestNetworkFeeQuote.paymentViable !== true)');
  assert.ok(quote >= 0 && unavailableGuard > quote && viabilityGuard > unavailableGuard);
  assert.ok(checkoutBlock.indexOf('window.Pi!.createPayment') === -1);
  assert.match(checkoutBlock, /throw new Error\(copy\.networkFeeUnavailable\)/);
  assert.match(checkoutBlock, /throw new Error\(copy\.networkFeeWarning\)/);
});

test('incomplete-payment callback needs no session; recovery runs after session verification', () => {
  // Pi may invoke onIncompletePaymentFound during authenticate(), before any
  // app session exists. The provider callback must only capture the payment.
  const authStart = provider.indexOf('const authenticateWithPi = useCallback');
  const callbackStart = provider.indexOf('window.Pi.authenticate(normalizedScopes,', authStart);
  const callbackEnd = provider.indexOf('});', callbackStart);
  assert.ok(authStart >= 0 && callbackStart > authStart && callbackEnd > callbackStart);
  const callbackBlock = provider.slice(callbackStart, callbackEnd);
  assert.match(callbackBlock, /incompletePayment = payment;/);
  assert.doesNotMatch(callbackBlock, /fetch\(|postPayment|acceptVerifiedSession/);
  // The verified session is established before authenticateWithPi returns,
  // so panel recovery posts always carry the session cookie.
  const verifyAt = provider.indexOf('await acceptVerifiedSession(auth.accessToken)', callbackEnd);
  const returnAt = provider.indexOf('incompletePayment,', callbackEnd);
  assert.ok(verifyAt > callbackEnd && returnAt > verifyAt);
  // Recovery itself happens after `await authenticateWithPi(...)` resolves.
  const panelAuth = panel.indexOf('const auth = await authenticateWithPi');
  const recovery = panel.indexOf('await completeInterruptedPayment(interrupted)', panelAuth);
  assert.ok(panelAuth >= 0 && recovery > panelAuth);
});
