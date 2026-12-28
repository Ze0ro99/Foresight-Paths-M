import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Link Sentinel current documented checkout tariff matches the 300-stroop application price', async () => {
  const [contract, journal, pricing, readme] = await Promise.all([
    read('../docs/LINK_SENTINEL_PI_MICROPAYMENT.md'),
    read('../docs/PI_U2A_FINANCIAL_JOURNAL.md'),
    read('../docs/VERSIONED_SERVICE_PRICING_ENGINE.md'),
    read('../README.md'),
  ]);

  assert.match(contract, /Current code price for a new inspection:\*\* 0\.00003 Pi \(\*\*300 stroops\*\*\)/);
  assert.match(contract, /historic 500-stroop intents are preserved/i);
  assert.match(journal, /Link Sentinel.*new purchases.*300 stroops \/ 0\.00003 Pi/);
  assert.match(pricing, /Link Sentinel public URL inspection.*300 stroops = 0\.00003 Pi/);
  assert.match(pricing, /"amount_stroops": 300/);
  assert.match(pricing, /"amount_pi": "0\.00003"/);
  assert.match(readme, /Link Sentinel's \*\*current code price is 0\.00003 Pi \/ 300 stroops\*\*/);
});

test('Link Sentinel Mainnet checkout remains documented as blocked until DB constraint/RPC upgrade and Testnet acceptance', async () => {
  const [contract, matrix, recovery] = await Promise.all([
    read('../docs/LINK_SENTINEL_PI_MICROPAYMENT.md'),
    read('../docs/ENVIRONMENT_MATRIX.md'),
    read('../docs/MAINNET_RECOVERY_STATUS_20261228.md'),
  ]);

  for (const text of [contract, matrix, recovery]) {
    assert.match(text, /20261225194000_link_sentinel_price_300_stroops/);
    assert.match(text, /500/);
    assert.match(text, /300/);
  }
  assert.match(contract, /paymentViable=true/);
  assert.match(matrix, /PI_LINK_INSPECTION_PAYMENTS_ENABLED.*absent\/effective false/);
  assert.match(recovery, /amount_stroops = 500/);
});
