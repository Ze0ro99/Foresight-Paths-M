$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$scriptDirectory = Join-Path $repoRoot "scripts/windows"
$files = @(
    (Join-Path $scriptDirectory "ForesightWslConfig.psm1"),
    (Join-Path $scriptDirectory "foresight-low-memory.ps1"),
    (Join-Path $scriptDirectory "apply-docker-memory-caps.ps1"),
    (Join-Path $scriptDirectory "run-supabase-mainnet-encrypted-backup.ps1"),
    (Join-Path $repoRoot "solohost/hermes/scripts/Watch-HermesDocker.ps1")
)
foreach ($file in $files) {
    $tokens = $null
    $parseErrors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$parseErrors) | Out-Null
    if ($parseErrors.Count -gt 0) {
        $messages = ($parseErrors | ForEach-Object { $_.Message }) -join "; "
        throw ("PowerShell parse failed for " + $file + ": " + $messages)
    }
    Write-Host "PowerShell syntax valid: $file"
}

Import-Module (Join-Path $scriptDirectory "ForesightWslConfig.psm1") -Force

$fixtureRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("foresight-wsl-test-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $fixtureRoot -Force | Out-Null
try {
    $configPath = Join-Path $fixtureRoot ".wslconfig"
    $statePath = Join-Path $fixtureRoot ".wslconfig.foresight-state.json"
    $backupDirectory = Join-Path $fixtureRoot "backups"
    $legacyBackupPath = Join-Path $fixtureRoot ".wslconfig.foresight-backup"
    $legacyMarkerPath = Join-Path $fixtureRoot ".wslconfig.foresight-created"
    $nl = [Environment]::NewLine
    $originalBytes = [System.Text.UTF8Encoding]::new($false).GetBytes(("# user's original config" + $nl + "[wsl2]" + $nl + "memory=3GB" + $nl))
    [System.IO.File]::WriteAllBytes($configPath, $originalBytes)
    $managedContent = "# Foresight test profile" + $nl + "[wsl2]" + $nl + "memory=2048MB" + $nl + "processors=2" + $nl

    $result = Set-ForesightWslConfig -ConfigPath $configPath -StatePath $statePath -BackupDirectory $backupDirectory -LegacyBackupPath $legacyBackupPath -LegacyCreatedMarkerPath $legacyMarkerPath -Content $managedContent
    if ($result -ne "Applied") { throw "Expected WSL apply result Applied, got $result" }
    if ((Get-Content -LiteralPath $configPath -Raw) -ne $managedContent) { throw "Managed WSL content was not written." }

    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if (!(Test-Path -LiteralPath $state.BackupPath -PathType Leaf)) { throw "Original WSL backup was not created." }
    if ((Get-FileHash -LiteralPath $state.BackupPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $state.OriginalSha256) {
        throw "Original WSL backup SHA-256 does not match recorded state."
    }

    $again = Set-ForesightWslConfig -ConfigPath $configPath -StatePath $statePath -BackupDirectory $backupDirectory -LegacyBackupPath $legacyBackupPath -LegacyCreatedMarkerPath $legacyMarkerPath -Content $managedContent
    if ($again -ne "AlreadyApplied") { throw "Idempotent WSL apply failed: $again" }

    $restored = Restore-ForesightWslConfig -ConfigPath $configPath -StatePath $statePath
    if ($restored -ne "Restored") { throw "Expected WSL restore result Restored, got $restored" }
    $restoredBytes = [System.IO.File]::ReadAllBytes($configPath)
    if ([Convert]::ToBase64String($restoredBytes) -ne [Convert]::ToBase64String($originalBytes)) {
        throw "WSL restore did not preserve the original configuration byte-for-byte."
    }
    if (Test-Path -LiteralPath "$configPath.foresight-managed") { throw "Successful restore should remove the ownership marker." }
    $archived = @(Get-ChildItem -LiteralPath (Join-Path $backupDirectory "Restored") -Filter ".wslconfig.original-*.bak" -File -Force)
    if ($archived.Count -ne 1) { throw "Successful restore should archive and retain exactly one original backup." }
    Write-Host "WSL fixture passed: apply, idempotency, verified backup and byte-exact restore."

    $conflictConfig = Join-Path $fixtureRoot "conflict.wslconfig"
    $conflictState = Join-Path $fixtureRoot "conflict.state.json"
    $conflictBackupDirectory = Join-Path $fixtureRoot "conflict-backups"
    [System.IO.File]::WriteAllText($conflictConfig, "original user data" + $nl, [System.Text.UTF8Encoding]::new($false))
    Set-ForesightWslConfig -ConfigPath $conflictConfig -StatePath $conflictState -BackupDirectory $conflictBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "no-legacy-backup") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "no-legacy-marker") -Content $managedContent | Out-Null
    [System.IO.File]::WriteAllText($conflictConfig, "user edited this file after apply" + $nl, [System.Text.UTF8Encoding]::new($false))
    $conflictText = [System.IO.File]::ReadAllText($conflictConfig)
    $applyRejected = $false
    try {
        Set-ForesightWslConfig -ConfigPath $conflictConfig -StatePath $conflictState -BackupDirectory $conflictBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "no-legacy-backup") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "no-legacy-marker") -Content $managedContent | Out-Null
    } catch { $applyRejected = $true }
    if (!$applyRejected) { throw "Reapply should reject a user-edited .wslconfig." }
    $restoreRejected = $false
    try { Restore-ForesightWslConfig -ConfigPath $conflictConfig -StatePath $conflictState | Out-Null } catch { $restoreRejected = $true }
    if (!$restoreRejected) { throw "Restore should reject a user-edited .wslconfig." }
    if ([System.IO.File]::ReadAllText($conflictConfig) -ne $conflictText) { throw "Conflict handling overwrote user-edited .wslconfig." }
    Write-Host "WSL conflict fixture passed: reapply and restore preserve post-apply user edits."

    $newConfig = Join-Path $fixtureRoot "created.wslconfig"
    $newState = Join-Path $fixtureRoot "created.state.json"
    $newBackupDirectory = Join-Path $fixtureRoot "created-backups"
    Set-ForesightWslConfig -ConfigPath $newConfig -StatePath $newState -BackupDirectory $newBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "no-legacy-backup-2") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "no-legacy-marker-2") -Content $managedContent | Out-Null
    Restore-ForesightWslConfig -ConfigPath $newConfig -StatePath $newState | Out-Null
    if (Test-Path -LiteralPath $newConfig) { throw "Restore should remove only a config created by Foresight." }

    $interruptedConfig = Join-Path $fixtureRoot "interrupted-created.wslconfig"
    $interruptedState = Join-Path $fixtureRoot "interrupted-created.state.json"
    $interruptedBackupDirectory = Join-Path $fixtureRoot "interrupted-created-backups"
    Set-ForesightWslConfig -ConfigPath $interruptedConfig -StatePath $interruptedState -BackupDirectory $interruptedBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "no-legacy-backup-3") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "no-legacy-marker-3") -Content $managedContent | Out-Null
    Remove-Item -LiteralPath $interruptedConfig -Force
    $interruptedResult = Restore-ForesightWslConfig -ConfigPath $interruptedConfig -StatePath $interruptedState
    if ($interruptedResult -ne "AlreadyRestored") { throw "Expected restore recovery for an already-removed helper-created config." }
    if (Test-Path -LiteralPath $interruptedState) { throw "Interrupted restore recovery should clear the state file." }
    if (Test-Path -LiteralPath "$interruptedConfig.foresight-managed") { throw "Interrupted restore recovery should clear the ownership marker." }
    Write-Host "WSL restore recovery fixture passed: interrupted removal completes without changing user files."

    $legacyConfig = Join-Path $fixtureRoot "legacy.wslconfig"
    $legacyState = Join-Path $fixtureRoot "legacy.state.json"
    $legacyBackup = Join-Path $fixtureRoot "legacy.wslconfig.foresight-backup"
    $legacyBackupDirectory = Join-Path $fixtureRoot "legacy-backups"
    [System.IO.File]::WriteAllText($legacyConfig, "user config" + $nl)
    [System.IO.File]::WriteAllText($legacyBackup, "unknown prior backup" + $nl)
    $legacyRejected = $false
    try {
        Set-ForesightWslConfig -ConfigPath $legacyConfig -StatePath $legacyState -BackupDirectory $legacyBackupDirectory -LegacyBackupPath $legacyBackup -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "legacy-marker") -Content $managedContent | Out-Null
    } catch { $legacyRejected = $true }
    if (!$legacyRejected) { throw "Legacy markers without state must require manual review." }

    $orphanConfig = Join-Path $fixtureRoot "orphan.wslconfig"
    $orphanState = Join-Path $fixtureRoot "orphan.state.json"
    $orphanBackupDirectory = Join-Path $fixtureRoot "orphan-backups"
    [System.IO.File]::WriteAllText($orphanConfig, "original" + $nl)
    Set-ForesightWslConfig -ConfigPath $orphanConfig -StatePath $orphanState -BackupDirectory $orphanBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "orphan-legacy-backup") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "orphan-legacy-marker") -Content $managedContent | Out-Null
    Remove-Item -LiteralPath $orphanState -Force
    $orphanRejected = $false
    try {
        Set-ForesightWslConfig -ConfigPath $orphanConfig -StatePath $orphanState -BackupDirectory $orphanBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "orphan-legacy-backup") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "orphan-legacy-marker") -Content $managedContent | Out-Null
    } catch { $orphanRejected = $true }
    if (!$orphanRejected) { throw "A missing state file with a remaining ownership marker must fail closed." }

    $orphanBackupConfig = Join-Path $fixtureRoot "orphan-backup.wslconfig"
    $orphanBackupState = Join-Path $fixtureRoot "orphan-backup.state.json"
    $orphanBackupDirectory = Join-Path $fixtureRoot "orphan-backup-directory"
    [System.IO.Directory]::CreateDirectory($orphanBackupDirectory) | Out-Null
    [System.IO.File]::WriteAllText($orphanBackupConfig, "user configuration" + $nl)
    [System.IO.File]::WriteAllText((Join-Path $orphanBackupDirectory ".wslconfig.original-orphan.bak"), "orphaned user backup")
    $orphanBackupRejected = $false
    try {
        Set-ForesightWslConfig -ConfigPath $orphanBackupConfig -StatePath $orphanBackupState -BackupDirectory $orphanBackupDirectory -LegacyBackupPath (Join-Path $fixtureRoot "orphan-backup-legacy") -LegacyCreatedMarkerPath (Join-Path $fixtureRoot "orphan-backup-marker") -Content $managedContent | Out-Null
    } catch { $orphanBackupRejected = $true }
    if (!$orphanBackupRejected) { throw "A hidden orphaned WSL backup must require manual review." }
    if ([System.IO.File]::ReadAllText($orphanBackupConfig) -ne ("user configuration" + $nl)) { throw "Orphan backup rejection overwrote the current WSL config." }
    Write-Host "WSL legacy fixture passed: ambiguous backup, orphaned marker and hidden orphaned backup are rejected."
} finally {
    Remove-Item -LiteralPath $fixtureRoot -Recurse -Force -ErrorAction SilentlyContinue
}

