#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  appendFileSync, chmodSync, createReadStream, createWriteStream, existsSync, mkdirSync,
  openSync, readFileSync, readSync, closeSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PROJECT_REF = 'zbnhrfndkonltgvwsiev';
const ROOT = process.cwd();
const DIAGNOSTICS_SQL = path.resolve(ROOT, 'supabase/ops/recovery-diagnostics.sql');
const BACKUP_MAGIC = Buffer.from('FPDBENC1', 'ascii');
const BACKUP_HEADER_BYTES = 20; // 8-byte magic + 12-byte AES-GCM nonce
const BACKUP_TAG_BYTES = 16;
const BACKUP_AAD = Buffer.from('Foresight Paths Mainnet PostgreSQL backup v1:' + PROJECT_REF, 'utf8');
const BACKUP_FOOTER = Buffer.from('PostgreSQL database dump complete', 'utf8');

export function parseBackupEncryptionKey(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new Error('SUPABASE_BACKUP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 random bytes).');
  }
  return Buffer.from(value, 'hex');
}

function assertBackupEncryptionKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('An AES-256 backup encryption key (32 bytes) is required.');
  }
}

function fixedTailAppend(current, chunk, maxBytes = 512) {
  if (chunk.length >= maxBytes) return chunk.subarray(chunk.length - maxBytes);
  const combined = Buffer.concat([current, chunk]);
  return combined.length <= maxBytes ? combined : combined.subarray(combined.length - maxBytes);
}

/**
 * Encrypt a PostgreSQL dump stream directly to disk with AES-256-GCM.
 * No plaintext SQL file is created. The returned verification is performed
 * by streaming the ciphertext back through the authenticated decryptor.
 */
export async function writeEncryptedBackupFromStream(readable, outputPath, key, {
  nonce = randomBytes(12),
} = {}) {
  assertBackupEncryptionKey(key);
  if (!Buffer.isBuffer(nonce) || nonce.length !== 12) {
    throw new Error('AES-GCM nonce must be exactly 12 bytes.');
  }

  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(BACKUP_AAD);
  const output = createWriteStream(outputPath, { flags: 'wx', mode: 0o600 });
  try {
    output.write(Buffer.concat([BACKUP_MAGIC, nonce]));
    await pipeline(readable, cipher, output);
    appendFileSync(outputPath, cipher.getAuthTag(), { mode: 0o600 });
    try { chmodSync(outputPath, 0o600); } catch {}

    const encryptedBytes = statSync(outputPath).size;
    const ciphertextSha256 = await hashFileSha256(outputPath);
    const verification = await verifyEncryptedBackup(outputPath, key);
    return {
      encryptedBytes,
      ciphertextSha256,
      plaintextBytes: verification.plaintextBytes,
      plaintextSha256: verification.plaintextSha256,
    };
  } catch (error) {
    try { output.destroy(); } catch {}
    try { unlinkSync(outputPath); } catch {}
    throw error;
  }
}

/**
 * Authenticates and verifies an encrypted dump without writing plaintext to disk.
 * A successful result proves GCM authentication, SHA-256 and the pg_dump footer.
 */
function readEncryptedBackupContainer(filePath) {
  const size = statSync(filePath).size;
  if (size <= BACKUP_HEADER_BYTES + BACKUP_TAG_BYTES + 1024) {
    throw new Error('Encrypted backup is too small or truncated.');
  }
  const descriptor = openSync(filePath, 'r');
  const header = Buffer.alloc(BACKUP_HEADER_BYTES);
  const tag = Buffer.alloc(BACKUP_TAG_BYTES);
  try {
    const headerBytes = readSync(descriptor, header, 0, header.length, 0);
    const tagBytes = readSync(descriptor, tag, 0, tag.length, size - BACKUP_TAG_BYTES);
    if (headerBytes !== BACKUP_HEADER_BYTES || tagBytes !== BACKUP_TAG_BYTES) {
      throw new Error('Encrypted backup header or authentication tag is truncated.');
    }
  } finally {
    closeSync(descriptor);
  }
  if (!header.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) {
    throw new Error('Encrypted backup file magic/version is invalid.');
  }
  return { size, nonce: header.subarray(BACKUP_MAGIC.length), tag };
}

