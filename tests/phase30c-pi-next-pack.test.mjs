import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('phase30c: privacy locales agree Premium U2A is open, disclose local drafts', async () => {
  const privacy = await read('lib/privacy-i18n.ts');
  // The stale "payments disabled / preview only" claim must be gone in every locale.
  for (const stale of ['معاينة فقط', 'uniquement des aperçus', 'hanya pratinjau', 'chỉ là bản xem trước']) {
    assert.ok(!privacy.includes(stale), 'stale privacy claim remains: ' + stale);
  }
  // Every locale names the open Premium price and the device-only draft.
  assert.equal((privacy.match(/0[.,]0001 Pi/g) || []).length >= 5, true);
  for (const marker of ['stay only on your device', 'تبقى على جهازك فقط', 'restent uniquement sur votre appareil', 'hanya tersimpan di perangkat Anda', 'chỉ ở trên thiết bị của bạn']) {
    assert.ok(privacy.includes(marker), 'missing local-draft disclosure: ' + marker);
  }
  assert.ok(!privacy.includes('December 30, 2026'));
  assert.ok(!privacy.includes('ngày 2 tháng 12 năm 2026'));
});

test('phase30c: whitepaper page and guide match phases 28-33 reality', async () => {
  const [whitepaper, guide, guideUi] = await Promise.all([
    read('app/whitepaper/page.tsx'),
    read('lib/guide-assistant.mjs'),
    read('components/UserGuideAssistant.tsx'),
  ]);
  assert.match(whitepaper, /thirteen official free disaster sources/);
  assert.match(whitepaper, /not an alternative currency/);
  assert.match(whitepaper, /0\.0001 Pi/);
  assert.match(whitepaper, /Community chat is not live yet/);
  assert.ok(!whitepaper.includes('rent or sell inside the app economy'));
  assert.match(guide, /thirteen official free sources/);
  assert.match(guide, /ثلاثة عشر مصدراً رسمياً مجانياً/);
  assert.match(guideUi, /min-h-11 items-center rounded-full/);
});

test('phase30c: Pi Next pack has matrix, timed demo, assets, copy-ready text, Ka gates', async () => {
  const [submission, checklist, matrix, draft, pkg] = await Promise.all([
    read('docs/PI_NEXT_SUBMISSION_2027.md'),
    read('docs/PI_NEXT_SUBMISSION_CHECKLIST.md'),
    read('docs/PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md'),
    read('docs/WHITEPAPER_DRAFT.md'),
    read('package.json'),
  ]);
  for (const marker of [
    'phase30c pack (main `fef2c268`',
    '#583 (black-map fix',

    'Feature matrix (current, honest)',
    'Demo video — timed script (≤3:00',
    '2:45–3:00',
    'Assets / screenshots checklist',
    'Copy-ready submission text',
    'Foresight Paths Observatory gives Pioneers',
    'Ka-only gates — final, before 5 January 2027, 23:59 PST',
    'multisig is not required',
    'Nothing below is done or claimed',
  ]) {
    assert.ok(submission.includes(marker), 'submission pack missing: ' + marker);
  }
  assert.match(checklist, /## 11\. Phases 28–33 \+ phase30c pack/);
  assert.match(matrix, /## Phases 28–33 \+ phase30c/);
  assert.match(draft, /## 16\. Current-state addendum — 2 January 2027/);
  assert.match(submission, /three Supabase migrations were not applied/);
  assert.match(matrix, /indexer remains v13/);
  assert.match(matrix, /main `8f8e20fe`; #598\/#594 merged/);
  assert.match(matrix, /build\.sha=db725e7730cf/);
  assert.match(matrix, /build\.sha=8f8e20fe669b/);
  assert.match(submission, /Cloudflare Primary[\s\S]{0,120}HTTP 404/);
  assert.match(checklist, /## 12\. Evening live check/);
  // #595 refreshed this sentence to the grammatically correct 'has merged';
  // accept the current-state wording without reintroducing the stale PR #594 text.
  assert.match(submission, /PR #583 \(black-map fix:[\s\S]{0,250}\) has merged into main\./);
  assert.doesNotMatch(submission, /PR #583 \(black-map fix:[\s\S]{0,250}\) is merged into main\./);
  // Release/version bump is an owner decision: pack must not bump it.
  assert.equal(JSON.parse(pkg).version, '2.1.6');
});
