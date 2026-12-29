import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PassThrough, Readable } from 'node:stream';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  assertDatabaseBackupReadiness,
  assertMainnetDatabaseTarget,
  environmentSummary,
  hashFileSha256,
  parseBackupEncryptionKey,
  parseDatabaseUrl,
  parseLocalRestoreDatabaseUrl,
  readFileTail,
  restoreEncryptedBackupToLocalDatabase,
  verifyEncryptedBackup,
  writeEncryptedBackupFromStream,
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
  const footer = Buffer.from('PostgreSQL database dump complete\n');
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

test('backup encryption key requires exactly 32 random bytes encoded as hex', () => {
  const key = parseBackupEncryptionKey('ab'.repeat(32));
  assert.equal(key.length, 32);
  assert.throws(() => parseBackupEncryptionKey('too-short'), /exactly 64 hexadecimal/);
  assert.throws(() => parseBackupEncryptionKey('zz'.repeat(32)), /exactly 64 hexadecimal/);
});

test('backup stream is encrypted at rest and authenticated decrypt verifies footer and SHA-256', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'foresight-encrypted-backup-'));
  const encryptedPath = path.join(directory, 'backup.sql.enc');
  const key = parseBackupEncryptionKey('23'.repeat(32));
  const plain = Buffer.concat([
    Buffer.from('-- PostgreSQL database dump\n'),
    Buffer.alloc(4096, 0x61),
    Buffer.from('\nPostgreSQL database dump complete\n'),
  ]);
  try {
    const result = await writeEncryptedBackupFromStream(
      Readable.from([plain.subarray(0, 101), plain.subarray(101)]),
      encryptedPath,
      key,
      { nonce: Buffer.from('00112233445566778899aabb', 'hex') },
    );
    const encrypted = readFileSync(encryptedPath);
    assert.equal(encrypted.subarray(0, 8).toString('ascii'), 'FPDBENC1');
    assert.equal(encrypted.includes(Buffer.from('PostgreSQL database dump complete')), false);
    assert.equal(result.plaintextBytes, plain.length);
    assert.equal(result.plaintextSha256, createHash('sha256').update(plain).digest('hex'));

    const verified = await verifyEncryptedBackup(encryptedPath, key);
    assert.equal(verified.footerVerified, true);
    assert.equal(verified.authentication, 'AES-256-GCM verified');
    assert.equal(verified.plaintextSha256, result.plaintextSha256);
    assert.equal(verified.plaintextBytes, plain.length);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('encrypted backup rejects a wrong key and modified ciphertext', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'foresight-encrypted-tamper-'));
  const encryptedPath = path.join(directory, 'backup.sql.enc');
  const corruptedPath = path.join(directory, 'backup-corrupted.sql.enc');
  const key = parseBackupEncryptionKey('45'.repeat(32));
  const plain = Buffer.concat([
    Buffer.alloc(4096, 0x62),
    Buffer.from('\nPostgreSQL database dump complete\n'),
  ]);
  try {
    await writeEncryptedBackupFromStream(Readable.from([plain]), encryptedPath, key);
    await assert.rejects(
      () => verifyEncryptedBackup(encryptedPath, parseBackupEncryptionKey('56'.repeat(32))),
    );

    const changed = readFileSync(encryptedPath);
    changed[24] ^= 0x01;
    writeFileSync(corruptedPath, changed, { mode: 0o600 });
    await assert.rejects(() => verifyEncryptedBackup(corruptedPath, key));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("authenticated but incomplete dump is rejected and its partial ciphertext is removed", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'foresight-encrypted-incomplete-'));
  const partialPath = path.join(directory, 'backup.sql.enc.partial');
  const key = parseBackupEncryptionKey('67'.repeat(32));
  const incompleteDump = Buffer.alloc(4096, 0x63);
  try {
    await assert.rejects(
      () => writeEncryptedBackupFromStream(Readable.from([incompleteDump]), partialPath, key),
      /terminal PostgreSQL completion footer/,
    );
    assert.equal(existsSync(partialPath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("local restore target accepts loopback PostgreSQL and rejects hosted Mainnet or Dev URLs", () => {
  const local = new URL("postgresql://postgres:local-only@127.0.0.1:5432/foresight_restore?sslmode=disable");
  const parsed = parseLocalRestoreDatabaseUrl(local.toString());
  assert.equal(parsed.host, "127.0.0.1");
  assert.equal(parsed.database, "foresight_restore");

  const mainnet = new URL("postgresql://postgres:secret@db.zbnhrfndkonltgvwsiev.supabase.co:5432/postgres?sslmode=require");
  const dev = new URL("postgresql://postgres:secret@db.mlrbbnjoczpfmbgewgrm.supabase.co:5432/postgres?sslmode=require");
  assert.throws(() => parseLocalRestoreDatabaseUrl(mainnet.toString()), /local loopback/);
  assert.throws(() => parseLocalRestoreDatabaseUrl(dev.toString()), /local loopback/);
});

test("local restore requires explicit disposable-target acknowledgment", async () => {
  await assert.rejects(() => restoreEncryptedBackupToLocalDatabase({
    backupPath: "unused.enc",
    key: parseBackupEncryptionKey("78".repeat(32)),
    databaseUrl: "postgresql://postgres:local@127.0.0.1:5432/restore?sslmode=disable",
  }), /LOCAL_DISPOSABLE_DATABASE_ONLY/);
});

test("local restore streams authenticated plaintext directly to local psql stdin", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "foresight-local-restore-"));
  const encryptedPath = path.join(directory, "backup.sql.enc");
  const key = parseBackupEncryptionKey("89".repeat(32));
  const plain = Buffer.concat([
    Buffer.from("-- isolated test database dump\\n"),
    Buffer.alloc(2048, 0x64),
    Buffer.from("\\nPostgreSQL database dump complete\\n"),
  ]);
  const received = [];
  let spawnTarget = null;
  try {
    await writeEncryptedBackupFromStream(Readable.from([plain]), encryptedPath, key);
    const result = await restoreEncryptedBackupToLocalDatabase({
      backupPath: encryptedPath,
      key,
      databaseUrl: "postgresql://postgres:local@127.0.0.1:5432/foresight_restore?sslmode=disable",
      acknowledgment: "LOCAL_DISPOSABLE_DATABASE_ONLY",
      spawnImpl: (command, args, options) => {
        spawnTarget = { command, args, host: options.env.PGHOST, database: options.env.PGDATABASE };
        const child = new EventEmitter();
        child.stdin = new PassThrough();
        child.stderr = new PassThrough();
        child.kill = () => child.emit("close", null, "SIGTERM");
        child.stdin.on("data", (chunk) => received.push(Buffer.from(chunk)));
        child.stdin.on("end", () => setImmediate(() => child.emit("close", 0, null)));
        return child;
      },
    });

    assert.equal(result.restored, true);
    assert.deepEqual(spawnTarget, {
      command: "psql",
      args: ["-X", "-v", "ON_ERROR_STOP=1", "--no-password"],
      host: "127.0.0.1",
      database: "foresight_restore",
    });
    assert.deepEqual(Buffer.concat(received), plain);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
