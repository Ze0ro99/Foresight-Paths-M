import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const panel = await readFile(new URL('../components/PiMonthlySubscriptionPanel.tsx', import.meta.url), 'utf8');

test('an expired browser session requires Pi sign-in before checkout is offered', () => {
  assert.match(panel, /async function authenticatePiSession\(\)/);
  assert.match(panel, /async function signInAndRefresh\(\)/);
  assert.match(
    panel,
    /state\?\.authenticated === true \? buyMonthlyPass\(\) : signInAndRefresh\(\)/
  );
  assert.match(
    panel,
    /state\?\.authenticated !== true \? copy\.signIn : active \? copy\.renew : copy\.subscribe/
  );
  assert.match(
    panel,
    /disabled=\{busy \|\| refreshing \|\| \(state\?\.authenticated === true && state\.paymentsReady !== true\)\}/
  );
});

test('membership recheck verifies the Pi session and refreshes the entitlement without opening checkout', () => {
  const signInStart = panel.indexOf('async function signInAndRefresh()');
  const purchaseStart = panel.indexOf('async function buyMonthlyPass()', signInStart);
  assert.ok(signInStart >= 0 && purchaseStart > signInStart);

  const signInBlock = panel.slice(signInStart, purchaseStart);
  assert.match(signInBlock, /await authenticatePiSession\(\)/);
  assert.match(signInBlock, /const current = await refresh\(\)/);
  assert.doesNotMatch(signInBlock, /createPayment/);

  const authStart = panel.indexOf('async function authenticatePiSession()');
  const authEnd = panel.indexOf('async function signInAndRefresh()', authStart);
  const authBlock = panel.slice(authStart, authEnd);
  assert.ok(authEnd > authStart);
  assert.match(authBlock, /window\.Pi\.authenticate\(\['username', 'payments'\]/);
  assert.match(authBlock, /fetch\('\/api\/pi\/auth'/);
  assert.match(authBlock, /completeInterruptedPayment\(incompletePayment as PaymentRecord, token\)/);
  assert.match(authBlock, /return \{ accessToken, recoveredIncomplete: Boolean\(incompletePayment\) \}/);
});

test('a recovered incomplete payment is reconciled before any new checkout can start', () => {
  assert.match(
    panel,
    /if \(recoveredIncomplete\) \{[\s\S]*?const updated = await refresh\(\);[\s\S]*?if \(updated\?\.active === true\) \{[\s\S]*?return;/
  );
  assert.match(panel, /const payload = await response\.json\(\)\.catch\(\(\) => \(\{\}\)\) as PaymentEntitlement;[\s\S]*?return payload;/);
});
