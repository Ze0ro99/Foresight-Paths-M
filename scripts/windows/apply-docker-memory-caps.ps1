[CmdletBinding()]
param(
    [switch]$Apply,
    [switch]$Restore,
    [string]$BackupFile,
    [scriptblock]$DockerInvoker
)

$ErrorActionPreference = "Stop"
if ($Apply -and $Restore) { throw "Choose -Apply or -Restore, not both." }

$docker = $null
if (-not $DockerInvoker) {
    $dockerCommand = Get-Command docker.exe -ErrorAction Stop | Select-Object -First 1
    $docker = if ([string]::IsNullOrWhiteSpace([string]$dockerCommand.Source)) { $dockerCommand.Name } else { $dockerCommand.Source }
}

function Invoke-ForesightDocker {
    param([Parameter(Mandatory)][string[]]$Arguments)
    if ($DockerInvoker) { return & $DockerInvoker $Arguments }
    return & $docker @Arguments
}
# Preserve the established SoloHost backup location so -Restore can find
# baselines created by the prior helper version without a path override.
$backupRoot = "C:\ServerAutomation\ForesightHomeAgent\Backups"

# Only the existing Hermes and SoloHost application containers are targeted.
# Pi Node, testnet2, Stellar, Horizon, DMR and unrelated containers are excluded.
$targets = @(
    [pscustomobject]@{
        Name = "pi-app-pi-hermes-hermes-webui-1"
        Image = "ghcr.io/nesquena/hermes-webui:0.52.458"
        RepositoryDigest = "ghcr.io/nesquena/hermes-webui@sha256:187518489fa11430f71c2bdc246b210e0cb61d20a92de50aef22a66aa325403a"
        Memory = "448MiB"
        MemorySwap = "640MiB"
    },
    [pscustomobject]@{
        Name = "pi-app-pi-hermes-hermes-agent-1"
        Image = "nousresearch/hermes-agent:v2026.9.24"
        RepositoryDigest = "nousresearch/hermes-agent@sha256:fca358f12efd65bfaaca05884166f15c0e2788375ca30d77061ac1ebc96452b7"
        Memory = "576MiB"
        MemorySwap = "768MiB"
    },
    [pscustomobject]@{
        Name = "pi-app-solohost-remote-gateway-1"
        Image = "pinetwork/solohost-remote-gateway:v2.0.0"
        RepositoryDigest = $null
        Memory = "128MiB"
        MemorySwap = "192MiB"
    }
)

# Keep the aggregate hard limits at or below 60% of the matching WSL cap.
# This leaves at least 40% for the WSL kernel, Docker daemon, networking and
# un-targeted workloads. DMR itself is intentionally not modified by this helper.
$wslMemoryCap = "2048MiB"
$containerBudgetRatio = 0.60

function Convert-MemoryToBytes {
    param([Parameter(Mandatory)][string]$Value)
    $match = [regex]::Match($Value, '^\s*([0-9]+(?:\.[0-9]+)?)\s*(B|KB|MB|GB|KiB|MiB|GiB|TiB)')
    if (!$match.Success) { throw "Cannot parse Docker memory value: $Value" }
    $factor = switch ($match.Groups[2].Value) {
        "B" { 1 }
        "KB" { 1000 }
        "MB" { 1000000 }
        "GB" { 1000000000 }
        "KiB" { 1024 }
        "MiB" { 1MB }
        "GiB" { 1GB }
        "TiB" { 1TB }
    }
    return [long]([double]$match.Groups[1].Value * $factor)
}

function Get-ImageRepoDigests {
    param(
        [Parameter(Mandatory)][string]$ImageId,
        [Parameter(Mandatory)][string]$ContainerName
    )
    $raw = Invoke-ForesightDocker -Arguments @("image","inspect",$ImageId,"--format",'{{json .RepoDigests}}')
    if (-not $?) { throw "Cannot inspect immutable image digest for $ContainerName." }
    if (!$raw) { return @() }
    $parsed = (($raw -join [Environment]::NewLine) | ConvertFrom-Json)
    if ($null -eq $parsed) { return @() }
    return @($parsed | ForEach-Object { [string]$_ })
}