export async function verifyEncryptedBackup(filePath, key) {
  assertBackupEncryptionKey(key);
  const { size, nonce, tag } = readEncryptedBackupContainer(filePath);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(BACKUP_AAD);
  decipher.setAuthTag(tag);

  const hash = createHash('sha256');
  let plaintextBytes = 0;
  let tail = Buffer.alloc(0);
  const verifier = new Transform({
    transform(chunk, encoding, callback) {
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
      hash.update(data);
      plaintextBytes += data.length;
      tail = fixedTailAppend(tail, data, 512);
      callback();
    },
  });
  const sink = new Writable({
    write(chunk, encoding, callback) {
      callback();
    },
  });

  await pipeline(
    createReadStream(filePath, {
      start: BACKUP_HEADER_BYTES,
      end: size - BACKUP_TAG_BYTES - 1,
    }),
    decipher,
    verifier,
    sink,
  );

  const footerText = tail.toString('utf8').trimEnd();
  if (plaintextBytes < 1024 || !footerText.endsWith(BACKUP_FOOTER.toString('utf8'))) {
    throw new Error('Decrypted backup is incomplete or missing the terminal PostgreSQL completion footer.');
  }
  return {
    plaintextBytes,
    plaintextSha256: hash.digest('hex'),
    footerVerified: true,
    authentication: 'AES-256-GCM verified',
  };
}

export function parseLocalRestoreDatabaseUrl(value) {
  const parsed = parseDatabaseUrl(value);
  const host = parsed.host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('SUPABASE_RESTORE_DATABASE_URL must target a local loopback PostgreSQL instance only.');
  }
  if (parsed.sslmode !== 'disable' && parsed.sslmode !== 'require') {
    throw new Error('SUPABASE_RESTORE_DATABASE_URL has an unsupported SSL mode.');
  }
  return parsed;
}

export function parseDatabaseUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('DATABASE_URL is not configured.');
  }
  const parsed = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('DATABASE_URL must use the postgres or postgresql scheme.');
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!parsed.hostname || !database || !parsed.username) {
    throw new Error('DATABASE_URL is missing its host, database name, or username.');
  }
  return {
    host: parsed.hostname,
    port: parsed.port || '5432',
    database,
    username: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    sslmode: parsed.searchParams.get('sslmode') || 'require',
  };
}

export function assertDatabaseBackupReadiness(result) {
  if (typeof result !== 'string') {
    throw new Error('Mainnet SQL readiness probe did not return a result; refusing to start pg_dump.');
  }
  const [checkedAt, inRecovery, transactionReadOnly, databaseSize] =
    result.split('|').map((part) => part.trim());
  if (!checkedAt || !Number.isFinite(Date.parse(checkedAt)) ||
      !inRecovery || !transactionReadOnly || !databaseSize) {
    throw new Error('Mainnet SQL readiness probe returned an incomplete result; refusing to start pg_dump.');
  }
  if (!['f', 'false'].includes(inRecovery.toLowerCase())) {
    throw new Error('Mainnet PostgreSQL is still in recovery; refusing to start pg_dump.');
  }
  if (transactionReadOnly.toLowerCase() !== 'off') {
    throw new Error('Mainnet PostgreSQL session is read-only; refusing to start pg_dump.');
  }
  return { checkedAt, databaseSize };
}

export function assertMainnetDatabaseTarget(value) {
  const parsed = parseDatabaseUrl(value);
  const host = parsed.host.toLowerCase();
  const username = parsed.username.toLowerCase();
  const directHost = `db.${PROJECT_REF}.supabase.co`;
  const isDirectMainnet = host === directHost;
  const isMainnetPooler = host.endsWith('.pooler.supabase.com') &&
    username === `postgres.${PROJECT_REF}`;

  if (!isDirectMainnet && !isMainnetPooler) {
    throw new Error(
      `DATABASE_URL must target Supabase Mainnet project ${PROJECT_REF}; refusing to operate on an unverified database host.`
    );
  }
  return parsed;
}

