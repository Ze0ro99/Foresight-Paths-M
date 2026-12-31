import { amountToStroops, getPiPaymentConfiguration, PiPaymentError } from './pi-mainnet-payments.mjs';
import { getPiGatewayReadiness } from './pi-readiness.mjs';
import { getSupabaseServerKeyKind } from './supabase-server-headers.mjs';
export { PiPaymentError };

export const PI_LINK_INSPECTION = Object.freeze({
  serviceKey: 'link-inspection',
  amountPi: '0.00003',
  amountNumber: 0.00003,
  amountStroops: 300n,
  memo: 'Foresight Paths — Link inspection',
  metadata: Object.freeze({
    app: /** @type {string} */ ('foresight-paths-mainnet'),
    productKey: 'link-inspection',
    serviceKey: 'link-inspection',
    schemaVersion: 1,
  }),
});

/**
 * @typedef {Omit<typeof PI_LINK_INSPECTION, 'amountPi' | 'amountNumber' | 'amountStroops'> & {
 *   amountPi: string;
 *   amountNumber: number;
 *   amountStroops: bigint;
 * }} LinkInspectionProduct
 */

/**
 * Select the previous tariff only when reconciling a matching persisted intent.
 * New checkout always uses PI_LINK_INSPECTION (300 stroops).
 */
/**
 * @param {number | string | bigint | null | undefined} amountStroops
 * @param {LinkInspectionProduct} [product=PI_LINK_INSPECTION]
 * @returns {LinkInspectionProduct}
 */
export function getLinkInspectionProductForAmount(amountStroops, product = PI_LINK_INSPECTION) {
  if (Number(amountStroops) !== 500) return product;
  return Object.freeze({
    ...product,
    amountPi: '0.00005',
    amountNumber: 0.00005,
    amountStroops: 500n,
  });
}

export function getLinkInspectionRuntimeConfig(env = process.env) {
  const network = typeof env.PI_NETWORK === 'string' && env.PI_NETWORK.trim()
    ? env.PI_NETWORK.trim()
    : 'Pi Network';

  if (network === 'Pi Network') return { network, env, product: PI_LINK_INSPECTION };

  if (network === 'Pi Testnet') {
    // Testnet values are deliberately isolated: never fall back to Mainnet keys or DB.
    const testnetEnv = {
      ...env,
      PI_NETWORK: 'Pi Testnet',
      PI_API_KEY: typeof env.PI_TESTNET_API_KEY === 'string' ? env.PI_TESTNET_API_KEY.trim() : '',
      PINETWORK_API_KEY: '',
      PI_APP_WALLET_ADDRESS: typeof env.PI_TESTNET_APP_WALLET_ADDRESS === 'string' ? env.PI_TESTNET_APP_WALLET_ADDRESS.trim() : '',
      PI_APP_SESSION_SECRET: typeof env.PI_TESTNET_APP_SESSION_SECRET === 'string' ? env.PI_TESTNET_APP_SESSION_SECRET.trim() : '',
      PI_APP_VALIDATION_KEY: typeof env.PI_TESTNET_APP_VALIDATION_KEY === 'string' ? env.PI_TESTNET_APP_VALIDATION_KEY.trim() : '',
      SUPABASE_URL: typeof env.PI_TESTNET_SUPABASE_URL === 'string' ? env.PI_TESTNET_SUPABASE_URL.trim() : '',
      NEXT_PUBLIC_SUPABASE_URL: typeof env.PI_TESTNET_SUPABASE_URL === 'string' ? env.PI_TESTNET_SUPABASE_URL.trim() : '',
      SUPABASE_SECRET_KEY: typeof env.PI_TESTNET_SUPABASE_SECRET_KEY === 'string' ? env.PI_TESTNET_SUPABASE_SECRET_KEY.trim() : '',
      SUPABASE_SERVICE_ROLE_KEY: typeof env.PI_TESTNET_SUPABASE_SERVICE_ROLE_KEY === 'string' ? env.PI_TESTNET_SUPABASE_SERVICE_ROLE_KEY.trim() : '',
    };
    const appKey = typeof env.PI_TESTNET_LINK_INSPECTION_APP_KEY === 'string' && env.PI_TESTNET_LINK_INSPECTION_APP_KEY.trim()
      ? env.PI_TESTNET_LINK_INSPECTION_APP_KEY.trim()
      : 'foresight-paths-testnet';
    const product = Object.freeze({
      ...PI_LINK_INSPECTION,
      metadata: Object.freeze({ ...PI_LINK_INSPECTION.metadata, app: appKey }),
    });
    return { network, env: testnetEnv, product };
  }

  // Unknown network names are denied and stripped of usable payment/database credentials.
  return {
    network: 'unsupported',
    env: { ...env, PI_API_KEY: '', PINETWORK_API_KEY: '', PI_APP_WALLET_ADDRESS: '',
      SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '' },
    product: PI_LINK_INSPECTION,
  };
}

