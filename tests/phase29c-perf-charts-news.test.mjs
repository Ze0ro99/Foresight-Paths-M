import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  arabicLanguageLabel,
  compactNewsPayload,
  deterministicArabicNewsLine,
  friendlyNewsSourceMessage,
  isArabicArticle,
} from '../lib/news-compact.mjs';
import {
  ANALYZE_BODY_BUDGET_BYTES,
  analyzeRequestTooLargeMessage,
  buildCompactAnalyzeBody,
} from '../lib/analyze-request-compact.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

function article(category, index, overrides = {}) {
  return {
    id: category + '-' + index,
    category,
    categoryLabel: category,
    title: 'Title ' + category + ' ' + index,
    summary: 'word '.repeat(120).trim(),
    url: 'https://example.com/' + category + '/' + index,
    publishedAt: '2027-01-01T10:00:00.000Z',
    observedAt: '2027-01-01T10:05:00.000Z',
    sourceDomain: 'example.com',
    language: 'en',
    sourceCountry: 'United States',
    source: 'BBC News',
    ...overrides,
  };
}

test('news compaction caps per category, bounds summaries, stays honest', () => {
  const articles = [
    ...Array.from({ length: 22 }, (_, i) => article('other', i)),
    ...Array.from({ length: 7 }, (_, i) => article('conflict', i)),
    ...Array.from({ length: 5 }, (_, i) => article('disasters', i)),
    article('health', 0),
  ];
  const payload = {
    status: 'partial',
    sourceError: 'GDELT_RATE_LIMITED',
    categoryCounts: { other: 22, conflict: 7, disasters: 5, health: 1, economy: 0 },
    articles,
  };
  const compact = compactNewsPayload(payload);
  assert.equal(compact.articles.length, 5 + 5 + 5 + 1);
  assert.equal(compact.articlesBeforeCompaction, 35);
  assert.equal(compact.articlesOmittedByCompaction, 19);
  assert.equal(compact.categoryCounts.other, 5);
  assert.equal(compact.categoryCounts.economy, 0);
  assert.equal(compact.categoryCounts.disasters, 5, 'disasters never compacted away');
  for (const item of compact.articles) {
    assert.ok(item.summary.length <= 241, 'summary bounded: ' + item.summary.length);
  }
  const before = Buffer.byteLength(JSON.stringify(payload));
  const after = Buffer.byteLength(JSON.stringify(compact));
  assert.ok(after < before * 0.45, `payload shrinks materially (${before} -> ${after})`);
  // Original payload untouched.
  assert.equal(payload.articles.length, 35);
});

test('deterministic Arabic line uses only carried fields, no invented translation', () => {
  const line = deterministicArabicNewsLine(article('disasters', 0), 'كوارث وطوارئ');
  assert.match(line, /كوارث وطوارئ/);
  assert.match(line, /المصدر: BBC News/);
  assert.match(line, /بلد المصدر: United States/);
  assert.match(line, /نُشر:/);
  assert.ok(!line.includes('Title'), 'original title is not passed off as Arabic');
  assert.equal(arabicLanguageLabel('en'), 'الإنجليزية');
  assert.equal(arabicLanguageLabel('English'), 'الإنجليزية');
  assert.equal(arabicLanguageLabel('xx'), null);
  assert.equal(isArabicArticle({ language: 'ar' }), true);
  assert.equal(isArabicArticle({ language: 'en' }), false);
});

test('source diagnostics never expose raw developer codes to users', () => {
  for (const code of ['GDELT_RATE_LIMITED', 'NEWS_SOURCE_STATUS_UNAVAILABLE', 'SOMETHING_ELSE']) {
    for (const arabic of [true, false]) {
      const message = friendlyNewsSourceMessage(code, arabic);
      assert.ok(message && !message.includes(code), code + ' must not leak');
      assert.ok(!/[A-Z]{3,}_[A-Z]/.test(message), 'no SCREAMING_CODE in: ' + message);
    }
  }
  assert.match(friendlyNewsSourceMessage('GDELT_RATE_LIMITED', true), /حدّ الطلبات/);
  assert.equal(friendlyNewsSourceMessage(null, true), null);
});

function fatEvent(index) {
  return {
    id: 'event-' + index,
    sequence: index,
    timestamp: '2027-01-01T10:00:00.000Z',
    elapsedMinutes: index * 16,
    title: 'حدث '.repeat(60),
    summary: 'تفاصيل طويلة '.repeat(200),
    technicalDetails: 'x'.repeat(3000),
    sector: 'finance',
    track: 'contagion',
    threatMechanism: 'algo_contagion',
    platformLayer: 'financial_hft',
    coordinates: { lat: 35.6, lng: 139.6, city: 'Tokyo', regionCode: 'JP', asnOrHub: 'hub' },
    sourceName: 'Source ' + index,
    reliabilityGrade: 'B2',
    spofNode: 'node '.repeat(50),
    bgpAnomalyFlag: false,
    latencySpikeMs: 10,
    marketImpactBps: 5,
    disinfoVelocity: 1,
    parentEventId: null,
    achEvidence: { human_error: { polarity: 'supports', weight: 1, note: 'n'.repeat(1000) } },
    scenarioDelta: { adaptation: 1, fragmentation: 2, fragility: 3 },
    redTeamCounter: 'r'.repeat(1000),
    filmScene: { dialogueExcerpt: 'd'.repeat(4000), title: 'scene' },
    aiAnalysisQuality: { rationale: 'q'.repeat(2000) },
  };
}

