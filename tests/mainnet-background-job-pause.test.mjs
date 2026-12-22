import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../supabase/migrations/20261222010000_mainnet_pause_background_jobs_during_recovery.sql', import.meta.url),
  'utf8',
);

test('Mainnet recovery migration unschedules recurring project-owned jobs by stable names', () => {
  const names = [
    'pi-mainnet-chain-indexer',
    'pi-mainnet-public-24h-overview-refresh',
    'foresight-mainnet-news-refresh',
    'foresight-mainnet-cisa-kev-refresh',
    'foresight-mainnet-hazard-refresh',
    'prune-mainnet-operational-chain-window',
    'prune-pi-user-analysis-history',
  ];
  for (const name of names) assert.ok(migration.includes(name), 'missing scheduled job ' + name);
  assert.match(migration, /to_regclass\('cron\.job'\)/);
  assert.match(migration, /cron\.unschedule\(v_jobid\)/);
});

test('Mainnet recovery migration changes only schedule metadata and preserves data', () => {
  // Ignore explanatory comments; inspect only executable SQL tokens.
  const executableSql = migration.split('\n').filter((line) => !line.trimStart().startsWith('--')).join('\n');
  assert.doesNotMatch(executableSql.toUpperCase(), /DELETE FROM|TRUNCATE|DROP TABLE|VACUUM|UPDATE PUBLIC[.]|INSERT INTO/);
  assert.match(migration, /does not delete rows/);
  assert.match(migration, /Apply only after PostgreSQL accepts SQL connections again/);
});
