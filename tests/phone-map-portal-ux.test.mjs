import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const layout = read('../app/layout.tsx');
const styles = read('../app/globals.css');
const topNav = read('../components/TopNav.tsx');
const portalFrame = read('../components/PortalFrame.tsx');
const signIn = read('../components/PiAppStudioSignIn.tsx');
const languagePill = read('../components/LanguagePreferenceControl.tsx');
const mapCanvas = read('../components/FullScreenMapCanvas.tsx');

// Measured at 390x844 before this batch: the home header overflowed to
// 566px and most portal headers to 468px, pushing Premium/Tour/Export and
// the Pi sign-in button off-screen. These contracts keep every header
// action inside a phone viewport.

test('viewport opts into cover so safe-area insets are real on notched phones', () => {
  assert.match(layout, /export const viewport: Viewport = \{/);
  assert.match(layout, /viewportFit: 'cover'/);
  assert.match(layout, /width: 'device-width'/);
  assert.doesNotMatch(layout, /maximumScale|userScalable: false/);
});

test('map viewport ends above the fixed mobile bottom toolbar', () => {
  assert.match(styles, /@media \(max-width: 1023px\) \{[\s\S]*?\.fp-map-viewport \{[\s\S]*?100dvh - 6\.75rem - max\(0\.5rem, env\(safe-area-inset-bottom\)\)/);
});

test('phone controls get 44px touch height and 16px form text (no iOS focus zoom)', () => {
  assert.match(styles, /@media \(max-width: 767px\) \{[\s\S]*?button,\s*summary,\s*select \{\s*min-height: 44px;/);
  assert.match(styles, /input,\s*select,\s*textarea \{\s*font-size: 16px !important;/);
  assert.match(styles, /overflow-x: clip;/);
});

test('home header actions stay on a 390px screen', () => {
  // Brand wordmark and add-event label yield to icon actions on small phones,
  // each keeping an accessible name.
  assert.match(topNav, /hidden truncate min-\[480px\]:inline/);
  assert.match(topNav, /aria-label=\{copy\.brandTitle\}/);
  assert.match(topNav, /aria-label=\{copy\.addEventBtnShort \+ copy\.addEventBtnTail\}/);
  assert.match(topNav, /max-w-\[44px\] cursor-pointer/);
  assert.doesNotMatch(topNav, /min-h-9|h-9 w-9/);
});

test('portal header actions stay on a 390px screen', () => {
  assert.match(portalFrame, /hidden truncate min-\[480px\]:inline">Foresight Paths/);
  assert.match(portalFrame, /hidden min-\[560px\]:inline">\{chrome\.mainObservatory\}/);
  assert.match(portalFrame, /aria-label=\{chrome\.mainObservatory\}/);
  assert.match(portalFrame, /max-w-\[76px\][^"]*sm:max-w-\[124px\]/);
  assert.doesNotMatch(portalFrame, /min-h-9|h-9 w-9|min-h-10/);
});

test('compact Pi sign-in is icon-only on small phones but keeps its name', () => {
  assert.match(signIn, /min-h-11 min-w-11/);
  assert.match(signIn, /aria-label=\{busy \? copy\.working : copy\.signIn\}/);
  assert.match(signIn, /compact \? 'hidden min-\[480px\]:inline'/);
  assert.doesNotMatch(signIn, /min-h-9/);
});

test('floating language pill clears the bottom toolbar and safe area', () => {
  assert.match(languagePill, /bottom-\[calc\(4\.75rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.match(languagePill, /min-h-11 items-center gap-2 rounded-xl/);
});

test('home analytics grid sections can shrink below their table width', () => {
  const panel = read('../components/ObservatoryAnalyticsPanel.tsx');
  // A grid item without min-w-0 sizes to the 520px ACH table's min-content,
  // which pushed the whole home page to 566px on a 390px phone.
  assert.doesNotMatch(panel, /<section className="rounded-xl border border-white\/10 bg-white\/\[0\.025\]/);
  assert.match(panel, /min-w-0 rounded-xl border border-white\/10 bg-white\/\[0\.025\]/);
});

test('map disaster-archive summary is a full touch target', () => {
  assert.match(mapCanvas, /<summary className="flex min-h-11 cursor-pointer items-center/);
});