export function environmentSummary(env = process.env) {
  const has = (...keys) => keys.some((key) => typeof env[key] === 'string' && env[key].length > 0);
  return {
    projectRefConfigured: true,
    supabaseUrl: has('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'),
    publishableKey: has('SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY'),
    serviceRoleOrSecretKey: has('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'),
    managementAccessToken: has('SUPABASE_ACCESS_TOKEN'),
    databaseUrl: has('DATABASE_URL', 'SUPABASE_DB_URL'),
  };
}

export function loadEnvFiles(files = ['.env.local', '.env']) {
  const loaded = [];
  for (const file of files) {
    const fullPath = path.resolve(ROOT, file);
    if (!existsSync(fullPath)) continue;
    const content = readFileSync(fullPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2] ?? '';
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) value = value.slice(1, -1);
      if (process.env[key] === undefined) process.env[key] = value;
    }
    loaded.push(file);
  }
  return loaded;
}

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    timeout: options.timeout ?? 20_000,
    windowsHide: true,
    shell: false,
    env: options.env ?? process.env,
  });
}

function outputLine(label, value) {
  process.stdout.write(label.padEnd(32) + value + '\n');
}

function getToolVersion(command, args = ['--version']) {
  const result = run(command, args);
  if (result.error || result.status !== 0) return { available: false, version: null };
  const version = String(result.stdout ?? '').trim().split(/\r?\n/)[0].slice(0, 120);
  return { available: true, version };
}

function databaseEnvironment(databaseUrl) {
  const parsed = assertMainnetDatabaseTarget(databaseUrl);
  return {
    ...process.env,
    PGHOST: parsed.host,
    PGPORT: parsed.port,
    PGDATABASE: parsed.database,
    PGUSER: parsed.username,
    PGPASSWORD: parsed.password,
    PGSSLMODE: parsed.sslmode,
    PGCONNECT_TIMEOUT: '8',
  };
}

async function checkHttpHealth() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY;
  if (!url || !apiKey) return { state: 'skipped_missing_url_or_publishable_key' };
  try {
    const endpoint = new URL('/auth/v1/health', url);
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(7_000),
      cache: 'no-store',
    });
    return { state: response.ok ? 'reachable' : 'http_error', httpStatus: response.status };
  } catch (error) {
    return { state: 'network_error', message: String(error?.name ?? 'fetch_failed') };
  }
}

async function checkDatabase() {
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) return { state: 'skipped_missing_DATABASE_URL' };
  let connectionEnv;
  try {
    connectionEnv = databaseEnvironment(databaseUrl);
  } catch (error) {
    return { state: 'rejected_target', diagnostic: String(error?.message ?? 'invalid_database_target') };
  }
  const result = run('psql', [
    '-X', '-v', 'ON_ERROR_STOP=1', '-A', '-t',
    '-c',
    "SELECT now(), pg_is_in_recovery(), current_setting('transaction_read_only'), pg_size_pretty(pg_database_size(current_database()));",
  ], { env: connectionEnv, timeout: 12_000 });
  if (result.error || result.status !== 0) {
    const diagnostic = String(result.stderr ?? result.error?.message ?? 'connection_failed')
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-3)
      .join(' ')
      .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[redacted-database-url]');
    return { state: 'failed', diagnostic: diagnostic.slice(0, 500) };
  }
  return { state: 'connected', result: String(result.stdout ?? '').trim() };
}

/**
 * Restore an authenticated encrypted dump directly into a local disposable
 * PostgreSQL database. Remote Supabase URLs (including Mainnet and Dev) are
 * rejected so this helper cannot overwrite a hosted project.
 */
