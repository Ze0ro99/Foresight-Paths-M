import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fetchPiMainnetHorizonSnapshot,
  ledgerSequenceFromPagingToken,
  normalizeHorizonOperationRecord,
  selectObservatoryChainSource,
} from '../lib/pi-mainnet-horizon-reader.mjs';
import {
  INDEXER_WRITES_ENV,
  indexerPausedResponseBody,
  indexerWritesEnabled,
} from '../supabase/functions/pi-mainnet-indexer/write-gate.mjs';
import {
  CONFIRM_TOKEN,
  assertAllowlistedTable,
  assertDeleteGates,
  buildManifest,
  parseArgs,
  resolveCutoff,
  verifyManifest,
} from '../scripts/pi-chain-archive-prune.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ACCOUNT = 'GCVBRWVNLCJKCKGHPEMEW2V5NARV5RZJYML5UEH3PEAMFGNM3UHVQ4HG';
const ACCOUNT2 = 'GBC6NRTTQLRCABQHIR5J4R4YDJWFWRAO4ZRQIM2SVI5GSIZ2HZ42RINW';

function horizonFetch({ ledgerClosedAt, operations }) {
  return async (url) => {
    const records = String(url).includes('/ledgers')
      ? [{
          sequence: 30149459, hash: 'a'.repeat(64), closed_at: ledgerClosedAt,
          successful_transaction_count: 3, failed_transaction_count: 1, protocol_version: 28,
        }]
      : operations;
    return { ok: true, status: 200, json: async () => ({ _embedded: { records } }) };
  };
}

const paymentOp = {
  id: String((30149459n << 32n) | 5n),
  paging_token: String((30149459n << 32n) | 5n),
  transaction_hash: 'c'.repeat(64),
  transaction_successful: true,
  source_account: ACCOUNT,
  type: 'payment',
  created_at: '2027-01-02T00:00:00Z',
  from: ACCOUNT, to: ACCOUNT2, asset_type: 'native', amount: '1.5000000',
};

test('horizon reader derives ledger sequence from the paging token', () => {
  assert.equal(ledgerSequenceFromPagingToken(paymentOp.paging_token), 30149459);
  assert.equal(ledgerSequenceFromPagingToken('garbage'), null);
  const row = normalizeHorizonOperationRecord(paymentOp);
  assert.equal(row.ledger_sequence, 30149459);
  assert.equal(row.amount, '1.5000000');
  assert.equal(normalizeHorizonOperationRecord({ ...paymentOp, transaction_hash: 'x' }), null);
});

test('horizon-first snapshot wins and is fresh when the ledger is young', async () => {
  const nowMs = Date.parse('2027-01-02T00:00:30Z');
  const snapshot = await fetchPiMainnetHorizonSnapshot({
    fetchImpl: horizonFetch({ ledgerClosedAt: '2027-01-02T00:00:20Z', operations: [paymentOp] }),
    nowMs,
  });
  assert.equal(snapshot.ledger.sequence, 30149459);
  assert.equal(snapshot.recentRows.length, 1);
  assert.equal(snapshot.flowRows.length, 1);
  const selected = selectObservatoryChainSource({
    horizonSnapshot: snapshot,
    supabase: { ledger: { sequence: 1, closed_at: '2026-01-01T00:00:00Z' }, recentRows: [], flowRows: [] },
    nowMs,
  });
  assert.equal(selected.source, 'horizon');
  assert.equal(selected.stale, false);
});

test('supabase fallback is always labeled stale when horizon fails', () => {
  const selected = selectObservatoryChainSource({
    horizonSnapshot: null,
    supabase: {
      ledger: { sequence: 30149400, closed_at: '2027-01-02T00:00:00Z' },
      recentRows: [{ transaction_hash: 'd'.repeat(64) }],
      flowRows: [],
    },
    nowMs: Date.parse('2027-01-02T00:00:30Z'),
  });
  assert.equal(selected.source, 'supabase-fallback');
  assert.equal(selected.stale, true);
  assert.equal(selected.recentRows.length, 1);
});

test('route reads horizon first and labels the fallback stale', () => {
  const route = read('../app/api/pi/mainnet-activity/route.ts');
  assert.match(route, /fetchPiMainnetHorizonSnapshot/);
  assert.match(route, /selectObservatoryChainSource/);
  assert.match(route, /source: chainSource\.source/);
  assert.match(route, /stale: chainSource\.stale/);
  assert.match(route, /aggregateStale/);
});

test('indexer write gate is closed by default and only exact "true" opens it', () => {
  assert.equal(INDEXER_WRITES_ENV, 'PI_MAINNET_INDEXER_WRITES_ENABLED');
  for (const value of [undefined, null, '', '1', 'yes', 'TRUE', 'true ', ' true']) {
    assert.equal(indexerWritesEnabled(value), false, JSON.stringify(value));
  }
  assert.equal(indexerWritesEnabled('true'), true);
  assert.equal(indexerPausedResponseBody().status, 'paused');
  const indexer = read('../supabase/functions/pi-mainnet-indexer/index.ts');
  const gateAt = indexer.indexOf('indexerWritesEnabled(Deno.env.get(INDEXER_WRITES_ENV))');
  const authAt = indexer.indexOf('publishableKeys().has(providedKey)');
  assert.ok(gateAt > 0 && gateAt < authAt, 'gate runs before auth and any Supabase call');
});