export function isLinkInspectionPaymentEnabled(env = process.env) {
  const network = typeof env.PI_NETWORK === 'string' && env.PI_NETWORK.trim() ? env.PI_NETWORK.trim() : 'Pi Network';
  if (network === 'Pi Testnet') return env.PI_TESTNET_LINK_INSPECTION_PAYMENTS_ENABLED === 'true';
  // Fail closed on both networks. Missing environment variables and owner
  // approval notes are not permission to offer checkout; only an explicit
  // network-specific true value may enable the corresponding environment.
  if (network === 'Pi Network') return env.PI_LINK_INSPECTION_PAYMENTS_ENABLED === 'true';
  return false;
}

/** Resolve exactly one registered Pi app/network without cross-network credential fallback. */
export function getLinkInspectionPaymentGateway(env = process.env) {
  const runtime = getLinkInspectionRuntimeConfig(env);
  if (runtime.network === 'Pi Network') {
    const readiness = getPiGatewayReadiness(runtime.env);
    const config = getPiPaymentConfiguration(runtime.env);
    const ready = readiness.mainnetIdentityReady === true &&
      readiness.paymentFlagEnabled === true &&
      readiness.mainnetPaymentsApproved === true &&
      readiness.piApiKeyConfigured === true &&
      readiness.piAppWalletAddressConfigured === true &&
      (runtime.env.PI_D1_SERVICE_LEDGER_ENABLED === 'true' || readiness.ledgerConfigured === true) &&
      typeof config.apiKey === 'string' && config.apiKey.length > 0 &&
      typeof config.walletAddress === 'string' && /^G[A-Z2-7]{55}$/.test(config.walletAddress);
    return { ready, config, ...runtime };
  }

  if (runtime.network === 'Pi Testnet') {
    const scoped = runtime.env;
    const supabaseUrl = scoped.SUPABASE_URL || '';
    const supabaseKey = scoped.SUPABASE_SECRET_KEY || scoped.SUPABASE_SERVICE_ROLE_KEY || '';
    const keyKind = getSupabaseServerKeyKind(supabaseKey);
    const expectedAppKey = env.PI_TESTNET_LINK_INSPECTION_APP_KEY || 'foresight-paths-testnet';
    const clientAppKey = env.NEXT_PUBLIC_PI_LINK_INSPECTION_APP_KEY || '';
    const sandboxSettingsMatch = env.PI_SANDBOX_MODE === env.NEXT_PUBLIC_PI_SANDBOX_MODE &&
      ['true', 'false'].includes(env.PI_SANDBOX_MODE);
    const directTestnetModeValid = env.PI_SANDBOX_MODE === 'false' && env.PI_DIRECT_TESTNET_ENABLED === 'true';
    const sdkModeValid = env.NEXT_PUBLIC_PI_NETWORK === 'Pi Testnet' && sandboxSettingsMatch &&
      (env.PI_SANDBOX_MODE === 'true' || directTestnetModeValid);
    const config = {
      apiKey: scoped.PI_API_KEY || '',
      walletAddress: scoped.PI_APP_WALLET_ADDRESS || '',
      network: 'Pi Testnet',
      configured: Boolean(scoped.PI_API_KEY && /^G[A-Z2-7]{55}$/.test(scoped.PI_APP_WALLET_ADDRESS)),
    };
    const ready =
      env.PI_TESTNET_APP_ENABLED === 'true' &&
      env.PI_TESTNET_PAYMENTS_ENABLED === 'true' &&
      env.PI_TESTNET_PAYMENTS_APPROVED === 'true' &&
      sdkModeValid && expectedAppKey === clientAppKey &&
      Boolean(scoped.PI_API_KEY) &&
      /^G[A-Z2-7]{55}$/.test(scoped.PI_APP_WALLET_ADDRESS) &&
      /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl) &&
      (keyKind === 'secret_key' || keyKind === 'legacy_service_role_jwt');
    return { ready, config, ...runtime };
  }

  return { ready: false, config: { apiKey: '', walletAddress: '', configured: false }, ...runtime };
}

