import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('account settings live inside the unified profile portal and use the shared Pi session', async () => {
  const nav = await read('../components/GatewayNavigation.tsx');
  const page = await read('../app/portals/settings/page.tsx');
  const portalRoute = await read('../app/portals/[portal]/page.tsx');
  const panel = await read('../components/AccountSettingsPanel.tsx');
  assert.match(nav, /id: 'profile', href: '\/portals\/profile'/);
  assert.doesNotMatch(nav, /href: '\/portals\/settings'/);
  assert.match(page, /redirect\('\/portals\/profile'\)/);
  assert.match(portalRoute, /<PiProfileOverview locale=\{locale\} \/>/);
  assert.match(portalRoute, /<AccountSettingsPanel embedded \/>/);
  assert.match(panel, /embedded/);
  assert.match(panel, /usePiSession\(\)/);
  assert.match(panel, /signOut\(\)/);
  assert.match(panel, /user\?\.username/);
  assert.doesNotMatch(panel, /user\.uid|identity\.uid/);
});

test('language, reduced-motion and text-size preferences are local, validated and accessible', async () => {
  const panel = await read('../components/AccountSettingsPanel.tsx');
  const css = await read('../app/globals.css');
  assert.match(panel, /setStoredLocale\(/);
  assert.match(panel, /PREFERENCES_KEY/);
  assert.match(panel, /value\.motion === 'reduce'/);
  assert.match(panel, /value\.textScale === '110'/);
  assert.match(panel, /value\.theme === 'light'/);
  assert.match(panel, /theme: 'dark'/);
  assert.match(panel, /dataset\.theme/);
  assert.match(panel, /account-settings-theme/);
  assert.match(css, /html\[data-theme='light'\]/);
  assert.match(panel, /prefers-reduced-motion: reduce/);
  assert.match(panel, /data-motion/);
  assert.match(panel, /account-settings-language/);
  assert.match(panel, /account-settings-motion/);
  assert.match(panel, /account-settings-text-size/);
  assert.match(css, /html\[data-motion='reduce'\]/);
  assert.match(panel, /min-h-11/);
});

test('settings clearly disclose that preferences remain on the current device', async () => {
  const panel = await read('../components/AccountSettingsPanel.tsx');
  assert.match(panel, /saved on this device only/i);
  assert.match(panel, /تُحفظ التفضيلات على هذا الجهاز فقط/);
  assert.match(panel, /themeHelp:/);
  assert.match(panel, /يغيّر المظهر الفاتح غلاف المنصة/);
  assert.match(panel, /sessionOnly: 'تم الحفظ لهذه الصفحة فقط/);
});

test('settings keep wallet keys, app-side signing, withdrawals and A2U unavailable', async () => {
  const panel = await read('../components/AccountSettingsPanel.tsx');
  assert.match(panel, /never asks for your Pi wallet passphrase or private key/i);
  assert.match(panel, /withdrawals and A2U payouts are disabled/i);
  assert.doesNotMatch(panel, /createPayment|approvePayment|completePayment|signTransaction|PI_API_KEY|service_role/i);
});
