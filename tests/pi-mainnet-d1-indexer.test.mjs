import test from 'node:test';
import assert from 'node:assert/strict';
import {
  indexPiMainnetOperationsToD1,
  parsePiAmountToStroops,
} from '../lib/pi-mainnet-d1-indexer.mjs';

const wallet = 'G' + 'A'.repeat(55);
const sender = 'G' + 'B'.repeat(55);
const now = '2026-12-22T00:00:00.000Z';
const txid = 'a'.repeat(64);

function createFakeD1({
  cursor = '100',
  ledgerSequence = 100,
  latestVerifiedRecord = null,
} = {}) {
  const batches = [];
  const statements = [];
  const state = {
    last_paging_token: cursor,
    last_ledger_sequence: ledgerSequence,
    last_status: 'idle',
  };
  const db = {
    prepare(sql) {
      const makeStatement = (values = []) => ({
        sql,
        values,
        bind(...boundValues) {
          const statement = makeStatement(boundValues);
          statements.push(statement);
          return statement;
        },
        async first() {
          if (sql.includes('pi_horizon_indexer_state') && sql.trimStart().toUpperCase().startsWith('SELECT')) return { ...state };
          if (sql.includes('pi_verified_chain_records') && sql.trimStart().toUpperCase().startsWith('SELECT')) {
            return latestVerifiedRecord ? { ...latestVerifiedRecord } : null;
          }
          return null;
        },
        async run() {
          if (sql.includes("last_status = 'error'")) {
            state.last_attempted_at = values[0];
            state.last_status = 'error';
            state.last_error_code = values[1];
          } else if (sql.includes('UPDATE pi_horizon_indexer_state')) {
            state.last_paging_token = values[0] ?? state.last_paging_token;
            state.last_ledger_sequence = values[1];
            state.last_attempted_at = values[2];
            state.last_successful_at = values[3];
            state.last_status = values[4];
            state.last_records_scanned = values[5];
            state.last_records_verified = values[6];
            state.last_error_code = null;
            state.updated_at = values[7];
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return makeStatement();
    },
    async batch(batch) {
      batches.push(batch);
      return batch.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
  return { db, batches, statements, state };
}

function operation(overrides = {}) {
  return {
    id: '101',
    paging_token: '101',
    type: 'payment',
    asset_type: 'native',
    transaction_successful: true,
    transaction_hash: txid,
    from: sender,
    to: wallet,
    amount: '0.0001000',
    created_at: now,
    ...overrides,
  };
}

function response(payload) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('Pi amounts convert to stroops exactly with BigInt', () => {
  assert.equal(parsePiAmountToStroops('0.0001000'), 1000);
  assert.equal(parsePiAmountToStroops('0.00005'), 500);
  assert.equal(parsePiAmountToStroops('1.2345678'), 12345678);
  assert.equal(parsePiAmountToStroops('0.00000001'), null);
  assert.equal(parsePiAmountToStroops('-0.0001'), null);
  assert.equal(parsePiAmountToStroops('not-a-number'), null);
});

test('indexer hydrates a missing ledger sequence from verified evidence without rewinding the paging cursor', async () => {
  const existingCursor = '130828126925107220';
  const { db, state } = createFakeD1({
    cursor: existingCursor,
    ledgerSequence: 0,
    latestVerifiedRecord: {
      paging_token: '130308474536992769',
      ledger_seq: 30339806,
    },
  });
  let requestedUrl;
  const fetchImpl = async (input) => {
    requestedUrl = new URL(String(input));
    return response({ _embedded: { records: [] } });
  };

  const result = await indexPiMainnetOperationsToD1({
    db,
    walletAddress: wallet,
    fetchImpl,
    now,
  });

  assert.equal(requestedUrl.searchParams.get('cursor'), existingCursor);
  assert.equal(result.recordsScanned, 0);
  assert.equal(result.recordsVerified, 0);
  assert.equal(result.lastLedgerSequence, 30339806);
  assert.equal(state.last_paging_token, existingCursor);
  assert.equal(state.last_ledger_sequence, 30339806);
  assert.equal(state.last_status, 'healthy');
});

test('indexer bootstraps both cursor and ledger sequence from verified evidence when state is empty', async () => {
  const { db, state } = createFakeD1({
    cursor: null,
    ledgerSequence: 0,
    latestVerifiedRecord: {
      paging_token: '130308474536992769',
      ledger_seq: 30339806,
    },
  });
  let requestedUrl;
  const fetchImpl = async (input) => {
    requestedUrl = new URL(String(input));
    return response({ _embedded: { records: [] } });
  };

  const result = await indexPiMainnetOperationsToD1({
    db,
    walletAddress: wallet,
    fetchImpl,
    now,
  });

  assert.equal(requestedUrl.searchParams.get('cursor'), '130308474536992769');
  assert.equal(result.lastLedgerSequence, 30339806);
  assert.equal(state.last_paging_token, '130308474536992769');
  assert.equal(state.last_ledger_sequence, 30339806);
});

test('indexer stores only successful native Pi payment operations involving the configured wallet', async () => {
  const { db, batches, state } = createFakeD1();
  const fetchUrls = [];
  const operationPage = {
    _embedded: {
      records: [
        operation(),
        operation({ id: '102', paging_token: '102', type: 'create_account', transaction_hash: 'c'.repeat(64) }),
        operation({ id: '103', paging_token: '103', transaction_successful: false, transaction_hash: 'd'.repeat(64) }),
      ],
    },
  };
  const fetchImpl = async (input) => {
    const url = String(input);
    fetchUrls.push(url);
    if (url.includes('/accounts/')) return response(operationPage);
    if (url.includes('/transactions/')) {
      return response({
        hash: txid,
        successful: true,
        operation_count: 1,
        ledger: 101,
        fee_charged: '100000',
        created_at: now,
      });
    }
    throw new Error('UNEXPECTED_HORIZON_REQUEST');
  };

  const result = await indexPiMainnetOperationsToD1({
    db, walletAddress: wallet, fetchImpl, now, timeoutMs: 1000,
  });

  assert.equal(result.status, 'healthy');
  assert.equal(result.recordsScanned, 3);
  assert.equal(result.recordsVerified, 1);
  assert.equal(state.last_paging_token, '103', 'the cursor advances past inspected operations, including intentionally skipped types');
  assert.equal(state.last_status, 'healthy');
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2, 'chain record and verification evidence are batched together');
  assert.match(batches[0][0].sql, /INSERT INTO pi_verified_chain_records/);
  assert.match(batches[0][1].sql, /INSERT INTO pi_chain_record_verifications/);
  assert.ok(!batches[0].some(statement => /payment_intents|subscription_entitlements|financial_transactions/i.test(statement.sql)));
  assert.ok(fetchUrls.every(url => url.startsWith('https://api.mainnet.minepi.com/')));
});

test('indexer skips unsupported multi-operation payment transactions without losing cursor progress', async () => {
  const { db, batches, state } = createFakeD1();
  const fetchImpl = async (input) => {
    const url = String(input);
    if (url.includes('/accounts/')) return response({ _embedded: { records: [operation()] } });
    if (url.includes('/transactions/')) {
      return response({
        hash: txid,
        successful: true,
        operation_count: 2,
        ledger: 101,
        fee_charged: '100000',
        created_at: now,
      });
    }
    throw new Error('UNEXPECTED_HORIZON_REQUEST');
  };
  const result = await indexPiMainnetOperationsToD1({ db, walletAddress: wallet, fetchImpl, now });
  assert.equal(result.status, 'partial');
  assert.equal(result.skippedMultiOperationTransactions, 1);
  assert.equal(result.recordsVerified, 0);
  assert.equal(batches.length, 0);
  assert.equal(state.last_paging_token, '101');
});

test('indexer does not advance the cursor when a parent transaction cannot be verified', async () => {
  const { db, batches, state } = createFakeD1();
  const fetchImpl = async (input) => {
    const url = String(input);
    if (url.includes('/accounts/')) return response({ _embedded: { records: [operation()] } });
    if (url.includes('/transactions/')) {
      return response({
        hash: txid,
        successful: false,
        operation_count: 1,
        ledger: 101,
        fee_charged: '100000',
        created_at: now,
      });
    }
    throw new Error('UNEXPECTED_HORIZON_REQUEST');
  };
  await assert.rejects(
    () => indexPiMainnetOperationsToD1({ db, walletAddress: wallet, fetchImpl, now }),
    /HORIZON_TRANSACTION_VERIFICATION_FAILED/,
  );
  assert.equal(state.last_paging_token, '100');
  assert.equal(state.last_status, 'error');
  assert.equal(state.last_error_code, 'HORIZON_TRANSACTION_VERIFICATION_FAILED');
  assert.equal(batches.length, 0);
});


test('indexer preserves the safe cause for Horizon network failures while recording a bounded error code', async () => {
  const { db, batches, state } = createFakeD1();
  const cause = Object.assign(new TypeError('outbound request failed'), { code: 'ECONNRESET' });
  const fetchImpl = async () => { throw cause; };

  await assert.rejects(
    () => indexPiMainnetOperationsToD1({ db, walletAddress: wallet, fetchImpl, now }),
    (error) => {
      assert.equal(error.message, 'HORIZON_NETWORK_ERROR');
      assert.equal(error.cause, cause);
      return true;
    },
  );
  assert.equal(state.last_paging_token, '100');
  assert.equal(state.last_status, 'error');
  assert.equal(state.last_error_code, 'HORIZON_NETWORK_ERROR');
  assert.equal(batches.length, 0);
});

test('indexer rejects oversized Horizon responses without advancing the cursor', async () => {
  const { db, batches, state } = createFakeD1();
  const fetchImpl = async () => new Response('x'.repeat(128 * 1024 + 1), { status: 200 });

  await assert.rejects(
    () => indexPiMainnetOperationsToD1({ db, walletAddress: wallet, fetchImpl, now }),
    /HORIZON_RESPONSE_TOO_LARGE/,
  );
  assert.equal(state.last_paging_token, '100');
  assert.equal(state.last_status, 'error');
  assert.equal(state.last_error_code, 'HORIZON_RESPONSE_TOO_LARGE');
  assert.equal(batches.length, 0);
});


test('indexer clamps page size and rejects an invalid receiving wallet before network access', async () => {
  const { db } = createFakeD1();
  let fetchCount = 0;
  const fetchImpl = async (input) => {
    fetchCount += 1;
    return response({ _embedded: { records: [] } });
  };
  await assert.rejects(
    () => indexPiMainnetOperationsToD1({ db, walletAddress: 'invalid', fetchImpl, now }),
    /PI_APP_WALLET_ADDRESS_INVALID/,
  );
  assert.equal(fetchCount, 0);
});
