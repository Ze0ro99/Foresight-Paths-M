import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PI_LINK_INSPECTION,
  isLinkInspectionPaymentEnabled,
  getLinkInspectionProductForAmount,
  getLinkInspectionPaymentGateway,
  validateLinkInspectionPayment,
  readPiServicePaymentIntent,
  recordPiServicePaymentIntent,
  reservePiServiceUsageCredit,
  consumePiServiceUsageCredit,
  releasePiServiceUsageReservation,
  listAvailablePiServiceUsageCredits,
} from '../lib/pi-service-payments.mjs';

const wallet = 'G' + 'A'.repeat(55);
const payment = {
  identifier: 'links-pay-12345678',
  user_uid: 'pi-user-link-123',
  amount: 0.00003,
  memo: PI_LINK_INSPECTION.memo,
  metadata: { ...PI_LINK_INSPECTION.metadata },
  to_address: wallet,
  direction: 'user_to_app',
  network: 'Pi Network',
  status: { developer_approved: false, developer_completed: false, cancelled: false },
  transaction: null,
};
const env = {
  SUPABASE_URL: 'https://zbnhrfndkonltgvwsiev.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_test_key',
};

test('0.00003 Pi is exactly 300 stroops and the link-inspection validator accepts it', () => {
  assert.equal(PI_LINK_INSPECTION.amountStroops, 300n);
  assert.equal(PI_LINK_INSPECTION.amountPi, '0.00003');
  assert.deepEqual(validateLinkInspectionPayment(payment, 'pi-user-link-123', wallet), { ok: true, error: null });
  assert.equal(validateLinkInspectionPayment({ ...payment, amount: 0.00005 }, 'pi-user-link-123', wallet).ok, false);
  const historicProduct = getLinkInspectionProductForAmount(500);
  assert.equal(historicProduct.amountPi, '0.00005');
  assert.equal(validateLinkInspectionPayment({ ...payment, amount: 0.00005 }, 'pi-user-link-123', wallet, payment.identifier, 'Pi Network', historicProduct).ok, true);
});

test('rejects wrong amount, direction, network, user, memo, product metadata and app wallet', () => {
  assert.equal(validateLinkInspectionPayment({ ...payment, amount: 0.0001 }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, amount: 0.000005 }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, direction: 'app_to_user' }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, network: 'Pi Testnet' }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, user_uid: 'someone-else' }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, memo: 'Premium' }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, metadata: { ...payment.metadata, productKey: 'monthly-30d' } }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, to_address: 'G' + 'B'.repeat(55) }, 'pi-user-link-123', wallet).ok, false);
  assert.equal(validateLinkInspectionPayment({ ...payment, status: { ...payment.status, cancelled: true } }, 'pi-user-link-123', wallet).ok, false);
});

test('rejects a Pi payment DTO whose identifier differs from the requested payment', () => {
  assert.equal(validateLinkInspectionPayment(payment, 'pi-user-link-123', wallet, 'different-payment-123').ok, false);
});

test('Link Sentinel checkout fails closed unless its network-specific flag is explicitly true', () => {
  assert.equal(isLinkInspectionPaymentEnabled({}), false);
  assert.equal(isLinkInspectionPaymentEnabled({ PI_NETWORK: 'Pi Network' }), false);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Pi Network',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: '',
  }), false);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Pi Network',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: 'false',
  }), false);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Pi Network',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
  }), true);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Pi Testnet',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
  }), false);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Pi Testnet',
    PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
  }), true);
  assert.equal(isLinkInspectionPaymentEnabled({
    PI_NETWORK: 'Unsupported Network',
    PI_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
    PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED: 'true',
  }), false);
});

test('service payment readiness does not require Premium entitlement-ledger flags', () => {
  const gateway = getLinkInspectionPaymentGateway({
    PI_NETWORK: 'Pi Network',
    PI_SANDBOX_MODE: 'false',
    NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
    PI_MAINNET_APP_ENABLED: 'true',
    PI_APP_SESSION_SECRET: 's'.repeat(40),
    PI_APP_VALIDATION_KEY: 'test-validation-key',
    PI_MAINNET_PAYMENTS_ENABLED: 'true',
    PI_MAINNET_PAYMENTS_APPROVED: 'true',
    PI_API_KEY: 'pi-test-api-key',
    PI_APP_WALLET_ADDRESS: wallet,
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
  });
  assert.equal(gateway.ready, true);
  assert.equal(gateway.config.configured, false);
  assert.equal(gateway.config.entitlementLedgerEnabled, false);
});

