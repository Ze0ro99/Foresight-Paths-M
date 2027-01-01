import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('phase23a: Pi Next pack states eleven disaster sources incl. Geoscience Australia', async () => {
  const [submission, checklist, changelog] = await Promise.all([
    read('docs/PI_NEXT_SUBMISSION_2027.md'),
    read('docs/PI_NEXT_SUBMISSION_CHECKLIST.md'),
    read('CHANGELOG.md'),
  ]);
  for (const doc of [submission, checklist]) {
    assert.match(doc, /eleven/i);
    assert.match(doc, /Geoscience Australia/);
    assert.match(doc, /supersedes every earlier (?:disaster-)?source count/i);
    assert.match(doc, /5 January 2027, 23:59 PST/);
  }
  assert.match(changelog, /Geoscience Australia \(11th/);
  // The current (phase-23) sections must not present ten as the live count.
  const current = submission.slice(submission.indexOf('phase 23 (main'));
  assert.doesNotMatch(current, /\*\*ten\*\* disaster|ten disaster sources: USGS/);
});

test('phase23a: demo scenario is <=3 minutes and shows only live features', async () => {
  const submission = await read('docs/PI_NEXT_SUBMISSION_2027.md');
  const demo = submission.slice(
    submission.indexOf('Demo video scenario'),
    submission.indexOf('Ka-only checklist — final'),
  );
  assert.match(demo, /≤3 minutes/);
  assert.match(demo, /2:30–3:00/);
  assert.match(demo, /eleven sources/);
  assert.match(demo, /settlement is not enabled yet/);
  assert.doesNotMatch(demo, /complete a payment on camera(?!\s+unless)/);
});

test('phase23a: Ka-only checklist is complete and claims nothing done', async () => {
  const submission = await read('docs/PI_NEXT_SUBMISSION_2027.md');
  const list = submission.slice(submission.indexOf('Ka-only checklist — final'));
  for (const item of [
    'Ecosystem listing request',
    'Pi Next registration',
    'Full KYC',
    'PiNet integration',
    'Demo video ≤3 minutes',
    'Validation key',
    'Real-phone Pi Browser test',
  ]) assert.match(list, new RegExp(item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(list, /Nothing below is done or claimed/);
  assert.doesNotMatch(list, /- \[x\]/);
});

test('phase23a: phone sweep fixes — map layers wrap, 44px links, no false zeros', async () => {
  const [map, whitepaper, privacy, rental, outlook, command] = await Promise.all([
    read('components/FullScreenMapCanvas.tsx'),
    read('app/whitepaper/page.tsx'),
    read('components/PrivacyPolicyContent.tsx'),
    read('components/RentalEconomyPanel.tsx'),
    read('components/MapPredictiveOutlookPanel.tsx'),
    read('components/observatory/CommandCenterCanvas.tsx'),
  ]);
  // Measured 405px layer group at 390px: wrap, never horizontal-scroll the toggles away.
  assert.match(map, /flex flex-wrap items-center gap-2 border-b/);
  assert.match(map, /flex max-w-full flex-wrap items-center gap-0\.5/);
  assert.doesNotMatch(map, /flex-nowrap items-center gap-2 overflow-x-auto/);
  // Measured sub-40px touch targets now carry min-h-11.
  assert.match(whitepaper, /inline-flex min-h-11 items-center text-cyan-300 underline/);
  assert.equal((privacy.match(/inline-flex min-h-11 items-center/g) || []).length, 2);
  assert.match(rental, /inline-flex min-h-11 items-center text-xs font-semibold text-cyan-200/);
  // Unavailable forecast inputs render an em dash, not 0 / 0/0.
  assert.match(outlook, /evidenceUnavailable \? \(locale === 'ar' \? 'غير متاح' : 'Unavailable'\) : outlook\.evidence\.records24h/);
  assert.match(command, /sourceCount === 0 \? \(locale === 'ar' \? 'غير متاح بعد' : 'Not available yet'\) : predictiveOutlook\.evidence\.records24h/);
});