# Exercise the Docker helper in read-only mode against a deterministic mocked Docker CLI.
$global:MockDockerBadDigest = $false
$global:MockDockerConfigAsDigest = $false
$global:MockDockerUpdateCount = 0

$mockDocker = {
    param([string[]]$DockerArgs)
    if (!$DockerArgs -or $DockerArgs.Count -eq 0) { throw "Mock Docker received no arguments." }

    if ($DockerArgs[0] -eq "inspect") {
        $requested = @($DockerArgs | Select-Object -Skip 1)
        $containers = @(
            [pscustomobject]@{ Name = "/pi-app-pi-hermes-hermes-webui-1"; Id = "container-webui"; Image = "sha256:webui"; Config = @{ Image = $(if ($global:MockDockerConfigAsDigest) { "ghcr.io/nesquena/hermes-webui:0.52.458@sha256:187518489fa11430f71c2bdc246b210e0cb61d20a92de50aef22a66aa325403a" } else { "ghcr.io/nesquena/hermes-webui:0.52.458" }) }; State = @{ Running = $true }; HostConfig = @{ Memory = 536870912; MemorySwap = 805306368 } },
            [pscustomobject]@{ Name = "/pi-app-pi-hermes-hermes-agent-1"; Id = "container-agent"; Image = "sha256:agent"; Config = @{ Image = $(if ($global:MockDockerConfigAsDigest) { "nousresearch/hermes-agent:v2026.9.24@sha256:fca358f12efd65bfaaca05884166f15c0e2788375ca30d77061ac1ebc96452b7" } else { "nousresearch/hermes-agent:v2026.9.24" }) }; State = @{ Running = $true }; HostConfig = @{ Memory = 805306368; MemorySwap = 1073741824 } },
            [pscustomobject]@{ Name = "/pi-app-solohost-remote-gateway-1"; Id = "container-gateway"; Image = "sha256:gateway"; Config = @{ Image = "pinetwork/solohost-remote-gateway:v2.0.0" }; State = @{ Running = $true }; HostConfig = @{ Memory = 201326592; MemorySwap = 402653184 } }
        )
        $selected = @($containers | Where-Object { $_.Name.TrimStart("/") -in $requested })
        return ConvertTo-Json -InputObject $selected -Depth 8 -Compress
    }

    if ($DockerArgs[0] -eq "image" -and $DockerArgs[1] -eq "inspect") {
        $imageId = [string]$DockerArgs[2]
        $digests = switch ($imageId) {
            "sha256:webui" { @("ghcr.io/nesquena/hermes-webui@sha256:187518489fa11430f71c2bdc246b210e0cb61d20a92de50aef22a66aa325403a") }
            "sha256:agent" { @("nousresearch/hermes-agent@sha256:fca358f12efd65bfaaca05884166f15c0e2788375ca30d77061ac1ebc96452b7") }
            default { @() }
        }
        if ($global:MockDockerBadDigest) { $digests = @("wrong/image@sha256:bad") }
        return ConvertTo-Json -InputObject $digests -Compress
    }

    if ($DockerArgs[0] -eq "stats") {
        return @(
            '{"Name":"pi-app-pi-hermes-hermes-webui-1","MemUsage":"298MiB / 1.861GiB"}',
            '{"Name":"pi-app-pi-hermes-hermes-agent-1","MemUsage":"226.6MiB / 1.861GiB"}',
            '{"Name":"pi-app-solohost-remote-gateway-1","MemUsage":"74.38MiB / 1.861GiB"}'
        )
    }
    if ($DockerArgs[0] -eq "update") {
        $global:MockDockerUpdateCount++
        return "mock update"
    }
    throw "Unexpected mock Docker command: $($DockerArgs -join ' ')"
}

$dockerHelper = Join-Path $scriptDirectory "apply-docker-memory-caps.ps1"
& $dockerHelper -DockerInvoker $mockDocker
if ($global:MockDockerUpdateCount -ne 0) { throw "Read-only Docker helper unexpectedly called docker update." }
Write-Host "Docker fixture passed: tag-only Config.Image with pinned RepoDigests is accepted."

$global:MockDockerConfigAsDigest = $true
& $dockerHelper -DockerInvoker $mockDocker
if ($global:MockDockerUpdateCount -ne 0) { throw "Digest-form read-only check unexpectedly mutated containers." }
Write-Host "Docker fixture passed: pinned tag+digest Config.Image form is also accepted."

$global:MockDockerBadDigest = $true
$digestRejected = $false
try { & $dockerHelper -DockerInvoker $mockDocker } catch { $digestRejected = $true }
if (!$digestRejected) { throw "Docker helper should reject an immutable RepoDigest mismatch." }
if ($global:MockDockerUpdateCount -ne 0) { throw "Docker helper mutated containers after a digest mismatch." }
Write-Host "Docker fixture passed: mismatched image digest is rejected before any update."
Write-Host "All PowerShell runtime fixtures passed." -ForegroundColor Green