test('pause migration unschedules only the two chain jobs and deletes nothing', () => {
  const sql = read('../supabase/migrations/20270102120000_pause_pi_mainnet_indexer_cron_jobs.sql');
  assert.match(sql, /'pi-mainnet-chain-indexer'/);
  assert.match(sql, /'pi-mainnet-public-24h-overview-refresh'/);
  assert.match(sql, /cron\.unschedule/);
  assert.doesNotMatch(sql, /delete\s+from|drop\s+table|truncate/i);
  const jobNames = sql.match(/'[a-z0-9-]+-(?:indexer|refresh)'/g) ?? [];
  assert.equal(new Set(jobNames).size, 2);
});

test('daily aggregates migration is small, exact-stroops and service-role written', () => {
  const sql = read('../supabase/migrations/20270102120100_pi_chain_daily_aggregates.sql');
  assert.match(sql, /create table if not exists public\.pi_chain_daily_totals/);
  assert.match(sql, /create table if not exists public\.pi_chain_daily_operations/);
  assert.match(sql, /native_payment_volume_stroops numeric\(40, 0\)/);
  assert.match(sql, /amount \* 10000000/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on function public\.refresh_pi_chain_daily_aggregates\(date, date\)\s+from public, anon, authenticated/);
  assert.doesNotMatch(sql, /delete\s+from|drop\s+table|truncate/i);
});

test('prune RPC enforces allowlist, 30-day cutoff, batch bound and payment-hash protection', () => {
  const sql = read('../supabase/migrations/20270102120200_pi_chain_prune_batch_rpc.sql');
  assert.match(sql, /p_table not in \('pi_chain_operations', 'pi_chain_transactions'\)/);
  assert.match(sql, /interval '30 days'/);
  assert.match(sql, /p_limit > 10000/);
  assert.match(sql, /statement_timeout/);
  assert.match(sql, /lock_timeout/);
  for (const protectedTable of [
    'pi_subscription_payments',
    'pi_subscription_payment_intents',
    'pi_service_payment_intents',
  ]) {
    assert.ok(sql.includes(`from public.${protectedTable}`), protectedTable);
  }
  assert.doesNotMatch(sql, /cascade/i);
  assert.match(sql, /grant execute on function public\.prune_pi_chain_archive_batch\(text, timestamptz, integer\)\s+to service_role/);

  const gatedSql = read('../supabase/migrations/20270102120300_pi_chain_archive_approval_gated_prune.sql');
  assert.match(gatedSql, /drop function if exists public\.prune_pi_chain_archive_batch\(text, timestamptz, integer\)/);
  assert.match(gatedSql, /if p_table is null or p_table not in \('pi_chain_operations', 'pi_chain_transactions'\)/);
  assert.match(gatedSql, /create table if not exists public\.pi_chain_archive_approvals/);
  assert.match(gatedSql, /create table if not exists public\.pi_chain_archive_approval_items/);
  assert.match(gatedSql, /revoke all on table public\.pi_chain_archive_approvals\s+from public, anon, authenticated, service_role/);
  assert.match(gatedSql, /protected_copy_sha256/);
  assert.match(gatedSql, /protected_copy_sha256 = archive_sha256/);
  assert.match(gatedSql, /p_protected_copy_sha256 is distinct from p_archive_sha256/);
  assert.match(read('../scripts/pi-chain-archive-prune.mjs'), /protected archive copy SHA-256 differs from the source JSONL archive/);
  assert.match(gatedSql, /backup_restore_verified_at/);
  assert.match(gatedSql, /aggregates_verified_at/);
  assert.match(gatedSql, /live raw identity snapshot does not exactly match the approved archive manifest/);
  assert.match(gatedSql, /insert into public\.pi_chain_archive_approval_items/);
  assert.equal((gatedSql.match(/with live_items as materialized/g) ?? []).length, 2,
    'both archive tables fingerprint and stage from one statement snapshot');
  assert.equal((gatedSql.match(/from staged\)/g) ?? []).length, 2,
    'the verified statement consumes the data-modifying stage CTE');
  assert.match(gatedSql, /fp\.live_count = v_approval\.archive_row_count/);
  assert.match(gatedSql, /fp\.live_identity_sha256 = v_approval\.identity_aggregate_sha256/);
  const stagingGateStart = gatedSql.indexOf('if v_approval.staged_at is null then');
  const stagingGateEnd = gatedSql.indexOf('\n  select pg_catalog.array_agg(batch.item_identity)', stagingGateStart);
  assert.ok(stagingGateStart >= 0 && stagingGateEnd > stagingGateStart,
    'snapshot staging is a one-time first-call operation');
  const firstCallStaging = gatedSql.slice(stagingGateStart, stagingGateEnd);
  assert.match(firstCallStaging, /with live_items as materialized/);
  assert.match(firstCallStaging, /set staged_at/);
  assert.match(gatedSql, /concurrent backfill committed after/);
  assert.match(gatedSql, /where o\.id::text = selected\.item_identity/);
  assert.match(gatedSql, /where t\.hash::text = selected\.item_identity/);
  assert.doesNotMatch(gatedSql, /grant\s+(?:insert|update|delete|select).*pi_chain_archive_approvals.*service_role/i);
});

