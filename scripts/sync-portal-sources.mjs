import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY_PATH = path.join(ROOT, 'config', 'portal-repositories.json');
const OUTPUT_DIR = path.join(ROOT, 'integrations', 'portal-sources');
const MANIFEST_PATH = path.join(OUTPUT_DIR, 'manifest.json');
const EXCLUDES = [
  '.git', '.env', '.env.*', '.npmrc', '.pypirc', '.netrc', '.docker', '.aws',
  '.azure', '.ssh', '.kube', '.config/gcloud', 'credentials*', 'secrets*',
  'node_modules', '.next', '.vercel', '.turbo', 'coverage', 'dist', 'build',
  '.cache', '*.pem', '*.key', '*.p12', '*.pfx', '*.ppk', '*.crt', '*.cer',
  '*.der', '*.asc', '*.gpg', '*.jks', '*.keystore', '*.mobileprovision',
  '*.tfstate', '*.kubeconfig', 'id_rsa', 'id_ed25519', '*.sqlite', '*.db'
];

export function validateRegistry(registry) {
  if (!registry || registry.schemaVersion !== 1) throw new Error('Unsupported portal registry schema.');
  const target = registry.destination;
  if (!target || !['mainnet', 'testnet'].includes(target.network)) throw new Error('Destination network must be explicit.');
  if (!target.repository || !target.applicationUrl || !target.supabaseProject) throw new Error('Destination identity is incomplete.');
  if (target.productionWritesAllowed !== false) throw new Error('Source synchronization must not authorize production writes.');
  if (target.network === 'mainnet' && target.paymentAuthority !== 'central-mainnet-platform') throw new Error('Mainnet payment authority is invalid.');
  if (target.network === 'testnet' && target.paymentAuthority !== 'testnet-gated') throw new Error('Testnet payment authority is invalid.');
  const sync = registry.synchronization;
  if (!sync || sync.autoMerge !== false || sync.productionDeploy !== false || sync.executeImportedSource !== false) {
    throw new Error('Source sync must remain PR-only, non-deploying and non-executing.');
  }
  if (!Array.isArray(registry.portals) || registry.portals.length !== 9) throw new Error('Exactly nine specialist repositories are required.');
  const ids = new Set();
  const repos = new Set();
  for (const portal of registry.portals) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(portal.id || '')) throw new Error('Invalid portal id.');
    if (ids.has(portal.id)) throw new Error('Duplicate portal id: ' + portal.id);
    if (!/^Ze0ro99\/[A-Za-z0-9._-]+$/.test(portal.repository || '')) throw new Error('Invalid source repository.');
    if (repos.has(portal.repository)) throw new Error('Duplicate source repository: ' + portal.repository);
    if (portal.branch !== 'main' || !portal.deploymentUrl || !portal.deploymentUrl.startsWith('https://')) throw new Error('Portal branch or deployment URL is invalid.');
    ids.add(portal.id);
    repos.add(portal.repository);
  }
  return true;
}

export function isSensitivePath(filePath) {
  const normalized = filePath.replace(/\\\\/g, '/');
  const base = normalized.split('/').pop() || '';
  if (/^\\.env(?:$|\\.(?!example$|sample$))/.test(base)) return true;
  if (/^(?:id_rsa|id_ed25519)(?:$|\\.)/.test(base)) return true;
  if (/^(?:\\.npmrc|\\.pypirc|\\.netrc)$/i.test(base)) return true;
  if (/^(?:credentials?|secrets?)(?:$|[._-])/i.test(base)) return true;
  if (/^kubeconfig$/i.test(base)) return true;
  if (/(?:^|\\/)(?:\\.aws|\\.azure|\\.ssh|\\.kube|\\.docker|\\.config\\/gcloud)(?:\\/|$)/i.test(normalized)) return true;
  return /\\.(?:pem|key|p12|pfx|ppk|crt|cer|der|asc|gpg|jks|keystore|mobileprovision|tfstate|kubeconfig|sqlite|db)$/i.test(base);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error('Portal source sync failed while running ' + command + '. Check repository access.');
  return (result.stdout || '').trim();
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function loadRegistry() {
  const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
  validateRegistry(registry);
  if (registry.destination.repository !== process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY) {
    throw new Error('This portal registry does not match the current parent repository.');
  }
  return registry;
}

function verifyManifest(registry) {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.destinationNetwork !== registry.destination.network || manifest.destinationRepository !== registry.destination.repository) {
    throw new Error('Snapshot manifest belongs to a different network or parent repository.');
  }
  if (!Array.isArray(manifest.portals) || manifest.portals.length !== 9) throw new Error('Snapshot manifest must contain nine portal records.');
  for (const item of manifest.portals) {
    const archive = path.join(ROOT, item.archive);
    const bytes = readFileSync(archive);
    if (sha256(bytes) !== item.sha256) throw new Error('Archive checksum mismatch: ' + item.id);
  }
  return manifest;
}

