import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const locales = ['en', 'ar', 'fr', 'id', 'vi'];
const files = {
  chrome: await readFile(new URL('../lib/portal-i18n.ts', import.meta.url), 'utf8'),
  nav: await readFile(new URL('../components/GatewayNavigation.tsx', import.meta.url), 'utf8'),
  topNav: await readFile(new URL('../components/TopNav.tsx', import.meta.url), 'utf8'),
  workspace: await readFile(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8'),
  frame: await readFile(new URL('../components/PortalFrame.tsx', import.meta.url), 'utf8'),
  route: await readFile(new URL('../app/portals/[portal]/page.tsx', import.meta.url), 'utf8'),
  status: await readFile(new URL('../components/ServiceStatusPanel.tsx', import.meta.url), 'utf8'),
  language: await readFile(new URL('../components/LanguagePreferenceControl.tsx', import.meta.url), 'utf8'),
};

test('core portal chrome locales have explicit copy and added locales have a safe English fallback', async () => {
  for (const locale of locales) {
    assert.match(files.chrome, new RegExp('^\\s*' + locale + ': \\{', 'm'));
    assert.match(files.nav, new RegExp('\\b' + locale + ':'));
  }
  const appI18n = await readFile(new URL('../lib/i18n.ts', import.meta.url), 'utf8');
  for (const locale of ['es', 'zh', 'hi']) {
    assert.match(appI18n, new RegExp("code: '" + locale + "'"));
  }
  assert.match(files.chrome, /withLocaleTreeFallback/);
  assert.ok(files.frame.includes('PORTAL_CHROME[locale]'));
  assert.ok(files.route.includes('PORTAL_PAGE_COPY[portalId]'));
  assert.ok(files.nav.includes('resolveLabel('));
});

test('all public portals, including service status, are reachable from gateway navigation', () => {
  for (const portal of [
    'global-news',
    'cyber-defense',
    'link-analyzer',
    'agent-marketplace',
    'agent-contract-studio',
    'service-status',
  ]) {
    const navigationTarget =
      files.nav.includes('/portals/' + portal) ||
      (portal === 'global-news' && files.nav.includes('/#global-news')) ||
      (portal === 'link-analyzer' && files.nav.includes('/#link-analyzer')) ||
      false;
    assert.ok(navigationTarget, 'Missing navigation entry: ' + portal);
    assert.ok(files.chrome.includes("'" + portal + "'"), 'Missing localized page copy: ' + portal);
    assert.ok(files.route.includes("case '" + portal + "'"), 'Missing portal renderer: ' + portal);
  }
  assert.match(files.topNav, /onOpenSubscription/);
  assert.match(files.topNav, /Open Premium membership/);
  assert.match(files.workspace, /id="premium-membership"/);
  assert.match(files.workspace, /role="dialog"/);
});

test('market analytics and pricing copy is registered in the portal registry, not service-status translations', () => {
  const portalCopy = files.chrome.slice(
    files.chrome.indexOf('export const PORTAL_PAGE_COPY'),
    files.chrome.indexOf('export const SERVICE_STATUS_COPY'),
  );
  const statusCopy = files.chrome.slice(
    files.chrome.indexOf('export const SERVICE_STATUS_COPY'),
    files.chrome.indexOf('export const PI_PROTOCOL_COPY'),
  );

  for (const portal of ['market-analytics', 'pricing']) {
    assert.ok(portalCopy.includes("'" + portal + "'"), 'Missing portal page-copy registration: ' + portal);
    assert.ok(files.route.includes("case '" + portal + "'"), 'Missing portal renderer: ' + portal);
  }
  assert.doesNotMatch(statusCopy, /'market-analytics'|'pricing'/);
});

test('section-aware navigation schedules its initial measurement and highlights anchor sections', () => {
  assert.match(files.nav, /window\.requestAnimationFrame\(updateActiveSection\)/);
  assert.match(files.nav, /window\.addEventListener\('scroll'/);
  assert.match(files.nav, /window\.addEventListener\('hashchange'/);
  assert.match(files.nav, /activeHash === href\.slice\(2\)/);
  assert.match(files.nav, /resolveActive\(pathname, item\.href, activeHash\)/);
  assert.doesNotMatch(files.nav, /setActiveHash\(''\);/);
});

test('service status reads the public health contract without exposing credentials', () => {
  assert.match(files.status, /fetch\('\/api\/health'/);
  assert.match(files.status, /cache: 'no-store'/);
  assert.doesNotMatch(files.status, /process\.env|PI_API_KEY|SUPABASE_SERVICE_ROLE|service_role/i);
  for (const status of [
    'configured_not_runtime_verified',
    'setup_required',
    'source_availability_varies',
    'preview_only',
    'draft_only',
    'disabled',
  ]) {
    assert.ok(files.chrome.includes(status), 'Missing explicit status label: ' + status);
  }
});

test('only one language selector is rendered on each portal page', () => {
  assert.match(files.language, /pathname\.startsWith\('\/portals\/'\)/);
  assert.match(files.frame, /portal-locale-select/);
  assert.match(files.frame, /setStoredLocale/);
});

test('the default locale remains English and all twenty application locales retain saved preference support', async () => {
  const i18n = await readFile(new URL('../lib/i18n.ts', import.meta.url), 'utf8');
  const supportedLocales = ['en', 'ar', 'fr', 'id', 'vi', 'es', 'zh', 'hi', 'pt', 'ru', 'de', 'ja', 'ko', 'tr', 'it', 'bn', 'fa', 'ur', 'sw', 'th'];
  assert.match(i18n, /let inMemoryLocale: AppLocale = 'en'/);
  const localeList = i18n.match(/const SUPPORTED_LOCALES: readonly AppLocale\[\] = \[([^\]]+)\]/);
  assert.ok(localeList, 'The application supported-locale allowlist must exist');
  for (const locale of supportedLocales) {
    assert.ok(localeList[1].includes("'" + locale + "'"), 'Missing supported locale: ' + locale);
  }
  assert.match(i18n, /window\.localStorage\.setItem\(LOCALE_STORAGE_KEY, locale\)/);
  assert.match(i18n, /export function isRtlLocale\(locale: AppLocale\)/);
  assert.match(i18n, /new Set\(\['ar', 'fa', 'ur'\]\)/);
});