/**
 * @param {LinkInspectionProduct} [product=PI_LINK_INSPECTION]
 */
export function validateLinkInspectionPayment(payment, expectedUid, expectedWalletAddress = '', expectedPaymentId = '', expectedNetwork = 'Pi Network', product = PI_LINK_INSPECTION) {
  if (!payment || typeof payment !== 'object') {
    return { ok: false, error: 'Pi returned an invalid link-inspection payment.' };
  }
  if (typeof payment.identifier !== 'string' || !/^[A-Za-z0-9_-]{8,160}$/.test(payment.identifier) ||
      (expectedPaymentId && payment.identifier !== expectedPaymentId)) {
    return { ok: false, error: 'The Pi payment identifier is missing or invalid.' };
  }
  if (typeof expectedUid !== 'string' || !expectedUid || payment.user_uid !== expectedUid) {
    return { ok: false, error: 'This payment belongs to a different Pi account.' };
  }
  if (payment.direction !== 'user_to_app') {
    return { ok: false, error: 'Only Pioneer-to-app payments are accepted for link inspection.' };
  }
  if (payment.network !== expectedNetwork) {
    return { ok: false, error: 'The link-inspection payment was made on the wrong Pi network.' };
  }
  if (amountToStroops(payment.amount) !== product.amountStroops) {
    return { ok: false, error: 'The payment amount does not match the ' + product.amountPi + ' Pi link-inspection price.' };
  }
  if (payment.memo !== product.memo) {
    return { ok: false, error: 'The payment memo does not match the link-inspection service.' };
  }
  const metadata = payment.metadata && typeof payment.metadata === 'object' ? payment.metadata : {};
  if (
    metadata.app !== product.metadata.app ||
    metadata.productKey !== product.metadata.productKey ||
    metadata.serviceKey !== product.metadata.serviceKey ||
    Number(metadata.schemaVersion) !== product.metadata.schemaVersion
  ) {
    return { ok: false, error: 'The payment metadata does not match the link-inspection service.' };
  }
  if (
    payment.status?.cancelled === true ||
    payment.status?.user_cancelled === true ||
    payment.status?.developer_cancelled === true
  ) {
    return { ok: false, error: 'The link-inspection payment was cancelled.' };
  }
  if (expectedWalletAddress && payment.to_address !== expectedWalletAddress) {
    return { ok: false, error: 'The payment was sent to a wallet that is not configured for this app.' };
  }
  return { ok: true, error: null };
}

