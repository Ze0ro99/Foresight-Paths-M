import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;

function uiFiles(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) {
      if (rel === join('app', 'api')) continue;
      uiFiles(rel, out);
    } else if (name.endsWith('.tsx')) out.push(rel);
  }
  return out;
}

// Lines that are code, not user copy: imports, comments, identifiers and
// comparisons against service codes never reach the screen.
function isCodeLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith('import ')
    || trimmed.startsWith('//')
    || trimmed.startsWith('*')
    || trimmed.startsWith('/*')
    || /===|!==|\.includes\(|code ===|payload\?\.error/.test(line)
    || /^\s*'(AI_PROVIDER|RATE_LIMITED)/.test(line);
}

const FORBIDDEN = [
  /payable\s*=\s*false/,
  /quoteOnly\s*=\s*true/,
  /\bstroops?\b/i,
  /\bOIDC\b/,
  /illustrative anchor only/i,
  /Request body is too large/,
  /\bCONFIGURED\b/,
  /\bendpoint\b/i,
  /\bschema\b/i,
];

test('phase29a: developer terms do not return to user-facing copy', () => {
  const offenders = [];
  for (const file of [...uiFiles('components'), ...uiFiles('app')]) {
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (isCodeLine(line)) return;
      for (const pattern of FORBIDDEN) {
        // Only quoted/JSX copy counts; bare identifiers are code.
        if (pattern.test(line) && /['"`>]/.test(line)) {
          // Variable names like amountStroops are code, not copy.
          if (pattern.source.includes('stroop') && !/['"`][^'"`]*\bstroops?\b/i.test(line)) continue;
          if (pattern.source.includes('schema') && !/['"`][^'"`]*\bschema\b/i.test(line)) continue;
          if (pattern.source.includes('endpoint') && !/['"`][^'"`]*\bendpoint\b/i.test(line)) continue;
          offenders.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
        }
      }
      // Supabase may only appear in the clarified privacy disclosure.
      if (/Supabase/.test(line) && /['"`]/.test(line)
        && !line.includes('قاعدة بياناتها (Supabase)')
        && !line.includes('database service (Supabase)')
        && !/createSupabase|SupabaseClient/.test(line)) {
        offenders.push(`${file}:${index + 1}: ${line.trim().slice(0, 120)}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test('phase29a: app wallet address is partly hidden with reveal and verify warning', () => {
  const wallet = readFileSync(join(root, 'components/WalletCenter.tsx'), 'utf8');
  assert.match(wallet, /showAppWalletAddress/);
  assert.match(wallet, /slice\(0, 6\) \+ '••••••••' \+ appWallet\.receivingWalletAddress\.slice\(-6\)/);
  assert.match(wallet, /تحقق قبل أي إرسال/);
  assert.match(wallet, /Verify before sending/);
});

test('phase29a: navigation drawer has search, shortcuts and 44px groups', () => {
  const nav = readFileSync(join(root, 'components/GatewayNavigation.tsx'), 'utf8');
  assert.match(nav, /gateway-nav-search/);
  assert.match(nav, /event\.key === '\/'/);
  assert.match(nav, /اختصارات: \/ للبحث · Esc للإغلاق/);
  assert.doesNotMatch(nav, /flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-xs font-(bold|semibold)/);
});

test('phase29a: 4D engine speaks Arabic and keeps motion honesty', () => {
  const engine = readFileSync(join(root, 'components/observatory/Neural4DEngine.tsx'), 'utf8');
  assert.match(engine, /مرصد رباعي الأبعاد/);
  assert.match(engine, /نشاط الخريطة/);
  assert.match(engine, /إشارات موثقة المصدر/);
  assert.match(engine, /ليست نبض الشبكة الرئيسية/);
  assert.match(engine, /locale\?: string/);
});

test('phase29a: honest empty/loading/error states and plain errors', () => {
  const reputation = readFileSync(join(root, 'components/ReputationLeaderboardPanel.tsx'), 'utf8');
  assert.match(reputation, /loadState === 'loading'/);
  assert.match(reputation, /loadState === 'error'/);
  assert.match(reputation, /هذا لا يعني أنها فارغة/);

  const research = readFileSync(join(root, 'components/ResearchWorkspace.tsx'), 'utf8');
  assert.match(research, /friendlyAnalysisError/);
  assert.doesNotMatch(research, /setApiError\(payload\.error/);
  assert.doesNotMatch(research, /\} mapped \//);

  const route = readFileSync(join(root, 'app/api/analyze-event/route.ts'), 'utf8');
  assert.match(route, /REQUEST_TOO_LARGE/);
  assert.doesNotMatch(route, /Request body is too large/);

  const outlook = readFileSync(join(root, 'components/MapPredictiveOutlookPanel.tsx'), 'utf8');
  assert.doesNotMatch(outlook, /\? '—' :/);
  assert.match(outlook, /لا بيانات سابقة كافية للمقارنة بها/);
  assert.match(outlook, /نقطة مرجعية توضيحية فقط/);
});

test('phase29a: western numerals for Arabic UI formatting', () => {
  for (const file of [
    'components/MapIntelligenceWorkbench.tsx',
    'components/MapPredictiveOutlookPanel.tsx',
    'app/portals/referral-rewards/page.tsx',
  ]) {
    const source = readFileSync(join(root, file), 'utf8');
    assert.match(source, /ar-JO-u-nu-latn/, file);
    assert.doesNotMatch(source, /'ar-JO'/, file);
  }
});
