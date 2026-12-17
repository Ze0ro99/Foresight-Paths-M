import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../lib/i18n.ts', import.meta.url), 'utf8');

test('Mainnet defaults to English without overwriting a saved language preference', () => {
  assert.match(source, /let inMemoryLocale: AppLocale = 'en'/);
  assert.match(source, /export function getServerLocaleSnapshot\(\): AppLocale\s*\{\s*return 'en';\s*\}/);
  assert.match(
    source,
    /return SUPPORTED_LOCALES\.includes\(savedLocale as AppLocale\)\s*\?\s*\(savedLocale as AppLocale\)\s*:\s*inMemoryLocale/s,
  );
  assert.doesNotMatch(source, /if \(savedLocale === 'ar'\)/);
  assert.doesNotMatch(source, /window\.localStorage\.setItem\(LOCALE_STORAGE_KEY, 'en'\)/);
});

const SUPPORTED_APPLICATION_LOCALES = ['en', 'ar', 'fr', 'id', 'vi', 'es', 'zh', 'hi', 'pt', 'ru', 'de', 'ja', 'ko', 'tr', 'it', 'bn', 'fa', 'ur', 'sw', 'th'];

test('users may explicitly select and persist all twenty supported languages', () => {
  assert.match(source, /const SUPPORTED_LOCALES: readonly AppLocale\[\] = \[[^\]]+\]/);
  for (const locale of SUPPORTED_APPLICATION_LOCALES) {
    assert.match(source, new RegExp("'" + locale + "'"), 'Mainnet locale list omits ' + locale);
  }
  assert.match(source, /es: \{ \.\.\.CORE_UI_COPY\.en/);
  assert.match(source, /zh: \{ \.\.\.CORE_UI_COPY\.en/);
  assert.match(source, /hi: \{ \.\.\.CORE_UI_COPY\.en/);
  assert.match(source, /export function isRtlLocale\(locale: AppLocale\)/);
  assert.match(source, /export function setStoredLocale\(locale: AppLocale\)/);
  assert.match(source, /window\.localStorage\.setItem\(LOCALE_STORAGE_KEY, locale\)/);
});

const overviewRoute = await readFile(new URL('../app/api/intelligence/overview/route.ts', import.meta.url), 'utf8');

test('Mainnet intelligence overview identifies its own production data project', () => {
  assert.match(overviewRoute, /project: 'foresight-paths-mainnet'/);
  assert.doesNotMatch(overviewRoute, /foresight-paths-dev|Supabase preview configuration/);
});

const control = await readFile(new URL('../components/LanguagePreferenceControl.tsx', import.meta.url), 'utf8');

test('first visit detects a supported browser language after hydration, with English fallback', () => {
  assert.match(source, /function getBrowserPreferredLocale\(preferences: readonly string\[\]\): AppLocale/);
  assert.match(source, /window\.navigator\.languages/);
  assert.match(source, /window\.navigator\.language/);
  assert.match(source, /replace\(\/_\/g, '-'\)\.split\('-'\)\[0\]/);
  assert.match(source, /: getBrowserPreferredLocale\(preferences\)/);
  assert.match(control, /useEffect\(\(\) => \{\s*initializeLocaleFromDevice\(\);\s*\}, \[\]\)/);
  assert.match(control, /initializeLocaleFromDevice/);
});

test('device language detection does not persist over an explicit saved preference', () => {
  const initialization = source.match(/export function initializeLocaleFromDevice\(\): AppLocale \{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(initialization.length > 0, 'device initializer exists');
  assert.match(initialization, /localStorage\.getItem\(LOCALE_STORAGE_KEY\)/);
  assert.doesNotMatch(initialization, /localStorage\.setItem/);
  assert.match(initialization, /SUPPORTED_LOCALES\.includes\(savedLocale as AppLocale\)/);
  assert.match(source, /window\.localStorage\.setItem\(LOCALE_STORAGE_KEY, locale\)/);
});

const eventAnalysisRoute = await readFile(new URL('../app/api/analyze-event/route.ts', import.meta.url), 'utf8');
const portalWidgets = await readFile(new URL('../lib/portal-widget-i18n.ts', import.meta.url), 'utf8');
const linkIdeasRoute = await readFile(new URL('../app/api/links/ideas/route.ts', import.meta.url), 'utf8');

test('all twenty application locales reach analysis and portal widget services', () => {
  for (const locale of SUPPORTED_APPLICATION_LOCALES) {
    assert.ok(eventAnalysisRoute.includes("'" + locale + "'"), 'Event analysis route omits ' + locale);
    assert.ok(portalWidgets.includes("'" + locale + "'"), 'Portal widgets omit ' + locale);
    assert.ok(linkIdeasRoute.includes("'" + locale + "'"), 'Link analysis route omits ' + locale);
  }
  assert.match(eventAnalysisRoute, /SUPPORTED_ANALYSIS_LOCALES\.includes/);
  assert.match(portalWidgets, /SUPPORTED_PORTAL_LOCALES\.includes/);
  assert.match(linkIdeasRoute, /Simplified Chinese/);
  assert.match(linkIdeasRoute, /Spanish/);
  assert.match(linkIdeasRoute, /Hindi/);
});


const RTL_LAYOUT_PATHS = [
  'components/PortalGuideModal.tsx',
  'components/CyberDefensePlaybooks.tsx',
  'components/LiveNewsPanel.tsx',
  'components/MapSignalHud.tsx',
  'components/ReleaseNotice72h.tsx',
  'components/observatory/AgentActivityFlowGraph.tsx',
  'components/CisaKevPanel.tsx',
  'components/ProjectEconomicsPanel.tsx',
  'components/AnalysisHistoryPanel.tsx',
  'components/TrajectoryMap.tsx',
  'components/GatewayNavigation.tsx',
  'components/observatory/CommandCenterCanvas.tsx',
  'components/MapCommandPanels.tsx',
  'components/MapIntelligenceWorkbench.tsx',
  'components/PiMonthlySubscriptionPanel.tsx',
  'components/PFOPlanEconomicsPanel.tsx',
  'components/PlanEconomicsEstimator.tsx',
  'components/observatory/DynamicNeuralGraph.tsx',
  'components/ScenarioDetailDrawer.tsx',
  'components/LanguagePreferenceControl.tsx',
  'components/PortalFrame.tsx',
  'components/PrivacyPolicyContent.tsx',
  'components/ResearchWorkspace.tsx',
  'components/VisualPathBuilder.tsx',
];
const rtlLayoutSources = await Promise.all(
  RTL_LAYOUT_PATHS.map(async (path) => [
    path,
    await readFile(new URL('../' + path, import.meta.url), 'utf8'),
  ]),
);

test('Arabic, Persian and Urdu retain RTL direction across application surfaces', () => {
  assert.match(source, /new Set\\(\\['ar', 'fa', 'ur'\\]\\)/);
  for (const [path, componentSource] of rtlLayoutSources) {
    assert.match(componentSource, /isRtlLocale/, path + ' must use the shared RTL locale helper');
  }
});
