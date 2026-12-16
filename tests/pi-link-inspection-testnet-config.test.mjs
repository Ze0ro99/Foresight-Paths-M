import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLinkInspectionPaymentGateway,
  getLinkInspectionRuntimeConfig,
  validateLinkInspectionPayment,
  isLinkInspectionPaymentEnabled,
} from '../lib/pi-service-payments.mjs';

const wallet = 'G' + 'T'.repeat(55);

test('Testnet runtime selects only Testnet API, wallet, and Supabase credentials', () => {
  const config = getLinkInspectionRuntimeConfig({
    PI_NETWORK: 'Pi Testnet',
    PI_TESTNET_API_KEY: 'testnet-platform-key',
    PI_API_KEY: 'mainnet-platform-key-must-not-be-used',
    PINETWORK_API_KEY: 'legacy-mainnet-key-must-not-be-used',
    PI_TESTNET_APP_WALLET_ADDRESS: wallet,
    PI_APP_WALLET_ADDRESS: 'G' + 'M'.repeat(55),
    PI_TESTNET_SUPABASE_URL: 'https://testnet-project.supabase.co',
    PI_TESTNET_SUPABASE_SECRET_KEY: 'sb_secret_testnet_only',
    SUPABASE_URL: 'https://mainnet-project.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_mainnet_must_not_be_used',
  });
  assert.equal(config.network, 'Pi Testnet');
  assert.equal(config.env.PI_API_KEY, 'testnet-platform-key');
  assert.equal(config.env.PINETWORK_API_KEY, '');
  assert.equal(config.env.PI_APP_WALLET_ADDRESS, wallet);
  assert.equal(config.env.SUPABASE_URL, 'https://testnet-project.supabase.co');
  assert.equal(config.env.SUPABASE_SECRET_KEY, 'sb_secret_testnet_only');
  assert.equal(config.product.metadata.app, 'foresight-paths-testnet');
});

test('Testnet payment gateway fails closed until every isolated gate and credential is present', () => {
  const base = {
    PI_NETWORK: 'Pi Testnet',
    NEXT_PUBLIC_PI_NETWORK: 'Pi Testnet',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
    PI_DIRECT_TESTNET_ENABLED: 'true',
    PI_TESTNET_APP_ENABLED: 'true',
    PI_TESTNET_PAYMENTS_ENABLED: 'true',
    PI_TESTNET_PAYMENTS_APPROVED: 'true',
    PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
    PI_TESTNET_API_KEY: 'testnet-platform-key',
    PI_TESTNET_APP_WALLET_ADDRESS: wallet,
    PI_TESTNET_SUPABASE_URL: 'https://testnet-project.supabase.co',
    PI_TESTNET_SUPABASE_SECRET_KEY: 'sb_secret_testnet_only',
    PI_TESTNET_LINK_INSPECTION_APP_KEY: 'foresight-paths-testnet',
    NEXT_PUBLIC_PI_LINK_INSPECTION_APP_KEY: 'foresight-paths-testnet',
  };
  const ready = getLinkInspectionPaymentGateway(base);
  assert.equal(ready.ready, true);
  assert.equal(ready.network, 'Pi Testnet');
  assert.equal(ready.config.apiKey, 'testnet-platform-key');
  assert.equal(ready.config.network, 'Pi Testnet');

  const sandboxReady = getLinkInspectionPaymentGateway({
    ...base,
    PI_SANDBOX_MODE: 'true',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'true',
    PI_DIRECT_TESTNET_ENABLED: 'false',
  });
  assert.equal(sandboxReady.ready, true);

  // Pausing new sales must not disable reconciliation of an already-approved Testnet payment.
  const salesPaused = getLinkInspectionPaymentGateway({ ...base, PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED: 'false' });
  assert.equal(salesPaused.ready, true);
  assert.equal(isLinkInspectionPaymentEnabled({ ...base, PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED: 'false' }), false);

  const mismatch = getLinkInspectionPaymentGateway({
    ...base,
    NEXT_PUBLIC_PI_LINK_INSPECTION_APP_KEY: 'foresight-paths-mainnet',
  });
  assert.equal(mismatch.ready, false);

  const directWithoutApproval = getLinkInspectionPaymentGateway({ ...base, PI_DIRECT_TESTNET_ENABLED: 'false' });
  assert.equal(directWithoutApproval.ready, false);

  const noTestnetSecret = getLinkInspectionPaymentGateway({
    ...base,
    PI_TESTNET_API_KEY: '',
    PI_TESTNET_SUPABASE_SECRET_KEY: '',
  });
  assert.equal(noTestnetSecret.ready, false);
  assert.equal(noTestnetSecret.config.apiKey, '');
});

test('payment validator accepts only the selected Pi network and product metadata', () => {
  const product = {
    amountStroops: 300n,
    amountPi: '0.00003',
    memo: 'Foresight Paths — Link inspection',
    metadata: {
      app: 'foresight-paths-testnet',
      productKey: 'link-inspection',
      serviceKey: 'link-inspection',
      schemaVersion: 1,
    },
  };
  const payment = {
    identifier: 'testnet-links-12345678',
    user_uid: 'pi-user-testnet',
    amount: 0.00003,
    memo: product.memo,
    metadata: product.metadata,
    to_address: wallet,
    direction: 'user_to_app',
    network: 'Pi Testnet',
    status: { cancelled: false },
    transaction: null,
  };
  assert.equal(validateLinkInspectionPayment(payment, 'pi-user-testnet', wallet, payment.identifier, 'Pi Testnet', product).ok, true);
  assert.equal(validateLinkInspectionPayment(payment, 'pi-user-testnet', wallet, payment.identifier, 'Pi Network', product).ok, false);
});


test('Pi SDK initialization follows the public Sandbox setting instead of forcing Mainnet mode', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../lib/pi-sdk-client.ts', import.meta.url), 'utf8');
  assert.match(source, /process\.env\.NEXT_PUBLIC_PI_SANDBOX_MODE === 'true'/);
  assert.match(source, /window\.Pi\.init\(\{ version: '2\.0', sandbox \}\)/);
});
