import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workspace = readFileSync(new URL('../components/ResearchWorkspace.tsx', import.meta.url), 'utf8');
const piCalculator = readFileSync(new URL('../components/ProjectEconomicsPanel.tsx', import.meta.url), 'utf8');
const pfoCalculator = readFileSync(new URL('../components/PFOPlanEconomicsPanel.tsx', import.meta.url), 'utf8');

test('workspace keeps the existing Pi cash-flow calculator and mounts a separate PFO point calculator', () => {
  assert.match(workspace, /import ProjectEconomicsPanel from '\.\/ProjectEconomicsPanel'/);
  assert.match(workspace, /import PFOPlanEconomicsPanel from '\.\/PFOPlanEconomicsPanel'/);
  assert.match(workspace, /<ProjectEconomicsPanel locale=\{locale\} \/>/);
  assert.match(workspace, /<PFOPlanEconomicsPanel locale=\{locale\} \/>/);
  assert.match(piCalculator, /grossRevenuePi/);
  assert.match(piCalculator, /no Pi payment or transaction is performed/i);
  assert.match(pfoCalculator, /computePlanEconomics/);
  assert.match(pfoCalculator, /internal application points/);
  assert.match(pfoCalculator, /does not convert PFO to Pi or fiat/i);
});

test('PFO estimate panel shows role suggestions and does not access the wallet or invoke a charge', () => {
  assert.match(pfoCalculator, /Suggested agent roles|أدوار الوكلاء المقترحة/);
  assert.doesNotMatch(pfoCalculator, /\\b(fetch|rpc|supabase|marketplace_rent|process_marketplace_rental)\\b/i);
});