function Assert-TargetImage {
    param(
        [Parameter(Mandatory)]$Target,
        [Parameter(Mandatory)]$Container
    )

    $configuredImage = [string]$Container.Config.Image
    $allowedConfigImages = @([string]$Target.Image)
    if ($Target.RepositoryDigest) {
        $allowedConfigImages += [string]$Target.RepositoryDigest
        $digestSeparator = ([string]$Target.RepositoryDigest).IndexOf('@')
        if ($digestSeparator -ge 0) {
            $digestSuffix = ([string]$Target.RepositoryDigest).Substring($digestSeparator)
            $allowedConfigImages += ([string]$Target.Image + $digestSuffix)
        }
    }
    if ($configuredImage -notin $allowedConfigImages) {
        throw "Configured image reference mismatch for $($Target.Name). No changes were applied."
    }

    $digests = @()
    if ($Target.RepositoryDigest) {
        $digests = @(Get-ImageRepoDigests -ImageId ([string]$Container.Image) -ContainerName $Target.Name)
        if ($digests -notcontains [string]$Target.RepositoryDigest) {
            throw "Immutable RepoDigest mismatch for $($Target.Name). No changes were applied."
        }
    }
    return $digests
}

function Get-Baseline {
    $wslBytes = Convert-MemoryToBytes $wslMemoryCap
    $aggregateBytes = [long](($targets | ForEach-Object { Convert-MemoryToBytes $_.Memory } | Measure-Object -Sum).Sum)
    $maximumBytes = [long][math]::Floor($wslBytes * $containerBudgetRatio)
    if ($aggregateBytes -gt $maximumBytes) {
        throw "Target container memory ceilings exceed 60% of the WSL memory cap. No changes were applied."
    }

    $inspectArgs = @("inspect") + @($targets.Name)
    $inspectRaw = Invoke-ForesightDocker -Arguments $inspectArgs 2>&1
    if (-not $?) { throw "docker inspect failed: $($inspectRaw -join ' ')" }
    $inspected = (($inspectRaw -join [Environment]::NewLine) | ConvertFrom-Json)

    $statsRaw = Invoke-ForesightDocker -Arguments @("stats","--no-stream","--format",'{{json .}}') 2>&1
    if (-not $?) { throw "docker stats failed: $($statsRaw -join ' ')" }

    $stats = @{}
    foreach ($line in $statsRaw) {
        if (!$line) { continue }
        $entry = $line | ConvertFrom-Json
        $stats[[string]$entry.Name] = $entry
    }

    $result = @()
    foreach ($target in $targets) {
        $item = $inspected | Where-Object { $_.Name.TrimStart('/') -eq $target.Name } | Select-Object -First 1
        if (!$item) { throw "Missing expected container: $($target.Name)" }
        if (!$item.State.Running) { throw "Container is not running: $($target.Name). No changes were applied." }
        if (!$stats.ContainsKey($target.Name)) { throw "Missing docker stats for: $($target.Name)" }

        $repoDigests = @(Assert-TargetImage -Target $target -Container $item)
        $usage = ([string]$stats[$target.Name].MemUsage).Split('/')[0].Trim()
        $usageBytes = Convert-MemoryToBytes $usage
        $capBytes = Convert-MemoryToBytes $target.Memory
        if ($usageBytes -ge ($capBytes * 0.80)) {
            throw "Current memory use for $($target.Name) is too close to the proposed cap. No changes were applied."
        }

        $result += [pscustomobject]@{
            Name = $target.Name
            ConfigImage = [string]$item.Config.Image
            ImageId = [string]$item.Image
            RepositoryDigest = [string]$target.RepositoryDigest
            ObservedRepoDigests = $repoDigests
            Id = [string]$item.Id
            Running = [bool]$item.State.Running
            CurrentMemory = [long]$item.HostConfig.Memory
            CurrentMemorySwap = [long]$item.HostConfig.MemorySwap
            CurrentUsage = $usage
            ProposedMemory = $target.Memory
            ProposedMemorySwap = $target.MemorySwap
        }
    }
    return $result
}

Write-Host "FORESIGHT LIVE DOCKER RESOURCE CHECK" -ForegroundColor Cyan
Write-Host "No container is stopped, restarted, recreated, or removed by this helper."

