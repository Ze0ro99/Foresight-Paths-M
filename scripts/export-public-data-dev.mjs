#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fetchPublicDevSnapshot } from '../lib/public-data-dev-export.mjs';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

const projectRef = option('--project-ref');
const outputPath = option('--out') ?? './public-snapshot.json';
const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ?? process.env.SUPABASE_PUBLISHABLE_KEY
  ?? process.env.SUPABASE_ANON_KEY;

try {
  const result = await fetchPublicDevSnapshot({
    projectRef,
    supabaseUrl,
    publishableKey,
  });
  const output = resolve(outputPath);
  await writeFile(output, JSON.stringify(result.snapshot, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'wx',
  });
  process.stdout.write(JSON.stringify({
    status: 'exported',
    output,
    ...result.report,
  }, null, 2) + '\n');
} catch (error) {
  const code = error instanceof Error
    ? error.message.split(':', 1)[0]
    : 'PUBLIC_DEV_EXPORT_FAILED';
  process.stderr.write(JSON.stringify({ status: 'failed', code }) + '\n');
  process.exitCode = 1;
}
