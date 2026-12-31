import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('profile is the single account surface: identity, level, language, preferences', async () => {
  const route = await read('../app/portals/[portal]/page.tsx');
  const nav = await read('../components/GatewayNavigation.tsx');
  const directory = await read('../app/portals/page.tsx');
  const settingsRoute = await read('../app/portals/settings/page.tsx');
  assert.ok(route.includes('<PiProfileOverview locale={locale} />'));
  assert.ok(route.includes('<AccountSettingsPanel embedded />'));
  // No duplicated profile/settings destinations in navigation or directory.
  assert.ok(!nav.includes("href: '/portals/settings'"));
  assert.ok(!directory.includes("href: '/portals/settings'"));
  assert.equal(nav.split("href: '/portals/profile'").length - 1, 1);
  // Legacy settings links keep working via redirect, not a second surface.
  assert.ok(settingsRoute.includes("redirect('/portals/profile')"));
});

test('embedded settings do not repeat the account card the profile already shows', async () => {
  const panel = await read('../components/AccountSettingsPanel.tsx');
  assert.ok(panel.includes('embedded = false'));
  assert.ok(panel.includes('{embedded ? ('));
  // Language, theme, motion and text size remain available when embedded.
  for (const id of [
    'account-settings-language',
    'account-settings-theme',
    'account-settings-motion',
    'account-settings-text-size',
  ]) assert.ok(panel.includes(id), id);
});

test('reputation level comes from the verified-events board, matched honestly', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes("fetch('/api/community/reputation'"));
  assert.ok(profile.includes('row.label.trim().toLowerCase() === username'));
  assert.ok(profile.includes('Matched by your public creator label'));
  assert.ok(profile.includes('طُوبق باسم المنشئ العام'));
  assert.ok(profile.includes('Not issued yet'));
  assert.ok(profile.includes('لم تُحتسب بعد'));
  assert.ok(!/\b(?:score|points)\s*[:=]\s*\d+/i.test(profile));
});

test('profile offers sign-out from the shared Pi session', async () => {
  const profile = await read('../components/PiProfileOverview.tsx');
  assert.ok(profile.includes('signOut'));
  assert.ok(profile.includes('تسجيل الخروج من Foresight'));
});
