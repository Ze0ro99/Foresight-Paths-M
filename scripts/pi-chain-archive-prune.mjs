#!/usr/bin/env node
/**
 * Pi chain raw-window archive + prune (storage plan 2027-01-02, option A).
 *
 * Dry-run by default. Nothing is deleted unless EVERY gate passes:
 *   1. table is on the allowlist (pi_chain_operations /
 *      pi_chain_transactions) — payment/subscription/entitlement/wallet/
 *      user tables are refused by name pattern as well;
 *   2. cutoff retains at least 30 days of raw rows;
 *   3. a verified archive manifest exists: archive file SHA-256 matches
 *      the manifest, row counts and cutoff match the requested scope;
 *   4. --backup-420-verified attests the encrypted backup + restore
 *      proof (#420) is complete on Ka's device;
 *   5. --aggregates-verified attests daily aggregates were backfilled
 *      and matched raw counts for the archived range;
 *   6. explicit --confirm=DELETE_ARCHIVED_PI_CHAIN_ROWS token;
 *   7. a DB-owner-only approval row with backup/restore and aggregate
 *      evidence, exact manifest/archive hashes, and a short expiry;
 *   8. a staged identity snapshot so later backfilled rows cannot be deleted.
 * Deletion runs through the owner-approval-gated service_role RPC. The
 * service_role cannot read/write approval rows; the DB owner inserts them
 * manually only after the separate #420 restore drill has passed.
 *
 * Modes:
 *   plan     (default) print scope + gates; counts only if env is set
 *   archive  export rows older than cutoff to JSONL + manifest.json
 *   delete   batch-delete via RPC after all gates pass
 *
 * Env (archive/delete/counts): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * The key is read from env only and never printed.
 */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ALLOWLISTED_TABLES = Object.freeze([
  'pi_chain_operations',
  'pi_chain_transactions',
]);
export const MIN_RETENTION_DAYS = 30;
export const MAX_BATCH_SIZE = 10000;
export const CONFIRM_TOKEN = 'DELETE_ARCHIVED_PI_CHAIN_ROWS';
const FORBIDDEN_TABLE_PATTERN = /payment|subscription|entitlement|premium|wallet|user|account|ledger_entry|financial/i;

// Explicit columns with ::text casts so numeric(22,0) ids/paging tokens
// and numeric amounts survive JSON exactly (no float precision loss).
export const ARCHIVE_COLUMNS = Object.freeze({
  pi_chain_operations:
    'id::text,paging_token::text,transaction_hash,ledger_sequence,transaction_successful,source_account,operation_type,operation_type_i,created_at,from_account,to_account,asset_type,asset_code,asset_issuer,amount::text,updated_at',
  pi_chain_transactions:
    'hash,paging_token::text,ledger_sequence,created_at,source_account,successful,fee_charged_stroops::text,operation_count,updated_at',
});

export function assertAllowlistedTable(table) {
  if (typeof table !== 'string' || FORBIDDEN_TABLE_PATTERN.test(table)) {
    throw new Error(`Refused: "${table}" matches a protected payment/subscription/user pattern.`);
  }
  if (!ALLOWLISTED_TABLES.includes(table)) {
    throw new Error(`Refused: "${table}" is not on the chain-archive allowlist (${ALLOWLISTED_TABLES.join(', ')}).`);
  }
  return table;
}

export function resolveCutoff({ retentionDays = MIN_RETENTION_DAYS, nowMs = Date.now() } = {}) {
  if (!Number.isInteger(retentionDays) || retentionDays < MIN_RETENTION_DAYS) {
    throw new Error(`Refused: retention must be at least ${MIN_RETENTION_DAYS} days of raw rows.`);
  }
  return new Date(nowMs - retentionDays * 24 * 60 * 60 * 1000).toISOString();
}

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

export async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

/** Order-independent fingerprint of archived row identities. */
export function aggregateIdentityHash(identities) {
  const sorted = [...identities].map(String).sort();
  return sha256Hex(sorted.join('\n'));
}

export function buildManifest({ table, cutoff, rows, archiveFile, archiveBytes, generatedAtUtc }) {
  assertAllowlistedTable(table);
  const identityKey = table === 'pi_chain_operations' ? 'id' : 'hash';
  const created = rows.map((row) => row.created_at).filter(Boolean).sort();
  return {
    schema: 'pi-chain-archive-manifest/v1',
    table,
    cutoff,
    retentionDays: MIN_RETENTION_DAYS,
    rowCount: rows.length,
    minCreatedAt: created[0] ?? null,
    maxCreatedAt: created[created.length - 1] ?? null,
    identityAggregateSha256: aggregateIdentityHash(rows.map((row) => row[identityKey])),
    archiveFile,
    archiveSha256: sha256Hex(archiveBytes),
    archiveBytes: archiveBytes.length,
    generatedAtUtc,
    storageProtection: 'keep this JSONL archive on an encrypted, access-controlled volume; #420 separately verifies the full PostgreSQL backup and isolated restore',
  };
}