function validateServicePaymentIdentity({ uid, paymentId }) {
  if (typeof uid !== 'string' || uid.trim().length < 3 || uid.length > 160 ||
      typeof paymentId !== 'string' || !/^[A-Za-z0-9_-]{8,160}$/.test(paymentId)) {
    throw new PiPaymentError('A valid Pi account and payment identifier are required.', 400);
  }
}

async function resolveD1ServiceLedger() {
  try {
    const { resolveD1ServiceUsageLedger } = await import('./db/pi-d1-service-runtime.mjs');
    return await resolveD1ServiceUsageLedger();
  } catch {
    return { enabled: false, ready: false, ledger: null };
  }
}

async function getPrivateSupabaseConfig(env = process.env) {
  const {
    getSupabaseServerHeaders,
    getSupabaseServerKey,
    getSupabaseServerKeyKind,
    getSupabaseServerUrl,
  } = await import('./supabase-server-headers.mjs');
  const base = getSupabaseServerUrl(env);
  const key = getSupabaseServerKey(env);
  const keyKind = getSupabaseServerKeyKind(key);
  if (!base || !key || (keyKind !== 'secret_key' && keyKind !== 'legacy_service_role_jwt')) {
    throw new PiPaymentError('The private link-inspection payment ledger is unavailable.', 503);
  }
  return {
    base: base.replace(/\/$/, ''),
    key,
    headers: getSupabaseServerHeaders(key),
  };
}

