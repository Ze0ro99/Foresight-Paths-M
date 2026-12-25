import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const route = await readFile(new URL('../app/api/pi/wallet/route.ts', import.meta.url), 'utf8');
const view = await readFile(new URL('../components/WalletCenter.tsx', import.meta.url), 'utf8');
const nav = await readFile(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8');
const page = await readFile(new URL('../app/portals/wallet/page.tsx', import.meta.url), 'utf8');
const sdk = await readFile(new URL('../lib/pi-sdk-client.ts', import.meta.url), 'utf8');

test('wallet API requires an encrypted Pi session and verifies the same UID through the Pi Platform', async () => {
  assert.match(route, /getPiRequestIdentity\(request\)/);
  assert.match(route, /identity\.user\.uid/);
  const resolver = await readFile(new URL('../lib/pi-appstudio-request-auth.mjs', import.meta.url), 'utf8');
  assert.match(resolver, /readPiAppStudioSessionCookies/);
  assert.match(resolver, /exchangePiAccessToken\(accessToken\)/);
  assert.match(resolver, /identity\.user\.uid !== expectedUid/);
});

test('wallet API accesses private user-scoped ledgers through server-only Supabase credentials', () => {
  assert.match(route, /getSupabaseServerKey/);
  assert.match(route, /getSupabaseServerHeaders/);
  assert.match(route, /user_wallets/);
  assert.match(route, /pi_economy_ledger/);
  assert.match(route, /pi_subscription_payments/);
  assert.match(route, /pi_uid: owner/);
  assert.match(route, /owner_pi_uid: owner/);
  assert.match(route, /Cache-Control.*no-store/);
});

test('wallet API exposes only owner-scoped, verified Pi U2A journal receipts through the server-only RPC', () => {
  assert.match(route, /get_pi_financial_journal_receipts/);
  assert.match(route, /p_pi_uid:\s*uid/);
  assert.match(route, /p_network:\s*'Pi Network'/);
  assert.match(route, /identity\.user\.uid/);
  assert.match(route, /financialJournal/);
  assert.doesNotMatch(route, /request\.json\(\).*pi_uid|parsed\.value\.uid/i);
  assert.match(route, /transfersEnabled: false/);
  assert.match(route, /withdrawalsEnabled: false/);
  assert.match(route, /signingEnabled: false/);
});

test('wallet UI distinguishes the private Pi U2A receipt journal from internal PFO/PFOs accounting', () => {
  assert.match(view, /internal application accounting units/i);
  assert.match(view, /Verified Pi U2A receipts/);
  assert.match(view, /financialJournal\.receipts/);
  assert.match(view, /receipt\.txid/);
  assert.match(view, /showBalances \? receipt\.amountPi/);
  assert.match(view, /copy\.noSigning/);
  assert.match(view, /copy\.noTransfers/);
});

test('wallet UI distinguishes internal PFO/PFOs accounting from Pi and offers only the existing explicit subscription checkout', () => {
  assert.match(view, /internal application accounting units/i);
  assert.match(view, /not Pi/i);
  assert.match(view, /Pi Browser/i);
  assert.match(view, /PiMonthlySubscriptionPanel/);
  assert.match(view, /copy\.noSigning/);
  assert.match(view, /copy\.noTransfers/);
});

test('Wallet is available through localized application navigation', () => {
  assert.match(nav, /href: '\/portals\/wallet'/);
  assert.match(nav, /محفظة Foresight/);
  assert.match(page, /GatewayNavigation/);
  assert.match(page, /WalletCenter/);
});


test('Pi public wallet address is opt-in, session-only, and never triggers transaction signing', () => {
  assert.match(view, /authenticateWithPi\(\['wallet_address'\]\)/);
  assert.match(view, /foresight:pi-session-updated/);
  assert.match(view, /usePiSession\(\)/);
  assert.match(view, /setPiWalletAddress\(address\)/);
  assert.match(view, /setPiWalletAddress\(''\)/);
  assert.match(view, /foresight:pi-session-updated/);
  assert.match(view, /walletAddressConsent/);
  assert.doesNotMatch(view, /submitTransaction|signTransaction|localStorage\.setItem|sessionStorage\.setItem/);
  assert.match(sdk, /wallet_address\?: string/);
});
test('wallet view keeps the app receiving wallet separate from the Pioneer personal wallet', () => {
  assert.match(view, /Foresight App Incoming Wallet|محفظة الاستقبال الخاصة بتطبيق Foresight/);
  assert.match(view, /PI MAINNET · APP RECEIVING ADDRESS/);
  assert.match(view, /public-wallet-activity/);
  assert.match(view, /receivingWalletAddress/);
  assert.match(view, /appWalletEvidence/);
  assert.match(view, /appWalletNoCustody/);
  assert.match(view, /copyAppReceivingAddress/);
  assert.match(view, /appWalletHistory/);
  assert.match(view, /ServiceFiveUsePromotionPanel/);
});

test('wallet balances can be hidden and revealed without persisting a visibility preference', () => {
  assert.ok(view.includes('const [showBalances, setShowBalances] = useState(false)'));
  assert.match(view, /copy\.hideBalances/);
  assert.match(view, /copy\.showBalances/);
  assert.match(view, /showBalances \? value : '••••••'/);
  assert.match(view, /setShowBalances\(\(visible\) => !visible\)/);
  assert.doesNotMatch(view, /localStorage\.setItem|sessionStorage\.setItem/);
});

test('Pi public address is masked by default and offers explicit show, hide, and copy controls', () => {
  assert.match(view, /const \[showWalletAddress, setShowWalletAddress\] = useState\(false\)/);
  assert.match(view, /piWalletAddress\.slice\(0, 8\)/);
  assert.match(view, /setShowWalletAddress\(\(visible\) => !visible\)/);
  assert.ok(view.includes('await navigator.clipboard.writeText(piWalletAddress)'));
  assert.match(view, /copy\.copyAddress/);
  assert.match(view, /copy\.addressCopied/);
  assert.match(view, /copy\.addressCopyError/);
  assert.match(view, /PFOs/);
  assert.match(view, /copy\.approved/);
  assert.match(view, /copy\.accrued/);
});


test('privacy mode masks wallet balances, ledger deltas, and completed payment receipt amounts by default', () => {
  assert.ok(view.includes('const [showBalances, setShowBalances] = useState(false)'));
  assert.ok(view.includes("showBalances ? change.value : '••••••'"));
  assert.ok(view.includes("{showBalances ? (payment.amountPi ?? '—') + ' Pi' : '••••••'}"));
  assert.ok(view.includes("{showBalances ? value : '••••••'}"));
});