/**
 * Verify a manifest against the archive bytes on disk and the requested
 * deletion scope. Throws with the first failed gate; returns true only
 * when the archive provably covers the scope about to be deleted.
 */
export function verifyManifest({ manifest, archiveBytes, table, cutoff }) {
  assertAllowlistedTable(table);
  if (!manifest || manifest.schema !== 'pi-chain-archive-manifest/v1') {
    throw new Error('Gate failed: manifest missing or unknown schema.');
  }
  if (manifest.table !== table) {
    throw new Error(`Gate failed: manifest is for ${manifest.table}, not ${table}.`);
  }
  const manifestCutoffMs = Date.parse(manifest.cutoff);
  const requestedCutoffMs = Date.parse(cutoff);
  if (!Number.isFinite(manifestCutoffMs) || !Number.isFinite(requestedCutoffMs)) {
    throw new Error('Gate failed: manifest or requested cutoff is not a valid timestamp.');
  }
  if (manifestCutoffMs < requestedCutoffMs) {
    throw new Error('Gate failed: manifest cutoff is earlier than the deletion cutoff; archive does not cover the full scope.');
  }
  if (!archiveBytes || sha256Hex(archiveBytes) !== manifest.archiveSha256) {
    throw new Error('Gate failed: archive file SHA-256 does not match the manifest.');
  }
  const lines = archiveBytes.toString('utf8').split('\n').filter((line) => line.trim());
  if (lines.length !== manifest.rowCount) {
    throw new Error(`Gate failed: archive has ${lines.length} rows, manifest says ${manifest.rowCount}.`);
  }
  const identityKey = table === 'pi_chain_operations' ? 'id' : 'hash';
  const identities = lines.map((line) => JSON.parse(line)[identityKey]);
  if (aggregateIdentityHash(identities) !== manifest.identityAggregateSha256) {
    throw new Error('Gate failed: archive identity fingerprint does not match the manifest.');
  }
  return true;
}

export function assertDeleteGates({
  backup420Verified,
  aggregatesVerified,
  confirm,
  approvalId,
  protectedCopyPresent,
}) {
  if (!backup420Verified) {
    throw new Error('Gate failed: --backup-420-verified is required after encrypted backup + proven restore (#420).');
  }
  if (!aggregatesVerified) {
    throw new Error('Gate failed: --aggregates-verified is required after daily aggregates match raw counts.');
  }
  if (confirm !== CONFIRM_TOKEN) {
    throw new Error(`Gate failed: pass --confirm=${CONFIRM_TOKEN} to delete.`);
  }
  if (typeof approvalId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(approvalId)) {
    throw new Error('Gate failed: --approval-id=<database-owner approval UUID> is required.');
  }
  if (!protectedCopyPresent) {
    throw new Error('Gate failed: --protected-copy=<copy on an encrypted, access-controlled volume> is required.');
  }
  return true;
}

export function parseArgs(argv) {
  const args = { mode: 'plan', table: null, retentionDays: MIN_RETENTION_DAYS, batchSize: 5000, outDir: null, manifestPath: null, protectedArchiveCopyPath: null, approvalId: null, backup420Verified: false, aggregatesVerified: false, confirm: null, maxBatches: 20 };
  for (const raw of argv) {
    if (['plan', 'archive', 'delete'].includes(raw)) args.mode = raw;
    else if (raw.startsWith('--table=')) args.table = raw.slice(8);
    else if (raw.startsWith('--retention-days=')) args.retentionDays = Number(raw.slice(17));
    else if (raw.startsWith('--batch-size=')) args.batchSize = Number(raw.slice(13));
    else if (raw.startsWith('--max-batches=')) args.maxBatches = Number(raw.slice(14));
    else if (raw.startsWith('--out-dir=')) args.outDir = raw.slice(10);
    else if (raw.startsWith('--manifest=')) args.manifestPath = raw.slice(11);
    else if (raw.startsWith('--protected-copy=')) args.protectedArchiveCopyPath = raw.slice(17);
    else if (raw.startsWith('--approval-id=')) args.approvalId = raw.slice(14);
    else if (raw === '--backup-420-verified') args.backup420Verified = true;
    else if (raw === '--aggregates-verified') args.aggregatesVerified = true;
    else if (raw.startsWith('--confirm=')) args.confirm = raw.slice(10);
    else throw new Error(`Unknown argument: ${raw}`);
  }
  if (!Number.isInteger(args.batchSize) || args.batchSize < 1 || args.batchSize > MAX_BATCH_SIZE) {
    throw new Error(`--batch-size must be 1..${MAX_BATCH_SIZE}.`);
  }
  if (!Number.isInteger(args.maxBatches) || args.maxBatches < 1 || args.maxBatches > 1000) {
    throw new Error('--max-batches must be 1..1000.');
  }
  return args;
}