test('archive script refuses non-allowlisted and payment tables', () => {
  assert.equal(assertAllowlistedTable('pi_chain_operations'), 'pi_chain_operations');
  assert.equal(assertAllowlistedTable('pi_chain_transactions'), 'pi_chain_transactions');
  for (const table of [
    'pi_subscription_payments', 'pi_subscription_entitlements',
    'pi_service_payment_intents', 'news', 'agent_catalog_templates',
    'pi_chain_ledgers', 'users', '',
  ]) {
    assert.throws(() => assertAllowlistedTable(table), /Refused/, table);
  }
});

test('cutoff retains at least 30 days and delete gates all required', () => {
  const nowMs = Date.parse('2027-02-15T00:00:00Z');
  assert.equal(resolveCutoff({ retentionDays: 30, nowMs }), '2027-01-16T00:00:00.000Z');
  assert.throws(() => resolveCutoff({ retentionDays: 14, nowMs }), /at least 30 days/);
  assert.throws(() => assertDeleteGates({}), /backup-420/);
  assert.throws(
    () => assertDeleteGates({ backup420Verified: true }),
    /aggregates-verified/,
  );
  const approvalId = '00000000-0000-4000-8000-000000000000';
  assert.throws(
    () => assertDeleteGates({ backup420Verified: true, aggregatesVerified: true, confirm: CONFIRM_TOKEN, approvalId }),
    /protected-copy/,
  );
  assert.throws(
    () => assertDeleteGates({ backup420Verified: true, aggregatesVerified: true, confirm: CONFIRM_TOKEN, approvalId: 'not-a-uuid', protectedCopyPresent: true }),
    /approval-id/,
  );
  assert.equal(
    assertDeleteGates({
      backup420Verified: true,
      aggregatesVerified: true,
      confirm: CONFIRM_TOKEN,
      approvalId,
      protectedCopyPresent: true,
    }),
    true,
  );
  const parsed = parseArgs(['delete', '--approval-id=' + approvalId, '--protected-copy=D:\\backup-protected.jsonl']);
  assert.equal(parsed.mode, 'delete');
  assert.equal(parsed.approvalId, approvalId);
  assert.equal(parsed.protectedArchiveCopyPath, 'D:\\backup-protected.jsonl');
  assert.equal(parseArgs([]).mode, 'plan', 'dry-run is the default');
  assert.throws(() => parseArgs(['--batch-size=50000']), /batch-size/);
});

test('manifest verification binds archive bytes, counts and scope', () => {
  const rows = [
    { id: '111', created_at: '2026-11-01T00:00:00Z', transaction_hash: 'a'.repeat(64) },
    { id: '222', created_at: '2026-11-02T00:00:00Z', transaction_hash: 'b'.repeat(64) },
  ];
  const archiveBytes = Buffer.from(rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  const manifest = buildManifest({
    table: 'pi_chain_operations',
    cutoff: '2026-12-03T00:00:00.000Z',
    rows,
    archiveFile: 'pi_chain_operations.jsonl',
    archiveBytes,
    generatedAtUtc: '2027-01-02T00:00:00Z',
  });
  assert.equal(manifest.rowCount, 2);
  assert.equal(
    verifyManifest({ manifest, archiveBytes, table: 'pi_chain_operations', cutoff: '2026-12-03T00:00:00.000Z' }),
    true,
  );
  assert.throws(
    () => verifyManifest({ manifest, archiveBytes: Buffer.from('tampered'), table: 'pi_chain_operations', cutoff: manifest.cutoff }),
    /SHA-256 does not match/,
  );
  assert.throws(
    () => verifyManifest({ manifest, archiveBytes, table: 'pi_chain_transactions', cutoff: manifest.cutoff }),
    /manifest is for/,
  );
  assert.equal(
    verifyManifest({ manifest, archiveBytes, table: 'pi_chain_operations', cutoff: '2026-12-02T00:00:00.000Z' }),
    true,
    'a newer archive cutoff covers an earlier requested deletion cutoff',
  );
  assert.throws(
    () => verifyManifest({ manifest, archiveBytes, table: 'pi_chain_operations', cutoff: '2026-12-04T00:00:00.000Z' }),
    /earlier than the deletion cutoff/,
  );
});
