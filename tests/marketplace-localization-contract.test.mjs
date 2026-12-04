import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const panel = await readFile(new URL('../components/AgentMarketplacePanel.tsx', import.meta.url), 'utf8');
const dictionary = await readFile(new URL('../lib/marketplace-i18n.ts', import.meta.url), 'utf8');

test('marketplace UI resolves the current selected locale for controls and user messages', () => {
  assert.match(panel, /getMarketplaceCopy\(locale, key\)/);
  assert.match(panel, /create_agent'[\s\S]*?locale/);
  assert.match(panel, /governanceText\(locale/);
  assert.match(panel, /runText\(locale/);
  for (const locale of ['en', 'ar', 'fr', 'id', 'vi']) {
    assert.match(dictionary, new RegExp('^\\s*' + locale + ': \\{', 'm'));
  }
});

test('marketplace financial UI remains an estimate or preview and avoids charging users', () => {
  for (const key of ['previewOnly', 'businessPlanning', 'networkFeeWarning', 'noPlatformFee', 'noPayment']) {
    assert.ok(dictionary.includes(key), 'Missing marketplace release copy: ' + key);
  }
  assert.match(panel, /marketplace_rent_preview/);
  assert.match(panel, /Preview only/);
});