function supabaseEnv(env = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ''), key };
}

async function rest(env, path, init = {}) {
  const response = await fetch(`${env.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.key,
      Authorization: `Bearer ${env.key}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Supabase REST ${response.status} for ${path.split('?')[0]}`);
  return response;
}

async function countEligible(env, table, cutoff) {
  const response = await rest(
    env,
    `${table}?created_at=lt.${encodeURIComponent(cutoff)}&select=created_at`,
    { headers: { Prefer: 'count=exact', Range: '0-0' } },
  );
  const range = response.headers.get('content-range') ?? '';
  const total = Number(range.split('/')[1]);
  return Number.isFinite(total) ? total : null;
}

async function archiveTable(env, table, cutoff, outDir) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const response = await rest(
      env,
      `${table}?created_at=lt.${encodeURIComponent(cutoff)}&select=${ARCHIVE_COLUMNS[table]}&order=created_at.asc,${table === 'pi_chain_operations' ? 'id' : 'hash'}.asc`,
      { headers: { Range: `${offset}-${offset + pageSize - 1}` } },
    );
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('Unexpected archive page payload.');
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  mkdirSync(outDir, { recursive: true });
  const archiveFile = `${table}-before-${cutoff.slice(0, 10)}.jsonl`;
  const archiveBytes = Buffer.from(rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  writeFileSync(join(outDir, archiveFile), archiveBytes);
  const manifest = buildManifest({
    table, cutoff, rows, archiveFile, archiveBytes,
    generatedAtUtc: new Date().toISOString(),
  });
  const manifestPath = join(outDir, `${table}-manifest.json`);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return { manifest, manifestPath };
}

async function deleteBatches(env, table, cutoff, batchSize, maxBatches, approval) {
  let totalDeleted = 0;
  let lastRemaining = null;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const response = await rest(env, 'rpc/prune_pi_chain_archive_batch', {
      method: 'POST',
      body: JSON.stringify({
        p_table: table,
        p_cutoff: cutoff,
        p_limit: batchSize,
        p_approval_id: approval.approvalId,
        p_manifest_sha256: approval.manifestSha256,
        p_archive_sha256: approval.archiveSha256,
        p_protected_copy_sha256: approval.protectedCopySha256,
        p_identity_aggregate_sha256: approval.identityAggregateSha256,
        p_archive_row_count: approval.archiveRowCount,
      }),
    });
    const result = await response.json();
    const deleted = Number(result?.deleted);
    const remaining = Number(result?.remaining);
    if (!Number.isSafeInteger(deleted) || deleted < 0 || deleted > batchSize) {
      throw new Error('Prune RPC returned an invalid deleted-row count.');
    }
    if (!Number.isSafeInteger(remaining) || remaining < 0) {
      throw new Error('Prune RPC returned an invalid remaining-row count.');
    }
    if ((result?.completed === true) !== (remaining === 0)) {
      throw new Error('Prune RPC completion flag does not match the remaining-row count.');
    }
    totalDeleted += deleted;
    lastRemaining = remaining;
    console.log(`batch ${batch + 1}: deleted ${deleted} from ${table} (total ${totalDeleted}; remaining staged ${remaining})`);
    if (remaining === 0) return totalDeleted;
    if (deleted === 0) {
      throw new Error('Prune RPC made no progress while staged rows remain; stopping safely.');
    }
  }
  if (lastRemaining !== 0) {
    throw new Error(`Maximum batch count reached with ${lastRemaining ?? 'unknown'} staged rows remaining; run another reviewed batch window with the same live approval.`);
  }
  return totalDeleted;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tables = args.table ? [assertAllowlistedTable(args.table)] : [...ALLOWLISTED_TABLES];
  const cutoff = resolveCutoff({ retentionDays: args.retentionDays });
  const env = supabaseEnv();

  console.log(`mode=${args.mode} cutoff=${cutoff} (retain >= ${args.retentionDays}d raw) tables=${tables.join(',')}`);
  console.log('payment-referenced hashes are always preserved; no payment/subscription table is ever touched.');

  if (args.mode === 'plan') {
    console.log('DRY-RUN: nothing will be archived or deleted.');
    if (env) {
      for (const table of tables) {
        const count = await countEligible(env, table, cutoff);
        console.log(`${table}: ~${count} rows older than cutoff (upper bound; payment-referenced rows excluded at delete time)`);
      }
    } else {
      console.log('Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to include live counts.');
    }
    return;
  }

  if (!env) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY env are required for archive/delete.');

  if (args.mode === 'archive') {
    if (!args.outDir) throw new Error('--out-dir=<local dir on Ka device> is required for archive.');
    for (const table of tables) {
      const { manifest, manifestPath } = await archiveTable(env, table, cutoff, args.outDir);
      console.log(`${table}: archived ${manifest.rowCount} rows, sha256=${manifest.archiveSha256}, manifest=${manifestPath}`);
    }
    console.log('Next: keep this JSONL archive on an encrypted, access-controlled volume and hash its protected copy; separately complete the #420 full-database encrypted backup + isolated restore drill and verify daily aggregates. Deletion stays blocked until the database owner records approval.');
    return;
  }

  // Delete mode: require local proof plus a separate DB-owner approval row.
  if (!args.manifestPath) throw new Error('--manifest=<manifest.json> is required for delete.');
  if (!args.protectedArchiveCopyPath) throw new Error('--protected-copy=<copy on encrypted volume> is required for delete.');
  if (!existsSync(args.manifestPath)) throw new Error(`Manifest file not found: ${args.manifestPath}`);
  if (!existsSync(args.protectedArchiveCopyPath)) throw new Error(`protected archive copy not found: ${args.protectedArchiveCopyPath}`);

  const manifestBytes = readFileSync(args.manifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  assertAllowlistedTable(manifest.table);
  if (!tables.includes(manifest.table)) {
    throw new Error(`Manifest table ${manifest.table} does not match requested scope.`);
  }
  if (typeof manifest.archiveFile !== 'string' || basename(manifest.archiveFile) !== manifest.archiveFile) {
    throw new Error('Gate failed: manifest archiveFile must be a filename in the manifest directory.');
  }

  const archivePath = join(args.manifestPath, '..', manifest.archiveFile);
  if (!existsSync(archivePath)) throw new Error(`Archive file not found next to manifest: ${archivePath}`);
  const archiveBytes = readFileSync(archivePath);
  if (statSync(args.protectedArchiveCopyPath).size === 0) throw new Error('Gate failed: protected archive copy is empty.');
  const protectedCopySha256 = await sha256File(args.protectedArchiveCopyPath);
  if (protectedCopySha256 !== manifest.archiveSha256) {
    throw new Error('Gate failed: protected archive copy SHA-256 differs from the source JSONL archive; recopy and verify before approval.');
  }

  // The manifest cutoff is the exact approved deletion boundary. The freshly
  // computed cutoff above is only the minimum safe 30-day-retention threshold.
  verifyManifest({ manifest, archiveBytes, table: manifest.table, cutoff: manifest.cutoff });
  if (Date.parse(manifest.cutoff) > Date.parse(cutoff)) {
    throw new Error('Gate failed: archived cutoff is newer than the current 30-day retention boundary.');
  }
  assertDeleteGates({
    ...args,
    protectedCopyPresent: statSync(args.protectedArchiveCopyPath).size > 0,
  });

  const approval = {
    approvalId: args.approvalId,
    manifestSha256: sha256Hex(manifestBytes),
    archiveSha256: manifest.archiveSha256,
    protectedCopySha256,
    identityAggregateSha256: manifest.identityAggregateSha256,
    archiveRowCount: manifest.rowCount,
  };
  console.log(`archive verified for ${manifest.table}: ${manifest.rowCount} rows; manifest sha256=${approval.manifestSha256}`);
  console.log('Database-owner approval will be checked again inside the SQL RPC; service_role cannot create or read approval rows.');
  const deleted = await deleteBatches(env, manifest.table, manifest.cutoff, args.batchSize, args.maxBatches, approval);
  console.log(`done: deleted ${deleted} staged archive rows from ${manifest.table}. Any payment-referenced or missing rows were retained/skipped.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
