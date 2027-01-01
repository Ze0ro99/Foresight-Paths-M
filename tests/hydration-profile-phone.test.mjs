import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const alertPanel = read('../components/AlertCenterPanel.tsx');
const profile = read('../components/PiProfileOverview.tsx');
const settings = read('../components/AccountSettingsPanel.tsx');
const portalFrame = read('../components/PortalFrame.tsx');
const topNav = read('../components/TopNav.tsx');
const mapLibre = read('../components/MapLibreCanvas.tsx');

// React hydration error #418 on /portals/profile (which embeds the former
// settings surface): AlertCenterPanel initialized useState from
// localStorage and Notification.permission, so the client's first render
// (saved prefs: enabled, custom severity, granted/denied permission)
// differed from the server HTML (defaults: disabled, severity 5,
// permission "default") for every returning user who had touched alerts.
test('alert center reads device state via useSyncExternalStore with a server snapshot', () => {
  assert.match(alertPanel, /useSyncExternalStore\(\s*subscribeToPrefs,\s*getPrefsSnapshot,\s*getServerPrefsSnapshot/);
  assert.match(alertPanel, /useSyncExternalStore\(\s*subscribeToPermission,\s*getPermissionSnapshot,\s*getServerPermissionSnapshot/);
  assert.match(alertPanel, /function getServerPrefsSnapshot\(\): string \{\s*return JSON\.stringify\(DEFAULT_ALERT_PREFS\);/);
  assert.match(alertPanel, /function getServerPermissionSnapshot\(\): string \{\s*return 'default';/);
  // No state initializer may read browser-only state during first render.
  assert.doesNotMatch(alertPanel, /useState<[^>]*>\(\(\) =>\s*typeof window/);
  assert.doesNotMatch(alertPanel, /useState\(.*localStorage/);
  assert.doesNotMatch(alertPanel, /useState\(.*Notification/);
  // The mismatch must be fixed at the root, not hidden.
  assert.doesNotMatch(alertPanel, /suppressHydrationWarning/);
});

test('profile and settings surfaces keep hydration-safe external-store reads', () => {
  // Locale and local preferences already use the same contract; lock it in
  // so the whole profile/settings tree stays mismatch-free.
  assert.match(settings, /getServerPreferencesSnapshot/);
  assert.match(settings, /getServerLocaleSnapshot/);
  assert.doesNotMatch(profile, /suppressHydrationWarning/);
  assert.doesNotMatch(settings, /suppressHydrationWarning/);
  assert.doesNotMatch(profile, /useState\(.*localStorage/);
  assert.doesNotMatch(settings, /useState\(.*localStorage/);
});

test('profile touch targets are explicitly at least 44px', () => {
  // Measured at 390px: the wallet link rendered 36px tall (the global
  // phone rule covers buttons, not links) and profile buttons relied on
  // that global rule instead of declaring their own height.
  assert.doesNotMatch(profile, /min-h-9|min-h-10/);
  assert.match(profile, /href="\/portals\/wallet" className="mt-4 inline-flex min-h-11/);
});

test('brand and footer links keep 44px touch targets on phones', () => {
  // Measured at 390px: home brand button 16px wide, portal brand link
  // 20px wide, portal footer privacy link 16px tall.
  assert.match(topNav, /min-h-11 min-w-11 shrink items-center justify-center gap-1 whitespace-nowrap/);
  assert.match(portalFrame, /min-h-11 min-w-11 shrink items-center justify-center gap-2 whitespace-nowrap/);
  assert.match(portalFrame, /inline-flex min-h-11 items-center px-2 underline-offset-4/);
});

test('globe/flat control is discoverable before the map engine is ready', () => {
  // Previously the shape control only appeared after status === 'ready',
  // so on slow phones it popped in late (shifting the bottom control row)
  // or never appeared. It now renders immediately, dimmed until ready,
  // and tapping early surfaces the honest warning.
  assert.match(mapLibre, /data-map-status=\{status\}/);
  assert.doesNotMatch(mapLibre, /\{status === 'ready' && \(\s*<div\s*role="group"/);
  assert.match(mapLibre, /\{projectionWarning && \(/);
  assert.match(mapLibre, /min-h-11 min-w-11 items-center justify-center rounded-lg px-3 py-2/);
});

test('home footer and Obsidian links keep 44px touch targets on phones', () => {
  // Measured at 390px on the home page: privacy link 16px tall, Obsidian
  // brain link 40px, Neural4D guide link 32px (links miss the global
  // phone button rule).
  const workspace = read('../components/ResearchWorkspace.tsx');
  const commandCenter = read('../components/observatory/CommandCenterCanvas.tsx');
  const neural4d = read('../components/observatory/Neural4DEngine.tsx');
  assert.match(workspace, /href="\/privacy" className="inline-flex min-h-11 items-center px-2/);
  assert.match(commandCenter, /href="\/obsidian-canvas" className="inline-flex min-h-11 items-center/);
  assert.match(neural4d, /href="\/guide\?from=neural4d" className="inline-flex min-h-11 items-center/);
});
