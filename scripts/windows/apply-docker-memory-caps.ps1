[CmdletBinding()]
param(
    [switch]$Apply,
    [switch]$Restore,
    [string]$BackupFile
)

$ErrorActionPreference = "Stop"
if ($Apply -and $Restore) { throw "Choose -Apply or -Restore, not both." }

$dockerCmd = Get-Command docker.exe -ErrorAction Stop | Select-Object -First 1
$docker = $dockerCmd.Source
$backupRoot = "C:\ServerAutomation\ForesightHomeAgent\Backups"

# Only the existing Hermes and SoloHost application containers are targeted.
# Pi Node, testnet2, Stellar, Horizon and unrelated containers are excluded.
$targets = @(
    [pscustomobject]@{ Name = "pi-app-pi-hermes-hermes-webui-1"; Image = "ghcr.io/nesquena/hermes-webui:0.52.458@sha256:187518489fa11430f71c2bdc246b210e0cb61d20a92de50aef22a66aa325403a"; Memory = "512MiB"; MemorySwap = "768MiB" },
    [pscustomobject]@{ Name = "pi-app-pi-hermes-hermes-agent-1"; Image = "nousresearch/hermes-agent:v2026.9.24@sha256:fca358f12efd65bfaaca05884166f15c0e2788375ca30d77061ac1ebc96452b7"; Memory = "768MiB"; MemorySwap = "1GiB" },
    [pscustomobject]@{ Name = "pi-app-solohost-remote-gateway-1"; Image = "pinetwork/solohost-remote-gateway:v2.0.0"; Memory = "192MiB"; MemorySwap = "384MiB" }
)

function Convert-MemoryToBytes {
    param([string]$Value)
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
    return ([double]$match.Groups[1].Value) * $factor
}

function Get-Baseline {
    $inspectRaw = & $docker inspect @($targets.Name) 2>&1
    if ($LASTEXITCODE -ne 0) { throw "docker inspect failed: $($inspectRaw -join ' ')" }
    $inspected = (($inspectRaw -join [Environment]::NewLine) | ConvertFrom-Json)

    $statsRaw = & $docker stats --no-stream --format '{{json .}}' 2>&1
    if ($LASTEXITCODE -ne 0) { throw "docker stats failed: $($statsRaw -join ' ')" }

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
        if ([string]$item.Config.Image -ne $target.Image) { throw "Image mismatch for $($target.Name). No changes were applied." }
        if (!$item.State.Running) { throw "Container is not running: $($target.Name). No changes were applied." }
        if (!$stats.ContainsKey($target.Name)) { throw "Missing docker stats for: $($target.Name)" }

        $usage = ([string]$stats[$target.Name].MemUsage).Split('/')[0].Trim()
        $usageBytes = Convert-MemoryToBytes $usage
        $capBytes = Convert-MemoryToBytes $target.Memory
        if ($usageBytes -ge ($capBytes * 0.80)) {
            throw "Current memory use for $($target.Name) is too close to the proposed cap. No changes were applied."
        }

        $result += [pscustomobject]@{
            Name = $target.Name
            Image = [string]$item.Config.Image
            Id = $item.Id
            Running = $item.State.Running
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
        $latest = Get-ChildItem -LiteralPath $backupRoot -Filter "DockerResourceBackup-*.json" -File |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if (!$latest) { throw "No resource backup was found." }
        $BackupFile = $latest.FullName
    }
    if (!(Test-Path -LiteralPath $BackupFile)) { throw "Backup file not found: $BackupFile" }

    $saved = Get-Content -LiteralPath $BackupFile -Raw | ConvertFrom-Json
    foreach ($item in $saved.Containers) {
        $raw = & $docker inspect $item.Name 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Cannot inspect $($item.Name); restore stopped." }
        $obj = (($raw -join [Environment]::NewLine) | ConvertFrom-Json)
        if (!$obj.State.Running) { throw "$($item.Name) is not running; restore stopped." }
        if ($obj.Id -ne $item.Id -or $obj.Config.Image -ne $item.Image) { throw "Container identity changed for $($item.Name); restore stopped." }
    }
    foreach ($item in $saved.Containers) {
        & $docker update --memory ([string]$item.CurrentMemory) --memory-swap ([string]$item.CurrentMemorySwap) $item.Name
        if ($LASTEXITCODE -ne 0) { throw "Restore failed for $($item.Name); backup retained at $BackupFile" }
        Write-Host "RESTORED: $($item.Name)"
    }
    Write-Host "Original memory limits restored. Backup retained: $BackupFile" -ForegroundColor Green
    exit 0
}

$baseline = Get-Baseline
$baseline | Format-Table Name,CurrentUsage,CurrentMemory,CurrentMemorySwap,ProposedMemory,ProposedMemorySwap -AutoSize

if (!$Apply) {
    Write-Host "READ-ONLY MODE. Use -Apply to save a backup and apply these limits." -ForegroundColor Yellow
    exit 0
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
if (!(Test-Path -LiteralPath $backupRoot)) {
    New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
}
$BackupFile = Join-Path $backupRoot "DockerResourceBackup-$stamp.json"
[pscustomobject]@{
    SchemaVersion = 1
    CreatedAt = (Get-Date).ToString("o")
    Computer = $env:COMPUTERNAME
    Containers = $baseline
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $BackupFile -Encoding UTF8

$changed = New-Object System.Collections.ArrayList
try {
    foreach ($item in $baseline) {
        & $docker update --memory $item.ProposedMemory --memory-swap $item.ProposedMemorySwap $item.Name
        if ($LASTEXITCODE -ne 0) { throw "Docker update failed for $($item.Name)." }
        [void]$changed.Add($item)
        Write-Host "APPLIED: $($item.Name)" -ForegroundColor Green
    }
} catch {
    Write-Warning "An update failed. Rolling back containers already changed."
    foreach ($item in $changed) {
        & $docker update --memory ([string]$item.CurrentMemory) --memory-swap ([string]$item.CurrentMemorySwap) $item.Name | Out-Null
    }
    throw
}

Write-Host "Memory ceilings applied in place; containers were not restarted." -ForegroundColor Green
Write-Host "Backup: $BackupFile"
& $docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"
Write-Host "Rollback: run this script with -Restore -BackupFile <backup-path>"