export async function restoreEncryptedBackupToLocalDatabase({
  backupPath,
  key,
  databaseUrl,
  acknowledgment,
  spawnImpl = spawn,
} = {}) {
  if (acknowledgment !== 'LOCAL_DISPOSABLE_DATABASE_ONLY') {
    throw new Error('Set the explicit LOCAL_DISPOSABLE_DATABASE_ONLY acknowledgment before restoring.');
  }
  if (typeof backupPath !== 'string' || !backupPath) {
    throw new Error('SUPABASE_ENCRYPTED_BACKUP_PATH is required.');
  }
  assertBackupEncryptionKey(key);
  const parsed = parseLocalRestoreDatabaseUrl(databaseUrl);
  const verified = await verifyEncryptedBackup(backupPath, key);
  const { size, nonce, tag } = readEncryptedBackupContainer(backupPath);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(BACKUP_AAD);
  decipher.setAuthTag(tag);

  const restoreEnv = {
    ...process.env,
    PGHOST: parsed.host,
    PGPORT: parsed.port,
    PGDATABASE: parsed.database,
    PGUSER: parsed.username,
    PGPASSWORD: parsed.password,
    PGSSLMODE: parsed.sslmode,
    PGCONNECT_TIMEOUT: '8',
  };
  const child = spawnImpl('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '--no-password'], {
    env: restoreEnv,
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
  });
  let stderrTail = '';
  child.stderr.on('data', (chunk) => {
    stderrTail = fixedTailAppend(Buffer.from(stderrTail, 'utf8'), Buffer.from(chunk), 4096).toString('utf8');
  });
  const exited = new Promise((resolve) => {
    child.once('error', (error) => resolve({ code: null, signal: null, error }));
    child.once('close', (code, signal) => resolve({ code, signal, error: null }));
  });

  const timeout = setTimeout(() => {
    try { child.kill('SIGTERM'); } catch {}
    setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 5000).unref?.();
  }, 60 * 60 * 1000);
  timeout.unref?.();
  try {
    await pipeline(
      createReadStream(backupPath, {
        start: BACKUP_HEADER_BYTES,
        end: size - BACKUP_TAG_BYTES - 1,
      }),
      decipher,
      child.stdin,
    );
    const exit = await exited;
    if (exit.error || exit.code !== 0) {
      throw new Error(
        'Local restore failed (exit=' + String(exit.code) + ', signal=' + String(exit.signal || 'none') + '); ' +
        String(exit.error?.message ?? stderrTail.slice(-1200)).slice(0, 1200)
      );
    }
    return { restored: true, targetDatabase: parsed.database, ...verified };
  } catch (error) {
    try { child.kill('SIGTERM'); } catch {}
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function secureBackupDirectory() {
  const base = process.env.SUPABASE_BACKUP_DIR
    ? path.resolve(process.env.SUPABASE_BACKUP_DIR)
    : path.resolve(ROOT, 'recovery-backups');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const directory = path.join(base, timestamp);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  try { chmodSync(base, 0o700); } catch {}
  try { chmodSync(directory, 0o700); } catch {}
  return directory;
}

export async function hashFileSha256(filePath) {
  const hash = createHash('sha256');
  const stream = createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

export async function readFileTail(filePath, maxBytes = 512) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError('maxBytes must be a positive safe integer.');
  }
  const size = statSync(filePath).size;
  if (size === 0) return '';
  const stream = createReadStream(filePath, {
    start: Math.max(0, size - maxBytes),
    end: size - 1,
  });
  let tail = '';
  for await (const chunk of stream) tail += chunk.toString('utf8');
  return tail;
}

