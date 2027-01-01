import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PI_MONTHLY_PASS } from '../lib/pi-mainnet-payments.mjs';

const root = new URL('..', import.meta.url).pathname;

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function productionSources(dir) {
  const out = [];
  for (const entry of readdirSync(join(root, dir))) {
    const rel = join(dir, entry);
    if (statSync(join(root, rel)).isDirectory()) out.push(...productionSources(rel));
    else if (/\.(ts|tsx|mjs)$/.test(entry)) out.push(rel);
  }
  return out;
}

const sources = ['app', 'lib', 'components'].flatMap(productionSources);
const corpus = sources.map((rel) => [rel, read(rel)]);

test('no PiRC2 subscription contract invocation exists in production code', () => {
  for (const [rel, text] of corpus) {
    assert.doesNotMatch(text, /SmartContract\.Subscription\s*\(/, rel);
    assert.doesNotMatch(text, /\.(?:subscribe|process)\s*\([^)]*(?:service_?id|subscription)/i, rel);
    assert.doesNotMatch(text, /(?:create|approve|grant)Allowance\s*\(/i, rel);
  }
});

test('x402 settlement stays hard-disabled and paid tools/call returns 503', () => {
  const mcp = read('app/api/x402/mcp/route.ts');
  assert.match(mcp, /paidExecution: 'disabled'/);
  assert.match(mcp, /settlement: 'not_implemented'/);
  assert.match(mcp, /body\.method === 'tools\/call'/);
  assert.match(mcp, /\{ status: 503 \}/);
  assert.match(read('app/api/health/route.ts'), /x402Settlement: 'disabled'/);
  assert.match(read('app/api/pi/verify/route.ts'), /x402SettlementEnabled: false/);
});

test('no environment flag can enable recurring subscriptions or x402 settlement', () => {
  for (const [rel, text] of corpus) {
    assert.doesNotMatch(
      text,
      /process\.env\.[A-Z0-9_]*(?:X402|PIRC|RECURRING)[A-Z0-9_]*/,
      rel,
    );
  }
  assert.doesNotMatch(read('.env.example'), /X402|PIRC|RECURRING/);
});

test('Premium remains the manual one-time 0.0001 Pi / 30-day U2A pass', () => {
  assert.equal(PI_MONTHLY_PASS.amountPi, 0.0001);
  assert.equal(PI_MONTHLY_PASS.durationDays, 30);
  assert.equal(PI_MONTHLY_PASS.planKey, 'monthly-30d');
  assert.match(read('AGENTS.md'), /one-time Mainnet U2A Premium pass \(0\.0001 Pi \/ 30 days, manual renewal\)/);
});

test('subscription preview is bounded by official PiRC2 v1 limits and process-fee economics', () => {
  const panel = read('components/SubscriptionQuotePanel.tsx');
  assert.match(panel, /useState\('0\.0001'\)/);
  assert.match(panel, /parsedPeriods > 5/);
  assert.match(panel, /max="5"/);
  assert.match(panel, /under 180 days/);
  assert.match(panel, /5 monthly or 25 weekly/);
  assert.match(panel, /0\.01–0\.02 Pi/);
  assert.match(panel, /100–200× the price collected/);
  assert.match(panel, /not economically viable at this price/);
  assert.match(panel, /Preview only/);
  assert.doesNotMatch(panel, /1–120|max="120"/);
});

test('docs do not claim a non-existent enabling flag and state the Q1 2027 gates', () => {
  for (const rel of ['docs/PI_AI_MCP_FREE_TOOLS.md', 'docs/PI_NEXT_SUBMISSION_2027.md']) {
    const text = read(rel);
    assert.doesNotMatch(text, /behind (?:a )?(?:Testnet-only )?flags?\b/i, rel);
    assert.match(text, /hard-disabled/, rel);
  }
  const subs = read('docs/PI_SUBSCRIPTIONS_MAINNET_INTEGRATION.md');
  assert.match(subs, /Readiness update — 2027-01-01/);
  assert.match(subs, /Launchpad\/DEX\/AMM are announced for Mainnet in Q1 2027, not launched/);
  assert.match(subs, /PiRC2 subscriptions and x402 remain Testnet-only/);
  assert.match(subs, /Activation gates \(all required, in order\)/);
  assert.match(subs, /no fork, no token, no allowance, no `process` job, no x402 settlement/);
  assert.match(subs, /PFO remains internal/);
});

test('fr/id/vi gateway titles say usage/readiness, not PiRC1', () => {
  const view = read('components/ProtocolGatewayView.tsx');
  assert.doesNotMatch(view, /pirc1Title: '[^']*PiRC1/);
  assert.match(view, /pirc1Title: 'Utilisation et préparation à l’intégration'/);
  assert.match(view, /pirc1Title: 'Penggunaan dan kesiapan integrasi'/);
  assert.match(view, /pirc1Title: 'Mức sử dụng và mức sẵn sàng tích hợp'/);
});
