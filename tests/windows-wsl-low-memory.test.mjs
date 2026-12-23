import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const helper = await readFile(new URL('../scripts/windows/foresight-low-memory.ps1', import.meta.url), 'utf8');
const wslModule = await readFile(new URL('../scripts/windows/ForesightWslConfig.psm1', import.meta.url), 'utf8');

test('Windows low-memory helper is inspection-first and does not restart or stop services', () => {
  assert.match(helper, /docker\.exe stats --no-stream/);
  assert.match(helper, /docker\.exe ps --all/);
  assert.match(helper, /wsl\.exe --status/);
  assert.match(helper, /wsl\.exe --list --verbose/);
  assert.doesNotMatch(helper, /wsl\.exe\s+--shutdown/i);
  assert.doesNotMatch(helper, /docker\.exe\s+(?:stop|kill|rm|restart)\b/i);
  assert.doesNotMatch(helper, /Stop-Process|Restart-Service|Stop-Service/i);
  assert.match(helper, /memory=2048MB/);
  assert.match(helper, /processors=\$cpuLimit/);
  assert.match(helper, /swap=2GB/);
  assert.match(helper, /autoMemoryReclaim=gradual/);
  assert.match(helper, /Set-ForesightWslConfig/);
  assert.match(helper, /Restore-ForesightWslConfig/);
});

test('WSL settings are only written when explicitly requested and are hash-guarded', () => {
  assert.match(helper, /\[switch\]\$ApplyWslLimits/);
  assert.match(helper, /if \(\$ApplyWslLimits\) \{/);
  assert.match(helper, /if \(\$RestoreWslLimits\) \{/);
  assert.match(helper, /does not elevate privileges/);
  assert.match(helper, /settings take effect the next time WSL2 starts/i);
  assert.match(helper, /\.wslconfig\.foresight-state\.json/);
  assert.match(wslModule, /Refusing to overwrite user changes/);
  assert.match(wslModule, /foresight-managed/);
  assert.match(wslModule, /untracked Foresight WSL backup exists/);
  assert.match(wslModule, /Join-Path .*"Restored"/);
  assert.match(wslModule, /OriginalSha256/);
  assert.match(wslModule, /ManagedSha256/);
  assert.match(wslModule, /ReadAllBytes/);
  assert.match(wslModule, /WriteAllBytes/);
  assert.match(wslModule, /Foresight WSL ownership\/backup markers/);
});