async function runBackup() {
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL or SUPABASE_DB_URL before creating the backup.');
  const encryptionKey = parseBackupEncryptionKey(process.env.SUPABASE_BACKUP_ENCRYPTION_KEY);
  const connectionEnv = databaseEnvironment(databaseUrl);
  const readiness = await checkDatabase();
  if (readiness.state !== 'connected') {
    throw new Error(
      'Mainnet SQL readiness check failed; pg_dump was not started. ' +
      String(readiness.diagnostic ?? readiness.state).slice(0, 500)
    );
  }
  const readinessSummary = assertDatabaseBackupReadiness(readiness.result);
  outputLine('Database readiness', 'confirmed (not in recovery / read-write)');
  outputLine('Database size', readinessSummary.databaseSize);
  const pgDump = getToolVersion('pg_dump');
  if (!pgDump.available) throw new Error('pg_dump is required. Run the tooling preparation script first.');
  const versionMatch = pgDump.version?.match(/\b(\d+)\./);
  if (!versionMatch || Number(versionMatch[1]) < 17) {
    throw new Error('pg_dump 17 or later is required for the PostgreSQL 17 Mainnet project.');
  }

  const directory = secureBackupDirectory();
  const partial = path.join(directory, 'backup_pre_agent.sql.enc.partial');
  const finalPath = path.join(directory, 'backup_pre_agent.sql.enc');
  const child = spawn('pg_dump', ['--no-password', '--format=plain'], {
    env: connectionEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let stderrTail = '';
  child.stderr.on('data', (chunk) => {
    stderrTail = fixedTailAppend(Buffer.from(stderrTail, 'utf8'), Buffer.from(chunk), 4096).toString('utf8');
  });
  const exited = new Promise((resolve) => {
    child.once('error', (error) => resolve({ code: null, signal: null, error }));
    child.once('close', (code, signal) => resolve({ code, signal, error: null }));
  });

  const timeout = setTimeout(() => {
    try { child.kill('SIGTERM'); } catch {}
    setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 5000).unref?.();
  }, 60 * 60 * 1000);
  timeout.unref?.();

  try {
    const encrypted = await writeEncryptedBackupFromStream(child.stdout, partial, encryptionKey);
    const exit = await exited;
    if (exit.error || exit.code !== 0) {
      throw new Error(
        'pg_dump failed (exit=' + String(exit.code) + ', signal=' + String(exit.signal || 'none') + '); ' +
        String(exit.error?.message ?? stderrTail.slice(-1200)).slice(0, 1200) +
        '; no plaintext dump was written.'
      );
    }

    renameSync(partial, finalPath);
    const manifest = {
      createdAtUtc: new Date().toISOString(),
      projectRef: PROJECT_REF,
      databaseBackup: path.basename(finalPath),
      encryptedBytes: encrypted.encryptedBytes,
      ciphertextSha256: encrypted.ciphertextSha256,
      decryptedPlaintextBytes: encrypted.plaintextBytes,
      decryptedPlaintextSha256: encrypted.plaintextSha256,
      format: 'Foresight AES-256-GCM encrypted PostgreSQL plain-format dump',
      encryption: {
        algorithm: 'AES-256-GCM',
        keySource: 'SUPABASE_BACKUP_ENCRYPTION_KEY (32 random bytes; not stored in manifest)',
        nonceBytes: 12,
        authenticationTagBytes: 16,
        authenticatedData: 'Foresight Paths Mainnet PostgreSQL backup v1:' + PROJECT_REF,
      },
      verification: {
        ciphertextSha256: 'computed',
        gcmAuthentication: 'passed',
        pgDumpCompletionFooter: 'passed',
        plaintextSha256AfterAuthenticatedDecrypt: 'computed',
        plaintextWasWrittenToDisk: false,
      },
      note: 'Logical database backup only. Storage objects and provider-managed global configuration require separate backup procedures.',
    };
    const manifestPath = path.join(directory, 'backup_manifest.json');
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
    try { chmodSync(manifestPath, 0o600); } catch {}
    outputLine('Backup status', 'encrypted and verified');
    outputLine('Backup file', finalPath);
    outputLine('Encrypted size', String(encrypted.encryptedBytes) + ' bytes');
    outputLine('Ciphertext SHA-256', encrypted.ciphertextSha256);
    outputLine('Decrypted verification', 'AES-256-GCM, footer and SHA-256 passed');
    return { directory, finalPath, manifestPath, ...encrypted };
  } catch (error) {
    try { child.kill('SIGTERM'); } catch {}
    try { unlinkSync(partial); } catch {}
    try { unlinkSync(finalPath); } catch {}
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function runDiagnostics() {
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL or SUPABASE_DB_URL before running diagnostics.');
  const connectionEnv = databaseEnvironment(databaseUrl);
  if (!existsSync(DIAGNOSTICS_SQL)) throw new Error('Diagnostics SQL file not found: ' + DIAGNOSTICS_SQL);
  const result = run('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-f', DIAGNOSTICS_SQL], {
    env: connectionEnv,
    timeout: 60_000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      'Read-only diagnostics failed. No SQL mutations were attempted. ' +
      String(result.stderr ?? result.error?.message ?? 'diagnostics_failed').split(/\r?\n/).slice(-5).join(' ').slice(0, 900)
    );
  }
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
}

export async function main(args = process.argv.slice(2)) {
  loadEnvFiles();
  const mode = args[0] || '--preflight';

  if (mode === '--backup') {
    await runBackup();
    return 0;
  }
  if (mode === '--diagnostics') {
    runDiagnostics();
    return 0;
  }
  if (mode === '--restore-drill') {
    const key = parseBackupEncryptionKey(process.env.SUPABASE_BACKUP_ENCRYPTION_KEY);
    const result = await restoreEncryptedBackupToLocalDatabase({
      backupPath: process.env.SUPABASE_ENCRYPTED_BACKUP_PATH,
      key,
      databaseUrl: process.env.SUPABASE_RESTORE_DATABASE_URL,
      acknowledgment: process.env.SUPABASE_RESTORE_TARGET_ACK,
    });
    outputLine('Restore drill', 'successful (local target only)');
    outputLine('Target database', result.targetDatabase);
    outputLine('Restored plaintext bytes', String(result.plaintextBytes));
    outputLine('Verified plaintext SHA-256', result.plaintextSha256);
    return 0;
  }
  if (mode !== '--preflight') {
    throw new Error('Usage: node scripts/supabase-recovery.mjs [--preflight|--backup|--diagnostics|--restore-drill]');
  }

  outputLine('Project ref', PROJECT_REF);
  outputLine('Node.js', process.version);
  const tools = [
    ['Supabase CLI', 'supabase', ['--version']],
    ['PostgreSQL client', 'psql', ['--version']],
    ['pg_dump', 'pg_dump', ['--version']],
    ['pg_restore', 'pg_restore', ['--version']],
    ['Deno', 'deno', ['--version']],
    ['jq', 'jq', ['--version']],
  ];
  for (const [label, command, versionArgs] of tools) {
    const result = getToolVersion(command, versionArgs);
    outputLine(label, result.available ? result.version : 'not installed');
  }

  const docker = run('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 8_000 });
  outputLine('Docker engine', !docker.error && docker.status === 0
    ? String(docker.stdout ?? '').trim() || 'reachable'
    : 'not reachable (not started by this script)');

  const summary = environmentSummary();
  for (const [name, value] of Object.entries(summary)) {
    outputLine('Credential ' + name, value ? 'present (value hidden)' : 'missing');
  }

  const http = await checkHttpHealth();
  outputLine('Supabase Auth HTTP', http.state === 'reachable'
    ? 'reachable (HTTP ' + http.httpStatus + ')'
    : http.state === 'http_error'
      ? 'HTTP ' + http.httpStatus
      : http.state);

  const db = await checkDatabase();
  outputLine('PostgreSQL connection', db.state);
  if (db.result) outputLine('PostgreSQL probe', db.result);
  if (db.diagnostic) outputLine('PostgreSQL error', db.diagnostic);

  outputLine('Mutation policy', 'no migrations, writes, cleanup, or VACUUM were run');
  if (db.state !== 'connected') return 2;
  return 0;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    process.stderr.write('Recovery tool stopped: ' + String(error?.message ?? error) + '\n');
    process.exitCode = 1;
  });
}
