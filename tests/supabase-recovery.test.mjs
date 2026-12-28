import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  assertDatabaseBackupReadiness,
  assertMainnetDatabaseTarget,
  environmentSummary,
  hashFileSha256,
  parseDatabaseUrl,
  readFileTail,
} from '../scripts/supabase-recovery.mjs';

test('database URL parsing keeps connection values out of diagnostic summaries', () => {
  const fixtureUrl = new URL('postgresql://db.example.supabase.co:5432/postgres?sslmode=require');
  fixtureUrl.username = 'unit-test-user';
  const parsed = parseDatabaseUrl(fixtureUrl.toString());
  assert.equal(parsed.host, 'db.example.supabase.co');
  assert.equal(parsed.port, '5432');
  assert.equal(parsed.database, 'postgres');
  assert.equal(parsed.username, 'unit-test-user');
  assert.equal(parsed.password, '');
  assert.equal(parsed.sslmode, 'require');
  const summary = JSON.stringify(environmentSummary({ DATABASE_URL: fixtureUrl.toString() }));
  assert.equal(summary.includes('unit-test-user'), false);
});

test('database URL rejects unsupported or incomplete input', () => {
  assert.throws(() => parseDatabaseUrl('https://example.com'), /postgres/);
  assert.throws(() => parseDatabaseUrl('postgresql:///postgres'), /host/);
  assert.throws(() => parseDatabaseUrl(''), /not configured/);
});

test('database target validation accepts only Mainnet direct and project-specific pooler hosts', () => {
  const direct = new URL('postgresql://db.zbnhrfndkonltgvwsiev.supabase.co:5432/postgres?sslmode=require');
  direct.username = 'postgres';
  const pooler = new URL('postgresql://aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require');
  pooler.username = ['postgres', 'zbnhrfndkonltgvwsiev'].join('.');
  const dev = new URL('postgresql://db.mlrbbnjoczpfmbgewgrm.supabase.co:5432/postgres?sslmode=require');
  dev.username = 'postgres';

  assert.equal(assertMainnetDatabaseTarget(direct.toString()).host, 'db.zbnhrfndkonltgvwsiev.supabase.co');
  assert.equal(assertMainnetDatabaseTarget(pooler.toString()).username, 'postgres.zbnhrfndkonltgvwsiev');
  assert.throws(() => assertMainnetDatabaseTarget(dev.toString()), /must target Supabase Mainnet/);
});

test('backup readiness permits a normal read-write Mainnet connection', () => {
  const result = assertDatabaseBackupReadiness(
    '2026-12-28 12:00:00+00|f|off|68 MB',
  );
  assert.deepEqual(result, {
    checkedAt: '2026-12-28 12:00:00+00',
    databaseSize: '68 MB',
  });
});

test('backup readiness blocks recovery, read-only and malformed probes', () => {
  assert.throws(
    () => assertDatabaseBackupReadiness('2026-12-28 12:00:00+00|t|off|68 MB'),
    /still in recovery/,
  );
  assert.throws(
    () => assertDatabaseBackupReadiness('2026-12-28 12:00:00+00|f|on|68 MB'),
    /read-only/,
  );
  assert.throws(
    () => assertDatabaseBackupReadiness(''),
    /incomplete result/,
  );
  assert.throws(
    () => assertDatabaseBackupReadiness(null),
    /did not return a result/,
  );
});

test('environment summary reports presence without revealing values', () => {
  const fixtureUrl = new URL('postgresql://db.example/postgres');
  fixtureUrl.username = 'fixture-user';
  const syntheticKey = 'x'.repeat(48);
  const env = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: syntheticKey,
    DATABASE_URL: fixtureUrl.toString(),
  };
  const summary = environmentSummary(env);
  assert.equal(summary.supabaseUrl, true);
  assert.equal(summary.serviceRoleOrSecretKey, true);
  assert.equal(summary.databaseUrl, true);
  assert.equal(summary.managementAccessToken, false);
  assert.equal(JSON.stringify(summary).includes(syntheticKey), false);
  assert.equal(JSON.stringify(summary).includes('fixture-user'), false);
});

test('backup integrity verification streams SHA-256 and reads only a bounded footer tail', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'foresight-supabase-recovery-'));
  const backupPath = path.join(directory, 'backup_pre_agent.sql');
  const content = Buffer.alloc(3 * 1024 * 1024, 0x61);
  const footer = Buffer.from('PostgreSQL database dump complete\\n');
  footer.copy(content, content.length - footer.length);
  writeFileSync(backupPath, content);

  try {
    const expected = createHash('sha256').update(content).digest('hex');
    assert.equal(await hashFileSha256(backupPath), expected);
    const tail = await readFileTail(backupPath, 512);
    assert.ok(Buffer.byteLength(tail) <= 512);
    assert.match(tail, /PostgreSQL database dump complete/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
