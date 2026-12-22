#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildPublicDataDryRun } from '../lib/public-data-dry-run.mjs';

const inputPath = process.argv[2];
if (!inputPath) {
  process.stderr.write('Usage: node scripts/public-data-dry-run.mjs <public-snapshot.json>\n');
  process.exit(64);
}

try {
  const resolvedPath = resolve(inputPath);
  const raw = await readFile(resolvedPath, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > 50 * 1024 * 1024) {
    throw new Error('PUBLIC_DATA_SNAPSHOT_FILE_TOO_LARGE');
  }
  const snapshot = JSON.parse(raw);
  const report = await buildPublicDataDryRun(snapshot);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (report.summary.rejectedRows > 0) process.exitCode = 2;
} catch (error) {
  const code = error instanceof Error ? error.message.split(':', 1)[0] : 'PUBLIC_DATA_DRY_RUN_FAILED';
  process.stderr.write(JSON.stringify({ status: 'failed', code }) + '\n');
  process.exitCode = 1;
}
