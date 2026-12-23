[CmdletBinding()]
param(
    [switch]$ApplyWslLimits,
    [switch]$RestoreWslLimits
)

$ErrorActionPreference = "Stop"

if ($ApplyWslLimits -and $RestoreWslLimits) {
    throw "Choose either -ApplyWslLimits or -RestoreWslLimits, not both."
}

$computer = Get-CimInstance -ClassName Win32_ComputerSystem
$totalRamGB = [math]::Round($computer.TotalPhysicalMemory / 1GB, 2)
$processorCount = [math]::Max(1, (Get-CimInstance -ClassName Win32_Processor | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum)
$profile = [Environment]::GetFolderPath("UserProfile")
$wslConfigPath = Join-Path $profile ".wslconfig"
$wslStatePath = Join-Path $profile ".wslconfig.foresight-state.json"
$legacyBackupPath = Join-Path $profile ".wslconfig.foresight-backup"
$legacyCreatedMarkerPath = Join-Path $profile ".wslconfig.foresight-created"
$backupDirectory = Join-Path $profile "ForesightWslBackups"

Import-Module (Join-Path $PSScriptRoot "ForesightWslConfig.psm1") -Force

Write-Host ""
Write-Host "Foresight Paths - Windows / Docker / Pi Desktop low-memory check" -ForegroundColor Cyan
Write-Host ("Physical RAM: {0} GB" -f $totalRamGB)
Write-Host ("Logical processors: {0}" -f $processorCount)
Write-Host "This script does not elevate privileges, install software, restart services, or stop containers."

if (Get-Command wsl.exe -ErrorAction SilentlyContinue) {
    Write-Host ""
    Write-Host "WSL status:"
    & wsl.exe --status 2>&1
    Write-Host ""
    Write-Host "WSL distributions:"
    & wsl.exe --list --verbose 2>&1
} else {
    Write-Warning "wsl.exe was not found."
}

if (Get-Command docker.exe -ErrorAction SilentlyContinue) {
    Write-Host ""
    Write-Host "Docker engine:"
    $dockerInfo = & docker.exe info --format "{{.ServerVersion}}" 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host ("Docker engine reachable: {0}" -f ($dockerInfo -join " "))
        Write-Host ""
        Write-Host "Containers (read-only):"
        & docker.exe ps --all --format "table {{.Names}}\t{{.Image}}\t{{.Status}}" 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "Current container resource usage (read-only):"
            & docker.exe stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}" 2>&1
        }
    } else {
        Write-Warning "Docker CLI exists, but the engine is not reachable. No start/restart was attempted."
        $dockerInfo | ForEach-Object { Write-Host $_ }
    }
} else {
    Write-Warning "docker.exe was not found."
}

Write-Host ""
Write-Host "Relevant Windows processes (read-only):"
Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessName -match "docker|pi|wsl|hermes" } |
    Sort-Object -Property WS -Descending |
    Select-Object -First 20 ProcessName, Id, @{Name="MemoryMB";Expression={[math]::Round($_.WS / 1MB, 1)}} |
    Format-Table -AutoSize

if ($totalRamGB -lt 8) {
    Write-Warning "This host is below Docker Desktop's documented Windows RAM requirement. Resource caps reduce contention; they cannot guarantee that local model inference will fit."
    Write-Host "On a 4 GB device: keep to one Hermes task at a time; do not run local Supabase or a full Pi Node together with DMR inference."
    Write-Host "Use an external model provider only when its free quota is confirmed; otherwise leave model-backed work paused and keep the deterministic/local tools available."
}

if ($ApplyWslLimits) {
    if ($totalRamGB -lt 3.5) {
        throw "Refusing to apply the profile because physical RAM is below 3.5 GB."
    }

    $cpuLimit = [math]::Min(2, $processorCount)
    $wslSettings = @"
# Foresight low-memory profile. Managed with hash-guarded apply/restore.
[wsl2]
memory=2048MB
processors=$cpuLimit
swap=2GB
localhostForwarding=true

[experimental]
autoMemoryReclaim=gradual
"@

    $applyResult = Set-ForesightWslConfig -ConfigPath $wslConfigPath -StatePath $wslStatePath -BackupDirectory $backupDirectory -LegacyBackupPath $legacyBackupPath -LegacyCreatedMarkerPath $legacyCreatedMarkerPath -Content $wslSettings

    Write-Host ""
    Write-Host ("WSL profile result: {0}" -f $applyResult) -ForegroundColor Green
    Write-Host "Per-user WSL2 cap: 2048 MB RAM, up to 2 CPU cores, 2 GB swap, gradual memory reclaim."
    Write-Host "The Docker container memory ceilings in the companion helper total 1152 MiB (56.25% of this WSL cap), leaving at least 896 MiB of WSL headroom."
    Write-Host "No running process was stopped. Settings take effect the next time WSL2 starts; this script deliberately does not stop WSL or restart Docker/Pi Desktop."
    Write-Host ("State file: {0}" -f $wslStatePath)
    if (Test-Path -LiteralPath $backupDirectory -PathType Container) {
        Write-Host ("Original configuration backups: {0}" -f $backupDirectory)
    }
}

if ($RestoreWslLimits) {
    $restoreResult = Restore-ForesightWslConfig -ConfigPath $wslConfigPath -StatePath $wslStatePath
    Write-Host ("WSL profile result: {0}" -f $restoreResult) -ForegroundColor Green
    Write-Host "Original user configuration was restored byte-for-byte. The verified backup is retained."
}

Write-Host ""
Write-Host "Inspection finished. No payment, wallet, Supabase, or repository secrets were read."