test('rejects a Pi payment DTO whose identifier differs from the requested payment', () => {
  assert.equal(validateLinkInspectionPayment(payment, 'pi-user-link-123', wallet, 'different-payment-123').ok, false);
});



test('reads an approved one-time service payment only for its owner and exact product', async () => {
  let requestedUrl = '';
  const intent = await readPiServicePaymentIntent({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    env,
    fetchImpl: async (url, options) => {
      requestedUrl = String(url);
      assert.equal(options.method, 'GET');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.headers.apikey, env.SUPABASE_SECRET_KEY);
      return new Response(JSON.stringify([{
        payment_id: payment.identifier,
        owner_pi_uid: 'pi-user-link-123',
        service_key: 'link-inspection',
        network: 'Pi Network',
        amount_stroops: 500,
        receiving_wallet_address: wallet,
        payment_metadata: { ...PI_LINK_INSPECTION.metadata },
        status: 'approved',
        txid: null,
        consumed_at: '2026-12-16T12:00:00Z',
        consumed_request_id: '123e4567-e89b-42d3-a456-426614174000',
        consumed_target_sha256: 'c'.repeat(64),
      }]), { status: 200 });
    },
  });
  assert.equal(intent.status, 'approved');
  assert.equal(intent.amountStroops, 500);
  assert.equal(intent.consumedRequestId, '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(intent.consumedTargetSha256, 'c'.repeat(64));
  assert.match(requestedUrl, /pi_service_payment_intents/);
  assert.match(requestedUrl, /owner_pi_uid=eq\.pi-user-link-123/);
  assert.match(requestedUrl, /service_key=eq\.link-inspection/);
});

test('records the server-verified completed payment through the privileged RPC', async () => {
  let requestedUrl = '';
  let sentBody;
  const result = await recordPiServicePaymentIntent({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    status: 'completed',
    txid: 'a'.repeat(64),
    walletAddress: wallet,
    metadata: payment.metadata,
    env,
    fetchImpl: async (url, options) => {
      requestedUrl = String(url);
      sentBody = JSON.parse(options.body);
      assert.equal(options.method, 'POST');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.headers.apikey, env.SUPABASE_SECRET_KEY);
      return new Response(JSON.stringify([{
        ok: true, idempotent: false, payment_id: payment.identifier, status: 'completed',
      }]), { status: 200 });
    },
  });
  assert.match(requestedUrl, /rpc\/record_pi_service_payment_intent$/);
  assert.equal(sentBody.p_status, 'completed');
  assert.equal(sentBody.p_service_key, undefined);
  assert.equal(sentBody.p_metadata.productKey, 'link-inspection');
  assert.equal(sentBody.p_network, 'Pi Network');
  assert.equal(result.status, 'completed');
});


test('records an isolated Pi Testnet receipt using its Testnet app identity and network', async () => {
  const testnetProduct = {
    ...PI_LINK_INSPECTION,
    metadata: { ...PI_LINK_INSPECTION.metadata, app: 'foresight-paths-testnet' },
  };
  let sentBody;
  const result = await recordPiServicePaymentIntent({
    uid: 'pi-user-link-123',
    paymentId: 'testnet-pay-123456',
    status: 'completed',
    txid: 'b'.repeat(64),
    walletAddress: wallet,
    metadata: testnetProduct.metadata,
    env: {
      ...env,
      PI_NETWORK: 'Pi Testnet',
      NEXT_PUBLIC_PI_NETWORK: 'Pi Testnet',
      PI_MAINNET_APP_ENABLED: 'false',
      PI_SANDBOX_MODE: 'false',
      NEXT_PUBLIC_PI_SANDBOX_MODE: 'false',
      SUPABASE_URL: 'https://mlrbbnjoczpfmbgewgrm.supabase.co',
    },
    product: testnetProduct,
    network: 'Pi Testnet',
    fetchImpl: async (_url, options) => {
      sentBody = JSON.parse(options.body);
      return new Response(JSON.stringify([{
        ok: true, idempotent: false, payment_id: 'testnet-pay-123456', status: 'completed',
      }]), { status: 200 });
    },
  });
  assert.equal(sentBody.p_network, 'Pi Testnet');
  assert.equal(sentBody.p_metadata.app, 'foresight-paths-testnet');
  assert.equal(result.status, 'completed');
});

