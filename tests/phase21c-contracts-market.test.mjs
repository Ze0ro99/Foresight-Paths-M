import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  assessPublishReadiness,
  calculateBotFeeQuote,
} from '../lib/rental-economy.mjs';
import { MIN_DIFFERENTIATION_CHARS } from '../lib/agent-ip-guard.mjs';

const EXISTING = [
  {
    id: 'listing-quake',
    title: 'Earthquake early warning watcher',
    summary: 'Monitors seismic feeds and sends hazard alerts for nearby regions',
    pricePfos: '500',
    billingPeriod: 'per_run',
    creatorLabel: 'Creator A',
    status: 'published',
  },
];

test('publish readiness: private never publishes, incomplete explains itself', () => {
  const priv = assessPublishReadiness(
    { intent: 'private', title: 'Earthquake early warning watcher', summary: EXISTING[0].summary },
    EXISTING,
  );
  assert.equal(priv.state, 'private');
  assert.equal(priv.canPublish, false);
  assert.equal(priv.publishable, false);

  const incomplete = assessPublishReadiness(
    { intent: 'rent', title: 'Ab', summary: 'too short' },
    EXISTING,
  );
  assert.equal(incomplete.state, 'incomplete');
  assert.equal(incomplete.canPublish, false);

  // Unknown intent fails closed to private, never to a sale.
  assert.equal(
    assessPublishReadiness({ intent: 'buy-now', title: 'Valid title', summary: 'A long enough summary text here' }, []).state,
    'private',
  );
});

test('publish readiness: exact copy blocked with rent-instead suggestion', () => {
  const blocked = assessPublishReadiness(
    {
      intent: 'sale',
      title: EXISTING[0].title,
      summary: EXISTING[0].summary,
      differentiation: 'Much faster alerts with a brand new capability included',
    },
    EXISTING,
  );
  assert.equal(blocked.state, 'blocked_exact_copy');
  assert.equal(blocked.canPublish, false);
  assert.equal(blocked.rentAction, 'rent_existing');
  assert.equal(blocked.suggestions[0].id, 'listing-quake');
  assert.ok(blocked.similarityPercent >= 92);
  assert.equal(blocked.payable, false);
  assert.equal(blocked.settlement, 'disabled');
  assert.equal(blocked.profitPromise, false);
  assert.equal(blocked.pointsNature, 'internal_app_points_only');
});

test('publish readiness: near copy needs a real differentiation, then ready', () => {
  const near = {
    intent: 'rent',
    title: 'Earthquake warning watcher plus',
    summary: 'Monitors seismic feeds and sends hazard alerts for coastal regions',
  };
  const needs = assessPublishReadiness(near, EXISTING);
  assert.equal(needs.state, 'needs_differentiation');
  assert.equal(needs.canPublish, false);
  assert.equal(needs.minDifferentiationChars, MIN_DIFFERENTIATION_CHARS);
  assert.equal(needs.differentiationNeeded, MIN_DIFFERENTIATION_CHARS);

  const ready = assessPublishReadiness(
    { ...near, differentiation: 'Adds coastal tsunami gauges and lower effort runs' },
    EXISTING,
  );
  assert.equal(ready.state, 'ready');
  assert.equal(ready.canPublish, true);
  assert.equal(ready.differentiationNeeded, 0);

  const distinct = assessPublishReadiness(
    {
      intent: 'rent',
      title: 'Harbour tide timetable builder',
      summary: 'Builds daily tide tables for small fishing harbours from public gauges',
    },
    EXISTING,
  );
  assert.equal(distinct.state, 'ready');
  assert.equal(distinct.rentAction, 'publish_distinct');
});

test('fee calculator arithmetic: effort x frequency, +15% shared ceiling', () => {
  const quote = calculateBotFeeQuote({
    effortUnits: 10,
    runsPerPeriod: 20,
    uniqueRenters: 100,
    sellerMarkupBps: 1500,
  });
  assert.equal(quote.demandPremiumBps, 1000);
  // Requested 15% markup is reduced to the remaining headroom.
  assert.equal(quote.sellerMarkupBps, 500);
  assert.equal(quote.totalAdjustmentBps, 1500);
  assert.ok(quote.totalPfos <= quote.capPfos);
  assert.equal(
    quote.costBasisPfos + quote.demandPremiumPfos + quote.sellerMarkupPfos,
    quote.totalPfos,
  );
  assert.equal(quote.payable, false);
  assert.equal(quote.piPrice, null);
});