test('simulate_next body fits budget even with a long timeline (too-large regression)', () => {
  const contextEvents = Array.from({ length: 40 }, (_, i) => fatEvent(i));
  const mathMetrics = {
    entropyBasePi: 1.2,
    nextCascadeRiskPct: 42,
    equationSteps: Array.from({ length: 30 }, () => ({ label: 'step', detail: 'e'.repeat(500) })),
    astronomicalContext: { note: 'a'.repeat(2000) },
  };
  const naiveBytes = Buffer.byteLength(JSON.stringify({
    mode: 'simulate_next', locale: 'ar', contextEvents, mathMetrics,
  }));
  assert.ok(naiveBytes > 32 * 1024, 'fixture reproduces the old overflow: ' + naiveBytes);

  const { body, encoded, bytes } = buildCompactAnalyzeBody({
    mode: 'simulate_next', locale: 'ar', contextEvents, mathMetrics,
  });
  assert.ok(bytes <= ANALYZE_BODY_BUDGET_BYTES, bytes + ' <= budget');
  assert.ok(bytes < 32 * 1024, 'under the server cap');
  assert.equal(body.contextEvents.length, 5, 'server only reads the newest 5');
  assert.equal(body.contextEvents.at(-1).sequence, 39, 'newest events kept');
  assert.ok(!encoded.includes('filmScene'), 'film scenes are not sent');
  assert.ok(!encoded.includes('equationSteps'), 'equation steps are not sent');
  assert.equal(body.mathMetrics.nextCascadeRiskPct, 42, 'numeric metrics kept');
});

test('analyze body keeps the target event essentials within budget', () => {
  const { body, bytes } = buildCompactAnalyzeBody({
    mode: 'analyze',
    locale: 'ar',
    event: fatEvent(7),
    contextEvents: Array.from({ length: 12 }, (_, i) => fatEvent(i)),
    mathMetrics: { entropyBasePi: 1 },
  });
  assert.ok(bytes <= ANALYZE_BODY_BUDGET_BYTES);
  assert.equal(body.event.sequence, 7);
  assert.ok(body.event.title.length <= 181);
  assert.ok(body.event.achEvidence.human_error.note.length <= 141);
});

test('too-large message is bilingual and human', () => {
  assert.match(analyzeRequestTooLargeMessage('ar'), /حجم بيانات الطلب كبير/);
  assert.match(analyzeRequestTooLargeMessage('en'), /too large/);
  assert.ok(!analyzeRequestTooLargeMessage('ar').includes('Request body'));
});

test('news route compacts by default, bounds the live disaster wait, keeps full export', () => {
  const route = read('app/api/news/route.ts');
  assert.match(route, /compactNewsPayload/);
  assert.match(route, /full=1|searchParams\.get\('full'\)/);
  assert.match(route, /DISASTER_MERGE_DEADLINE_MS/);
});

test('news panel: skeleton, stale-if-error, Arabic line, no raw codes', () => {
  const panel = read('components/LiveNewsPanel.tsx');
  assert.match(panel, /aria-busy/);
  assert.match(panel, /deterministicArabicNewsLine/);
  assert.match(panel, /friendlyNewsSourceMessage/);
  assert.ok(!panel.includes('<code'), 'raw source code element removed');
  assert.match(panel, /stale|آخر نسخة|last successful/i);
});

test('observatory payload drops duplicated account/id fields and trims upstream selects', () => {
  const route = read('app/api/pi/mainnet-activity/route.ts');
  assert.ok(!route.includes('memo_sha256'), 'unused receipt fields not fetched');
  assert.ok(!route.includes('fee_charged_stroops&'), 'unused recent fields not fetched');
});

test('graphs: mobile aggregation, 44px alternative list, reduced motion', () => {
  const flow = read('components/observatory/PiTransactionFlowGraph.tsx');
  assert.match(flow, /maxAccounts: isNarrow \? 10 : 20/);
  assert.match(flow, /min-h-11/);
  assert.match(flow, /usePrefersReducedMotion/);
  assert.match(read('lib/use-viewport-preferences.ts'), /prefers-reduced-motion/);
  assert.match(flow, /interactionWidth: 44/);
  const neural = read('components/observatory/DynamicNeuralGraph.tsx');
  assert.match(neural, /usePrefersReducedMotion/);
  assert.match(neural, /min-h-11/);
});

test('analyze callers send the compact projection, not whole timelines', () => {
  for (const path of ['components/ResearchWorkspace.tsx', 'components/AgentContractStudioPortal.tsx']) {
    const source = read(path);
    assert.match(source, /buildCompactAnalyzeBody/, path);
    assert.ok(!source.includes('body: JSON.stringify({\n          mode:'), path + ' no raw timeline body');
    assert.ok(!source.includes('body: JSON.stringify({\n        mode:'), path);
  }
  const route = read('app/api/analyze-event/route.ts');
  assert.match(route, /analyzeRequestTooLargeMessage/);
  assert.match(route, /REQUEST_TOO_LARGE/);
});