if ($Restore) {
    if (!$BackupFile) {
        $latest = Get-ChildItem -LiteralPath $backupRoot -Filter "DockerResourceBackup-*.json" -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (!$latest) { throw "No resource backup was found." }
        $BackupFile = $latest.FullName
    }
    if (!(Test-Path -LiteralPath $BackupFile -PathType Leaf)) { throw "Backup file not found: $BackupFile" }

    $saved = Get-Content -LiteralPath $BackupFile -Raw | ConvertFrom-Json
    # Verify every identity and digest before changing any container.
    foreach ($item in $saved.Containers) {
        $raw = Invoke-ForesightDocker -Arguments @("inspect",$item.Name) 2>&1
        if (-not $?) { throw "Cannot inspect $($item.Name); restore stopped." }
        $obj = (($raw -join [Environment]::NewLine) | ConvertFrom-Json) | Select-Object -First 1
        if (!$obj.State.Running) { throw "$($item.Name) is not running; restore stopped." }
        if ($obj.Id -ne $item.Id -or $obj.Image -ne $item.ImageId -or $obj.Config.Image -ne $item.ConfigImage) {
            throw "Container identity changed for $($item.Name); restore stopped."
        }
        if ($item.RepositoryDigest) {
            $repoDigests = @(Get-ImageRepoDigests -ImageId ([string]$obj.Image) -ContainerName $item.Name)
            if ($repoDigests -notcontains [string]$item.RepositoryDigest) {
                throw "Immutable image digest changed for $($item.Name); restore stopped."
            }
        }
    }

    foreach ($item in $saved.Containers) {
        Invoke-ForesightDocker -Arguments @("update","--memory",[string]$item.CurrentMemory,"--memory-swap",[string]$item.CurrentMemorySwap,$item.Name)
        if (-not $?) { throw "Restore failed for $($item.Name); backup retained at $BackupFile" }
        Write-Host "RESTORED: $($item.Name)"
    }
    Write-Host "Original memory limits restored. Backup retained: $BackupFile" -ForegroundColor Green
    return
}

$baseline = Get-Baseline
$baseline | Format-Table Name,CurrentUsage,CurrentMemory,CurrentMemorySwap,ProposedMemory,ProposedMemorySwap -AutoSize

if (!$Apply) {
    Write-Host "READ-ONLY MODE. Use -Apply to save a backup and apply these limits." -ForegroundColor Yellow
    return
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
if (!(Test-Path -LiteralPath $backupRoot -PathType Container)) {
    New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
}
$BackupFile = Join-Path $backupRoot "DockerResourceBackup-$stamp.json"
[pscustomobject]@{
    SchemaVersion = 2
    CreatedAt = (Get-Date).ToString("o")
    Computer = $env:COMPUTERNAME
    WslMemoryCap = $wslMemoryCap
    AggregateContainerMemoryCap = (($baseline | ForEach-Object { Convert-MemoryToBytes $_.ProposedMemory } | Measure-Object -Sum).Sum)
    Containers = $baseline
} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $BackupFile -Encoding UTF8

$changed = New-Object System.Collections.ArrayList
try {
    foreach ($item in $baseline) {
        Invoke-ForesightDocker -Arguments @("update","--memory",$item.ProposedMemory,"--memory-swap",$item.ProposedMemorySwap,$item.Name)
        if (-not $?) { throw "Docker update failed for $($item.Name)." }
        [void]$changed.Add($item)
        Write-Host "APPLIED: $($item.Name)" -ForegroundColor Green
    }
} catch {
    Write-Warning "An update failed. Rolling back containers already changed."
    foreach ($item in $changed) {
        Invoke-ForesightDocker -Arguments @("update","--memory",[string]$item.CurrentMemory,"--memory-swap",[string]$item.CurrentMemorySwap,$item.Name) | Out-Null
    }
    throw
}

Write-Host "Memory ceilings applied in place; containers were not restarted." -ForegroundColor Green
Write-Host "Backup: $BackupFile"
Invoke-ForesightDocker -Arguments @("stats","--no-stream","--format","table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}")
Write-Host "Rollback: run this script with -Restore -BackupFile <backup-path>"