test('phone surfaces: stacked intent choice, touch targets, no iOS zoom text', async () => {
  const [selector, market, studio, panel] = await Promise.all([
    readFile(new URL('../components/ListingIntentSelector.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/RiskAgentGeneratorView.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/RentalEconomyPanel.tsx', import.meta.url), 'utf8'),
  ]);
  // Intent choice stacks full-width on phone, visible radio, 44px target.
  assert.match(selector, /grid-cols-1 gap-2 sm:grid-cols-3/);
  assert.match(selector, /min-h-11 cursor-pointer/);
  assert.match(selector, /h-5 w-5 shrink-0 accent-violet-400/);
  assert.doesNotMatch(selector, /className="sr-only"/);
  assert.match(selector, /focus-within:ring-2/);
  assert.match(selector, /aria-describedby=\{disclosureId\}/);
  // Marketplace + studio form controls: 16px on phone (no iOS auto-zoom).
  assert.match(market, /min-h-11 w-full rounded-lg border border-white\/10 bg-slate-950 px-3 py-2 text-base text-white sm:text-xs/);
  assert.doesNotMatch(market, /bg-slate-950 px-[23] py-2 text-xs text-white/);
  assert.match(studio, /min-h-11 w-full rounded border border-\[#312E81\][^"]*text-base text-white sm:text-xs/);
  // Readiness is wired into the publish form and blocks copies pre-submit.
  assert.match(market, /assessPublishReadiness\(/);
  assert.match(market, /data-publish-state=\{publishReadiness\.state\}/);
  assert.match(market, /publishReadiness\.state === 'blocked_exact_copy'/);
  assert.match(market, /حماية الملكية/);
  // Calculator: clearable drafts, sliders, cap bar, live total.
  assert.match(panel, /type="range"/);
  assert.match(panel, /onBlur=\{\(\) => setDraft\(input\.key, String\(input\.value\)\)\}/);
  assert.match(panel, /aria-live="polite"/);
  assert.match(panel, /capHeadroomBps/);
  assert.match(panel, /markupWasCapped/);
  assert.doesNotMatch(panel, /guaranteed (income|profit|earnings)/i);
});

test('Pi Next docs: live after #550-#552, owner items not claimed done', async () => {
  const [submission, checklist] = await Promise.all([
    readFile(new URL('../docs/PI_NEXT_SUBMISSION_2027.md', import.meta.url), 'utf8'),
    readFile(new URL('../docs/PI_NEXT_SUBMISSION_CHECKLIST.md', import.meta.url), 'utf8'),
  ]);
  for (const doc of [submission, checklist]) {
    assert.match(doc, /35e9972/);
    assert.match(doc, /5 January 2027, 23:59 PST|5 Jan 2027 23:59 PST/);
    assert.match(doc, /listing\s+request before the deadline is enough|listing request submitted/i);
    assert.match(doc, /KYC/);
    assert.match(doc, /PiNet/);
    assert.match(doc, /demo video/i);
    assert.match(doc, /≤3 minutes|no longer than 3 minutes|no more than three minutes/i);
    assert.match(doc, /internal\s+(in-app\s+)?points\s+only/i);
    assert.match(doc, /not an alternative\s+currency/i);
    assert.match(doc, /settlement[\s\S]{0,80}?disabled/i);
    assert.match(doc, /[Mm]ultisig[^\n]*not[^\n]*required|NOT required to submit/);
    assert.doesNotMatch(doc, /- \[x\][^\n]*(listing request|KYC|PiNet|demo video|final submission)/i);
  }
  assert.match(submission, /Owner-only Pi Next items — NOT done, NOT claimed/);
  assert.match(submission, /all nine disaster sources/);
  assert.match(checklist, /Owner-only, none verified complete here/);
});