export async function isPiServiceUsageLedgerReady(env = process.env, fetchImpl = fetch) {
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) return d1.ready;
  try {
    const config = await getPrivateSupabaseConfig(env);
    const response = await fetchImpl(config.base + '/rest/v1/rpc/pi_service_usage_ledger_ready', {
      method: 'POST',
      headers: { ...config.headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = await response.json().catch(() => false);
    return result === true || (Array.isArray(result) && result[0] === true);
  } catch {
    return false;
  }
}

export async function readPiServicePaymentIntent({ uid, paymentId, env = process.env, fetchImpl = fetch, product = PI_LINK_INSPECTION }) {
  validateServicePaymentIdentity({ uid, paymentId });
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try {
      const intent = await d1.ledger.readPaymentIntent(paymentId, uid);
      if (intent && Number(intent.amountStroops) !== Number(PI_LINK_INSPECTION.amountStroops)) {
        throw new PiPaymentError(
          'The D1 Link Sentinel ledger cannot reconcile a historic 500-stroop receipt until that receipt is imported.',
          503,
        );
      }
      return intent;
    } catch (error) {
      throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 service payment record could not be read.', 503);
    }
  }
  const config = await getPrivateSupabaseConfig(env);
  const query = new URLSearchParams({
    select: 'payment_id,owner_pi_uid,service_key,amount_stroops,network,receiving_wallet_address,payment_metadata,status,txid,consumed_at,consumed_request_id,consumed_target_sha256',
    payment_id: 'eq.' + paymentId,
    owner_pi_uid: 'eq.' + uid,
    service_key: 'eq.' + product.serviceKey,
    network: 'eq.' + (env.PI_NETWORK || 'Pi Network'),
    limit: '1',
  });
  let response;
  try {
    response = await fetchImpl(config.base + '/rest/v1/pi_service_payment_intents?' + query.toString(), {
      method: 'GET',
      headers: { ...config.headers, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new PiPaymentError('The link-inspection payment record could not be read. Retry reconciliation.', 503);
  }
  if (!response.ok) {
    throw new PiPaymentError('The private link-inspection payment ledger rejected the lookup.', 503);
  }
  const rows = await response.json().catch(() => null);
  if (!Array.isArray(rows)) throw new PiPaymentError('The link-inspection payment ledger returned an invalid response.', 503);
  if (rows.length === 0) return null;
  if (rows.length !== 1) throw new PiPaymentError('The link-inspection payment lookup is ambiguous.', 409);
  const row = rows[0];
  const metadata = row?.payment_metadata;
  const storedProduct = getLinkInspectionProductForAmount(row?.amount_stroops, product);
  if (
    !row ||
    row.payment_id !== paymentId ||
    row.owner_pi_uid !== uid ||
    row.service_key !== storedProduct.serviceKey ||
    row.network !== (env.PI_NETWORK || 'Pi Network') ||
    Number(row.amount_stroops) !== Number(storedProduct.amountStroops) ||
    typeof row.receiving_wallet_address !== 'string' ||
    !/^G[A-Z2-7]{55}$/.test(row.receiving_wallet_address) ||
    !metadata ||
    typeof metadata !== 'object' ||
    Array.isArray(metadata) ||
    metadata.app !== storedProduct.metadata.app ||
    metadata.productKey !== storedProduct.metadata.productKey ||
    metadata.serviceKey !== storedProduct.metadata.serviceKey ||
    Number(metadata.schemaVersion) !== storedProduct.metadata.schemaVersion ||
    !['approved', 'completed'].includes(row.status)
  ) {
    throw new PiPaymentError('The stored payment intent does not match the link-inspection product.', 409);
  }
  return {
    paymentId: row.payment_id,
    ownerPiUid: row.owner_pi_uid,
    serviceKey: row.service_key,
    network: row.network,
    amountStroops: Number(row.amount_stroops),
    receivingWalletAddress: row.receiving_wallet_address,
    metadata,
    status: row.status,
    txid: row.txid,
    consumedAt: typeof row.consumed_at === 'string' ? row.consumed_at : null,
    consumedRequestId: typeof row.consumed_request_id === 'string' ? row.consumed_request_id : null,
    consumedTargetSha256: typeof row.consumed_target_sha256 === 'string' ? row.consumed_target_sha256 : null,
  };
}

/**
 * @param {{
 *   uid: string,
 *   paymentId: string,
 *   status: 'approved' | 'completed',
 *   txid?: string | null,
 *   walletAddress: string,
 *   env?: NodeJS.ProcessEnv,
 *   product?: LinkInspectionProduct,
 *   network?: string,
 *   metadata?: LinkInspectionProduct['metadata'],
 *   senderWalletAddress?: string,
 *   direction?: string,
 *   amountStroops?: number,
 *   memo?: string,
 *   developerApproved?: boolean,
 *   developerCompleted?: boolean,
 *   transactionVerified?: boolean,
 *   transactionObjectVerified?: boolean,
 *   completedAt?: string,
 *   verifiedAt?: string,
 *   fetchImpl?: typeof fetch
 * }} options
 */
export async function recordPiServicePaymentIntent({
  uid,
  paymentId,
  status,
  txid = null,
  walletAddress,
  env = process.env,
  product = PI_LINK_INSPECTION,
  network = env.PI_NETWORK || 'Pi Network',
  metadata = product.metadata,
  senderWalletAddress = '',
  direction = 'user_to_app',
  amountStroops = Number(product.amountStroops),
  memo = product.memo,
  developerApproved = status === 'approved' || status === 'completed',
  developerCompleted = status === 'completed',
  transactionVerified = status === 'completed',
  transactionObjectVerified = status === 'completed',
  completedAt = new Date().toISOString(),
  verifiedAt = new Date().toISOString(),
  fetchImpl = fetch,
}) {
  validateServicePaymentIdentity({ uid, paymentId });
  if (!['approved', 'completed'].includes(status)) {
    throw new PiPaymentError('Invalid link-inspection payment status.', 400);
  }
  if (!['Pi Network', 'Pi Testnet'].includes(network)) {
    throw new PiPaymentError('The Link Sentinel payment network is unsupported.', 400);
  }
  if (typeof walletAddress !== 'string' || !/^G[A-Z2-7]{55}$/.test(walletAddress)) {
    throw new PiPaymentError('The verified app receiving wallet is invalid.', 400);
  }
  if (status === 'completed' && (typeof txid !== 'string' || !/^[A-Za-z0-9a-fA-F]{32,160}$/.test(txid))) {
    throw new PiPaymentError('A verified transaction ID is required to complete this payment.', 400);
  }
  if (status === 'approved' && txid !== null) {
    throw new PiPaymentError('An approved payment cannot yet have a completion transaction ID.', 400);
  }
  if (
    !metadata ||
    metadata.app !== product.metadata.app ||
    metadata.productKey !== product.metadata.productKey ||
    metadata.serviceKey !== product.metadata.serviceKey ||
    Number(metadata.schemaVersion) !== product.metadata.schemaVersion
  ) {
    throw new PiPaymentError('The verified Pi payment metadata is invalid.', 422);
  }

  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) {
      throw new PiPaymentError('The isolated D1 service ledger is enabled but not ready. No service credit was issued.', 503);
    }
    if (Number(amountStroops) !== Number(PI_LINK_INSPECTION.amountStroops)) {
      throw new PiPaymentError(
        'A historic 500-stroop Link Sentinel receipt cannot be completed in D1 until its legacy receipt is imported.',
        503,
      );
    }
    const input = {
      piUid: uid,
      paymentId,
      senderWalletAddress,
      receivingWalletAddress: walletAddress,
      network,
      direction,
      serviceKey: metadata.serviceKey,
      amountStroops,
      memo,
      metadata,
      developerApproved,
      developerCompleted,
      transactionVerified,
      transactionObjectVerified,
      txid,
      completedAt,
      verifiedAt,
    };
    try {
      const result = status === 'approved'
        ? await d1.ledger.recordApprovedIntent(input)
        : await d1.ledger.recordCompletedPayment(input);
      return { status: result.status, idempotent: result.idempotent === true, paymentId, ledger: 'cloudflare_d1', journal: result.journal };
    } catch (error) {
      const statusCode = error instanceof Error && 'status' in error && typeof error.status === 'number' ? error.status : 503;
      throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 service-payment ledger rejected the record.', statusCode);
    }
  }

  const config = await getPrivateSupabaseConfig(env);
  let response;
  try {
    response = await fetchImpl(config.base + '/rest/v1/rpc/record_pi_service_payment_intent', {
      method: 'POST',
      headers: { ...config.headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        p_pi_uid: uid,
        p_payment_id: paymentId,
        p_status: status,
        p_txid: txid,
        p_wallet_address: walletAddress,
        p_metadata: metadata,
        p_network: network,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new PiPaymentError('The private service-payment ledger could not be reached. Retry to reconcile the payment.', 503);
  }
  if (!response.ok) {
    throw new PiPaymentError('The link-inspection payment could not be recorded. No scan credit was issued.', 503);
  }
  const payload = await response.json().catch(() => null);
  const row = Array.isArray(payload) ? payload[0] : payload;
  if (!row || row.ok !== true || row.payment_id !== paymentId || row.status !== status) {
    throw new PiPaymentError('The link-inspection payment ledger returned an invalid record.', 503);
  }
  return { status: row.status, idempotent: row.idempotent === true, paymentId: row.payment_id };
}

async function callPiServiceUsageCreditRpc({ rpc, uid, paymentId, requestId, targetHash, env = process.env, fetchImpl = fetch, extra = {} }) {
  validateServicePaymentIdentity({ uid, paymentId });
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new PiPaymentError('A valid inspection request identifier is required.', 400);
  }
  if (typeof targetHash !== 'string' || !/^[0-9a-f]{64}$/i.test(targetHash)) {
    throw new PiPaymentError('A valid scan-target fingerprint is required for credit reservation.', 400);
  }
  const config = await getPrivateSupabaseConfig(env);
  let response;
  try {
    response = await fetchImpl(config.base + '/rest/v1/rpc/' + rpc, {
      method: 'POST',
      headers: { ...config.headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        p_pi_uid: uid,
        p_payment_id: paymentId,
        p_service_key: PI_LINK_INSPECTION.serviceKey,
        p_request_id: requestId,
        p_target_sha256: targetHash.toLowerCase(),
        ...extra,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new PiPaymentError('The Link Sentinel usage-credit ledger could not be reached. Retry with the same request ID and target.', 503);
  }
  if (!response.ok) {
    throw new PiPaymentError('The Link Sentinel usage-credit ledger rejected the request.', 503);
  }
  const payload = await response.json().catch(() => null);
  const row = Array.isArray(payload) ? payload[0] : payload;
  if (!row || typeof row !== 'object' || typeof row.status !== 'string' && typeof row.released !== 'boolean') {
    throw new PiPaymentError('The Link Sentinel usage-credit ledger returned an invalid response.', 503);
  }
  return row;
}

export async function reservePiServiceUsageCredit({ uid, paymentId, requestId, targetHash, env = process.env, fetchImpl = fetch }) {
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try {
      const row = await d1.ledger.reserveUsageCredit({ piUid: uid, paymentId, requestId, targetHash });
      return { ok: row.ok === true, status: row.status, idempotent: row.idempotent === true,
        retryAfterSeconds: typeof row.retryAfterSeconds === 'number' ? Math.max(1,Math.min(120,Math.ceil(row.retryAfterSeconds))) : null };
    } catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 service credit could not be reserved.', 503); }
  }
  const row = await callPiServiceUsageCreditRpc({
    rpc: 'reserve_pi_service_usage_credit', uid, paymentId, requestId, targetHash, env, fetchImpl,
    extra: { p_reservation_seconds: 45 },
  });
  return {
    ok: row.ok === true,
    status: row.status,
    idempotent: row.idempotent === true,
    retryAfterSeconds: typeof row.retry_after_seconds === 'number' ? Math.max(1, Math.min(120, Math.ceil(row.retry_after_seconds))) : null,
  };
}

export async function consumePiServiceUsageCredit({ uid, paymentId, requestId, targetHash, env = process.env, fetchImpl = fetch }) {
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try {
      const row = await d1.ledger.consumeUsageCredit({ piUid: uid, paymentId, requestId, targetHash });
      return { ok: row.ok === true, status: row.status, idempotent: row.idempotent === true, promotion: row.promotion };
    } catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 service credit could not be consumed.', 503); }
  }
  const row = await callPiServiceUsageCreditRpc({
    rpc: 'consume_pi_service_usage_credit', uid, paymentId, requestId, targetHash, env, fetchImpl,
  });
  return { ok: row.ok === true, status: row.status, idempotent: row.idempotent === true };
}

export async function releasePiServiceUsageReservation({ uid, paymentId, requestId, targetHash, env = process.env, fetchImpl = fetch }) {
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try {
      const row = await d1.ledger.releaseUsageReservation({ piUid: uid, paymentId, requestId, targetHash });
      return { ok: row.ok === true, released: row.released === true };
    } catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 service reservation could not be released.', 503); }
  }
  const row = await callPiServiceUsageCreditRpc({
    rpc: 'release_pi_service_usage_reservation', uid, paymentId, requestId, targetHash, env, fetchImpl,
  });
  return { ok: row.ok === true, released: row.released === true };
}

export async function listAvailablePiServiceUsageCredits({ uid, env = process.env, fetchImpl = fetch, product = PI_LINK_INSPECTION }) {
  if (typeof uid !== 'string' || uid.trim().length < 3 || uid.length > 160) {
    throw new PiPaymentError('A valid Pi account is required to read inspection credits.', 400);
  }
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try { return await d1.ledger.listAvailableCredits({ piUid: uid }); }
    catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'Available D1 service credits could not be read.', 503); }
  }
  const config = await getPrivateSupabaseConfig(env);
  const query = new URLSearchParams({
    select: 'payment_id,completed_at',
    owner_pi_uid: 'eq.' + uid,
    service_key: 'eq.' + product.serviceKey,
    network: 'eq.' + (env.PI_NETWORK || 'Pi Network'),
    status: 'eq.completed',
    consumed_at: 'is.null',
    order: 'completed_at.asc',
    limit: '5',
  });
  let response;
  try {
    response = await fetchImpl(config.base + '/rest/v1/pi_service_payment_intents?' + query.toString(), {
      method: 'GET',
      headers: { ...config.headers, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new PiPaymentError('Available Link Sentinel credits could not be read. Retry without creating a new payment.', 503);
  }
  if (!response.ok) throw new PiPaymentError('The private Link Sentinel credit ledger is unavailable.', 503);
  const rows = await response.json().catch(() => null);
  if (!Array.isArray(rows)) throw new PiPaymentError('The Link Sentinel credit ledger returned an invalid response.', 503);
  return rows.flatMap((row) => {
    if (
      !row ||
      typeof row.payment_id !== 'string' ||
      !/^[A-Za-z0-9_-]{8,160}$/.test(row.payment_id) ||
      typeof row.completed_at !== 'string' ||
      !Number.isFinite(Date.parse(row.completed_at))
    ) return [];
    return [{ paymentId: row.payment_id, completedAt: row.completed_at }];
  });
}
export async function consumePiServiceInspectionSlot({ uid, subjectHash, limit = 5, windowSeconds = 60, env = process.env, fetchImpl = fetch }) {
  validateServicePaymentIdentity({ uid, paymentId: 'inspection-slot-ref' });
  if (typeof subjectHash !== 'string' || !/^[a-f0-9]{64}$/.test(subjectHash)) {
    throw new PiPaymentError('A valid inspection rate-limit identity is required.', 400);
  }
  const d1 = await resolveD1ServiceLedger();
  if (d1.enabled) {
    if (!d1.ready || !d1.ledger) throw new PiPaymentError('The isolated D1 service ledger is not ready.', 503);
    try { return await d1.ledger.consumeInspectionSlot({ subjectHash, limit, windowSeconds }); }
    catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'The D1 inspection rate limiter is unavailable.', 503); }
  }
  const config = await getPrivateSupabaseConfig(env);
  let response;
  try {
    response = await fetchImpl(config.base + '/rest/v1/rpc/consume_url_inspection_slot', {
      method: 'POST',
      headers: { ...config.headers, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ p_subject_hash: subjectHash, p_limit: limit, p_window_seconds: windowSeconds }),
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw new PiPaymentError('The inspection rate-limit service is unavailable.', 503);
  }
  if (!response.ok) throw new PiPaymentError('The inspection rate-limit service rejected the request.', 503);
  const payload = await response.json().catch(() => null);
  const row = Array.isArray(payload) ? payload[0] : null;
  if (!row || typeof row.allowed !== 'boolean') throw new PiPaymentError('The inspection rate-limit service returned an invalid response.', 503);
  return { allowed: row.allowed, retryAfterSeconds: typeof row.retry_after_seconds === 'number' ? Math.max(1,Math.min(3600,Math.ceil(row.retry_after_seconds))) : windowSeconds };
}

export async function getPiServicePromotionStatus({ uid, now = new Date() }) {
  if (typeof uid !== 'string' || uid.trim().length < 3 || uid.length > 160) {
    throw new PiPaymentError('A valid Pi account is required to read the service promotion.', 400);
  }
  const d1 = await resolveD1ServiceLedger();
  if (!d1.enabled || !d1.ready || !d1.ledger) {
    return { status: 'unavailable', enabled: false, completedUses: 0, requiredUses: 5, rewardDays: 14 };
  }
  try { return await d1.ledger.getPromotionStatus({ piUid: uid, now }); }
  catch (error) { throw new PiPaymentError(error instanceof Error ? error.message : 'The service promotion ledger is unavailable.', 503); }
}

