import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const diagnostics = await readFile(
  new URL('../supabase/ops/mainnet-load-watch.sql', import.meta.url),
  'utf8',
);

function executableStatements(source) {
  const withoutComments = source
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

test('Mainnet load watch contains only standalone SELECT statements', () => {
  const statements = executableStatements(diagnostics);
  assert.equal(statements.length, 13, 'expected all 13 diagnostic queries');
  for (const statement of statements) {
    assert.match(statement, /^select\b/i, 'non-SELECT statement found');
  }
});

test('Mainnet load watch does not invoke maintenance or schedule mutation routines', () => {
  const executableSql = executableStatements(diagnostics)
    .join('\n')
    .replace(/'(?:''|[^'])*'/g, "''")
    .toLowerCase();
  assert.doesNotMatch(
    executableSql,
    /\b(insert|update|delete|truncate|alter|drop|create|vacuum|reindex|refresh|call|do)\b/,
    'maintenance or mutation SQL found in the diagnostic watch',
  );
  assert.doesNotMatch(
    executableSql,
    /cron\.(unschedule|schedule)|prune_operational_chain_window\s*\(/,
    'diagnostic must never execute or schedule the retention function',
  );
});