test('usage consumption is scoped to the verified owner, payment, request and target fingerprint', async () => {
  const requestId = '123e4567-e89b-42d3-a456-426614174000';
  const targetHash = 'b'.repeat(64);
  let requestedUrl = '';
  let sentBody;
  const result = await consumePiServiceUsageCredit({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    requestId,
    targetHash,
    env,
    fetchImpl: async (url, options) => {
      requestedUrl = String(url);
      sentBody = JSON.parse(options.body);
      return new Response(JSON.stringify([{ ok: true, status: 'consumed', idempotent: false }]), { status: 200 });
    },
  });
  assert.match(requestedUrl, /rpc\/consume_pi_service_usage_credit$/);
  assert.equal(sentBody.p_pi_uid, 'pi-user-link-123');
  assert.equal(sentBody.p_payment_id, payment.identifier);
  assert.equal(sentBody.p_service_key, 'link-inspection');
  assert.equal(sentBody.p_request_id, requestId);
  assert.equal(sentBody.p_target_sha256, targetHash);
  assert.deepEqual(result, { ok: true, status: 'consumed', idempotent: false });
});

test('reserves a completed credit atomically for one request and target', async () => {
  const requestId = '123e4567-e89b-42d3-a456-426614174000';
  const targetHash = 'a'.repeat(64);
  let requestedUrl = '';
  let sentBody;
  const result = await reservePiServiceUsageCredit({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    requestId,
    targetHash,
    env,
    fetchImpl: async (url, options) => {
      requestedUrl = String(url);
      sentBody = JSON.parse(options.body);
      return new Response(JSON.stringify([{
        ok: true, status: 'reserved', idempotent: false, retry_after_seconds: 45,
      }]), { status: 200 });
    },
  });
  assert.match(requestedUrl, /rpc\/reserve_pi_service_usage_credit$/);
  assert.equal(sentBody.p_request_id, requestId);
  assert.equal(sentBody.p_target_sha256, targetHash);
  assert.equal(sentBody.p_reservation_seconds, 45);
  assert.deepEqual(result, { ok: true, status: 'reserved', idempotent: false, retryAfterSeconds: 45 });
});

test('releases an inspection reservation after a failed scan without consuming its credit', async () => {
  const requestId = '123e4567-e89b-42d3-a456-426614174000';
  const targetHash = 'a'.repeat(64);
  let requestedUrl = '';
  const result = await releasePiServiceUsageReservation({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    requestId,
    targetHash,
    env,
    fetchImpl: async (url) => {
      requestedUrl = String(url);
      return new Response(JSON.stringify([{ ok: true, released: true }]), { status: 200 });
    },
  });
  assert.match(requestedUrl, /rpc\/release_pi_service_usage_reservation$/);
  assert.deepEqual(result, { ok: true, released: true });
});

test('lists only unconsumed credits from the owner-scoped service ledger', async () => {
  let requestedUrl = '';
  const credits = await listAvailablePiServiceUsageCredits({
    uid: 'pi-user-link-123',
    env,
    fetchImpl: async (url, options) => {
      requestedUrl = String(url);
      assert.equal(options.method, 'GET');
      return new Response(JSON.stringify([
        { payment_id: payment.identifier, completed_at: '2026-12-15T12:00:00Z' },
      ]), { status: 200 });
    },
  });
  assert.match(requestedUrl, /status=eq.completed/);
  assert.match(requestedUrl, /consumed_at=is.null/);
  assert.deepEqual(credits, [{ paymentId: payment.identifier, completedAt: '2026-12-15T12:00:00Z' }]);
});

test('does not use a public-only Supabase key for private service-payment ledger access', async () => {
  let called = false;
  await assert.rejects(readPiServicePaymentIntent({
    uid: 'pi-user-link-123',
    paymentId: payment.identifier,
    env: {
      SUPABASE_URL: env.SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    },
    fetchImpl: async () => { called = true; throw new Error('must not call'); },
  }), /private link-inspection payment ledger/i);
  assert.equal(called, false);
});
