import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const helper = await readFile(new URL('../scripts/windows/foresight-low-memory.ps1', import.meta.url), 'utf8');

test('Windows low-memory helper is inspection-first and does not restart or stop services', () => {
  assert.match(helper, /docker\.exe stats --no-stream/);
  assert.match(helper, /docker\.exe ps --all/);
  assert.match(helper, /wsl\.exe --status/);
  assert.match(helper, /wsl\.exe --list --verbose/);
  assert.doesNotMatch(helper, /wsl\.exe\s+--shutdown/i);
  assert.doesNotMatch(helper, /docker\.exe\s+(?:stop|kill|rm|restart)\b/i);
  assert.doesNotMatch(helper, /Stop-Process|Restart-Service|Stop-Service/i);
  assert.match(helper, /memory=1536MB/);
  assert.match(helper, /processors=\$cpuLimit/);
  assert.match(helper, /swap=2GB/);
  assert.match(helper, /autoMemoryReclaim=gradual/);
  assert.match(helper, /RestoreWslLimits/);
  assert.match(helper, /\.wslconfig\.foresight-backup/);
});

test('Windows low-memory helper only writes WSL limits when explicitly requested', () => {
  assert.match(helper, /\[switch\]\$ApplyWslLimits/);
  assert.match(helper, /if \(\$ApplyWslLimits\) \{/);
  assert.match(helper, /if \(\$RestoreWslLimits\) \{/);
  assert.match(helper, /does not elevate privileges/);
  assert.match(helper, /settings take effect the next time WSL2 starts/);
});
