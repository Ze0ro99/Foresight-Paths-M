import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const helper = await readFile(new URL('../scripts/windows/apply-docker-memory-caps.ps1', import.meta.url), 'utf8');

test('Live Docker memory helper targets only the existing Hermes and SoloHost gateway containers', () => {
  assert.match(helper, /pi-app-pi-hermes-hermes-webui-1/);
  assert.match(helper, /pi-app-pi-hermes-hermes-agent-1/);
  assert.match(helper, /pi-app-solohost-remote-gateway-1/);
  assert.match(helper, /Memory = "256MiB"/);
  assert.match(helper, /Memory = "768MiB"/);
  assert.match(helper, /Memory = "128MiB"/);
  assert.match(helper, /Invoke-ForesightDocker -Arguments @\("update"/);
  assert.match(helper, /Immutable RepoDigest mismatch/);
  assert.match(helper, /ConfigImage = \[string\]\$item\.Config\.Image/);
  assert.match(helper, /ImageId = \[string\]\$item\.Image/);
  assert.match(helper, /Container identity changed for/);
  assert.match(helper, /ghcr\.io\/nesquena\/hermes-webui@sha256:187518489fa11430f71c2bdc246b210e0cb61d20a92de50aef22a66aa325403a/);
  assert.match(helper, /nousresearch\/hermes-agent@sha256:fca358f12efd65bfaaca05884166f15c0e2788375ca30d77061ac1ebc96452b7/);
  assert.match(helper, /pinetwork\/solohost-remote-gateway:v2\.0\.0/);
  assert.match(helper, /DockerResourceBackup-/);
  assert.ok(helper.includes('C:\\ServerAutomation\\ForesightHomeAgent\\Backups'));
  assert.match(helper, /\[switch\]\$Apply/);
  assert.match(helper, /\[switch\]\$Restore/);
});

test('Aggregate Docker limits retain WSL headroom and image references support tags plus digest verification', () => {
  assert.match(helper, /wslMemoryCap = "2048MiB"/);
  assert.match(helper, /containerBudgetRatio = 0\.60/);
  assert.match(helper, /aggregateBytes -gt \$maximumBytes/);
  assert.match(helper, /Get-ImageRepoDigests/);
  assert.match(helper, /configuredImage -notin \$allowedConfigImages/);
});

test('Live Docker helper validates state and current use before applying in-place limits', () => {
  assert.match(helper, /if \(!\$item\.State\.Running\)/);
  assert.match(helper, /usageBytes -ge \(\$capBytes \* 0\.80\)/);
  assert.match(helper, /containers were not restarted/);
  assert.doesNotMatch(helper, /docker (?:stop|kill|rm|restart|compose)\b/i);
  assert.doesNotMatch(helper, /wsl\.exe\s+--shutdown/i);
  assert.match(helper, /Rolling back containers already changed/);
});
