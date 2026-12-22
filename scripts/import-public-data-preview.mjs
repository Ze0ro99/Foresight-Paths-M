#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import {
  PREVIEW_PUBLIC_DB,
  MAX_PREVIEW_SQL_FILE_BYTES,
  buildPublicDataPreviewImportPlan,
  buildImportRunStartSql,
  buildImportRunProgressSql,
  buildImportSqlFile,
  getPreviewImportDatasets,
  validatePreviewMigrationConfig,
} from '../lib/public-data-preview-import.mjs';

const root = process.cwd();
const snapshotPath = process.argv[2];
const configPath = join(root, 'wrangler.preview-migrations.jsonc');

function fail(code) {
  process.stderr.write(JSON.stringify({ status: 'failed', code }) + '\n');
  process.exitCode = 1;
}

function executeSqlFile(filePath) {
  const result = spawnSync('npx', [
    '--no-install',
    'wrangler',
    'd1',
    'execute',
    PREVIEW_PUBLIC_DB.binding,
    '--remote',
    '--config',
    'wrangler.preview-migrations.jsonc',
    '--file',
    filePath,
    '--yes',
  ], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    timeout: 180_000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error('PUBLIC_DATA_PREVIEW_D1_EXECUTION_FAILED');
  }
}

async function main() {
  if (!snapshotPath) throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SNAPSHOT_REQUIRED');
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_CLOUDFLARE_CREDENTIALS_MISSING');
  }

  const configRaw = await readFile(configPath, 'utf8');
  const config = JSON.parse(configRaw);
  validatePreviewMigrationConfig(config);

  const inputPath = resolve(snapshotPath);
  const raw = await readFile(inputPath, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > 50 * 1024 * 1024) {
    throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SNAPSHOT_TOO_LARGE');
  }
  const snapshot = JSON.parse(raw);
  const nowMs = Date.now();
  const plan = await buildPublicDataPreviewImportPlan(snapshot, { nowMs });
  const tempDir = await mkdtemp(join(tmpdir(), 'foresight-public-preview-import-'));
  const startedAt = new Date(nowMs).toISOString();
  const completedAt = new Date().toISOString();
  const reports = {};

  try {
    for (const dataset of getPreviewImportDatasets()) {
      const details = plan.datasets[dataset];
      const runId = 'pdi-' + dataset + '-' + details.sourceSnapshotSha256.slice(0, 32);
      const startPath = join(tempDir, dataset + '-start.sql');
      const startSql = buildImportRunStartSql({
        runId,
        dataset,
        sourceSnapshotSha256: details.sourceSnapshotSha256,
        requestedRows: details.rowCount,
        startedAt,
      });
      if (Buffer.byteLength(startSql, 'utf8') > MAX_PREVIEW_SQL_FILE_BYTES) {
        throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_FILE_TOO_LARGE');
      }
      await writeFile(startPath, startSql + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      executeSqlFile(startPath);

      if (details.chunks.length === 0) {
        const emptyPath = join(tempDir, dataset + '-complete.sql');
        const emptySql = buildImportRunProgressSql({
          runId,
          writtenRows: 0,
          completed: true,
          completedAt,
        });
        await writeFile(emptyPath, emptySql + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
        executeSqlFile(emptyPath);
      } else {
        let writtenRows = 0;
        for (let index = 0; index < details.chunks.length; index += 1) {
          const rows = details.chunks[index];
          writtenRows += rows.length;
          const completed = index === details.chunks.length - 1;
          const batch = buildImportSqlFile({
            dataset,
            rows,
            runId,
            writtenRows,
            completed,
            completedAt,
          });
          if (batch.statementCount > 100 || batch.byteCount > MAX_PREVIEW_SQL_FILE_BYTES) {
            throw new Error('PUBLIC_DATA_PREVIEW_IMPORT_SQL_BATCH_LIMIT_EXCEEDED');
          }
          const filePath = join(tempDir, dataset + '-batch-' + String(index + 1).padStart(3, '0') + '.sql');
          await writeFile(filePath, batch.sql, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
          executeSqlFile(filePath);
        }
      }

      reports[dataset] = {
        runId,
        importedRows: details.rowCount,
        batchCount: details.batchCount,
        sourceSnapshotSha256: details.sourceSnapshotSha256,
        freshness: details.freshness,
      };
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }

  const totalRows = Object.values(reports).reduce((sum, item) => sum + item.importedRows, 0);
  process.stdout.write(JSON.stringify({
    status: 'completed',
    mode: 'preview_only_idempotent_import',
    writesPerformed: true,
    database: {
      binding: PREVIEW_PUBLIC_DB.binding,
      name: PREVIEW_PUBLIC_DB.name,
      id: PREVIEW_PUBLIC_DB.id,
    },
    totalRows,
    datasets: reports,
  }, null, 2) + '\n');
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  const code = /^[A-Z0-9_]{3,100}$/.test(message)
    ? message
    : 'PUBLIC_DATA_PREVIEW_IMPORT_FAILED';
  fail(code);
}