function gitEnv(token) {
  return {
    ...process.env,
    GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: 'http.extraheader',
    GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic ' + Buffer.from('x-access-token:' + token).toString('base64'),
    GIT_CONFIG_KEY_1: 'init.defaultObjectFormat',
    GIT_CONFIG_VALUE_1: 'sha256'
  };
}

function syncSources(registry) {
  const token = process.env.PORTAL_SYNC_READ_TOKEN;
  if (!token || token.trim().length < 20) {
    throw new Error('PORTAL_SYNC_READ_TOKEN is missing. Add a fine-grained GitHub token with Contents: Read access to all nine specialist repositories as an Actions secret in this parent repository.');
  }
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const workspace = mkdtempSync(path.join(tmpdir(), 'foresight-portal-sync-'));
  const records = [];
  try {
    for (const portal of registry.portals) {
      const checkout = path.join(workspace, portal.id);
      const env = gitEnv(token);
      const clone = spawnSync('git', ['clone', '--quiet', '--depth=1', '--branch', portal.branch, 'https://github.com/' + portal.repository + '.git', checkout], {
        encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: 'ignore', env
      });
      if (clone.error || clone.status !== 0) throw new Error('Unable to read ' + portal.repository + '. Check PORTAL_SYNC_READ_TOKEN permissions.');

      const commit = run('git', ['-C', checkout, 'rev-parse', 'HEAD']);
      const fileList = execFileSync('git', ['-C', checkout, 'ls-files', '-z'], { encoding: 'buffer' }).toString('utf8');
      const trackedFiles = fileList.split('\0').filter(Boolean);
      const sensitive = trackedFiles.filter(isSensitivePath);
      if (sensitive.length) throw new Error('Sensitive-looking tracked files block export from ' + portal.repository + ': ' + sensitive.slice(0, 5).join(', '));

      const tarArgs = [
        '-cf', '-', '--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner',
        ...EXCLUDES.flatMap((item) => ['--exclude=' + item]),
        '-C', checkout, '.'
      ];
      const tar = spawnSync('tar', tarArgs, { maxBuffer: 128 * 1024 * 1024 });
      if (tar.error || tar.status !== 0 || !tar.stdout) throw new Error('Unable to archive source for ' + portal.repository + '.');
      const gzip = spawnSync('gzip', ['-n', '-c'], { input: tar.stdout, maxBuffer: 128 * 1024 * 1024 });
      if (gzip.error || gzip.status !== 0 || !gzip.stdout) throw new Error('Unable to compress source for ' + portal.repository + '.');

      const archive = 'integrations/portal-sources/' + portal.id + '.tar.gz';
      const archiveBytes = gzip.stdout;
      writeFileSync(path.join(ROOT, archive), archiveBytes);
      records.push({
        id: portal.id,
        repository: portal.repository,
        branch: portal.branch,
        commit,
        deploymentUrl: portal.deploymentUrl,
        archive,
        bytes: archiveBytes.length,
        sha256: sha256(archiveBytes)
      });
    }

    const manifest = {
      schemaVersion: 1,
      destinationNetwork: registry.destination.network,
      destinationRepository: registry.destination.repository,
      destinationApplicationUrl: registry.destination.applicationUrl,
      destinationSupabaseProject: registry.destination.supabaseProject,
      sourceCount: records.length,
      sourceMode: 'immutable source snapshots; not loaded or executed by the application',
      paymentBoundary: registry.destination.network === 'mainnet'
        ? 'Existing Mainnet Pi payment and entitlement authority remains in the Mainnet parent platform.'
        : 'Testnet remains isolated; Mainnet receipts and entitlements are never copied.',
      portals: records
    };
    writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
    verifyManifest(registry);
    process.stdout.write(JSON.stringify({
      network: registry.destination.network,
      destinationRepository: registry.destination.repository,
      portalCount: records.length,
      sourceCommits: records.map(({ id, commit }) => ({ id, commit })),
      snapshotVerification: 'passed',
      nextStep: 'Review the generated source snapshot PR. Runtime imports and application wiring remain a separate acceptance gate.'
    }, null, 2) + '\n');
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  const registry = loadRegistry();
  if (process.argv.includes('--validate-only')) {
    process.stdout.write(JSON.stringify({ valid: true, network: registry.destination.network, destination: registry.destination.repository, portals: registry.portals.length }) + '\n');
  } else if (process.argv.includes('--verify')) {
    verifyManifest(registry);
    process.stdout.write('Portal snapshot manifest and all nine checksums are valid.\n');
  } else {
    try { syncSources(registry); }
    catch (error) {
      process.stderr.write((error instanceof Error ? error.message : 'Portal source sync failed.') + '\n');
      process.exitCode = 1;
    }
  }
}
