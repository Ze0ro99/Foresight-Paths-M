[CmdletBinding()]
param(
    [switch]$InstallTask,
    [switch]$UninstallTask,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$TaskName = "ForesightPaths-Hermes-HealthRecovery"
$ImagePrefix = "nousresearch/hermes-agent"
$RequiredFreeMemoryForRestartMB = 768
$Llama32RecommendedFreeMemoryMB = 3072
$RestartWindowMinutes = 30
$MaximumRestartsInWindow = 2

$StateDirectory = Join-Path $env:LOCALAPPDATA "ForesightPaths\HermesDockerWatchdog"
$LogPath = Join-Path $StateDirectory "watchdog.log"
$StatePath = Join-Path $StateDirectory "state.json"
$LockPath = Join-Path $StateDirectory "watchdog.lock"

function Initialize-StateDirectory {
    if (-not (Test-Path -LiteralPath $StateDirectory)) {
        New-Item -Path $StateDirectory -ItemType Directory -Force | Out-Null
    }
}

function Write-WatchdogLog {
    param([Parameter(Mandatory = $true)][string]$Message)
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss K"), $Message
    Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8
}

function Install-WatchdogTask {
    if (-not $PSCommandPath) {
        throw "Save this script to a stable local path before installing the scheduled task."
    }

    $powerShellExe = (Get-Command "powershell.exe" -ErrorAction Stop).Source
    $arguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
    $action = New-ScheduledTaskAction -Execute $powerShellExe -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 365)
    $userId = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew

    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "Checks only the local Foresight/Hermes container and performs bounded recovery." -Force | Out-Null
    Write-Host "Scheduled task installed: $TaskName (every five minutes while this Windows user is logged in)."
    Write-Host "It does not restart Docker Desktop, reset WSL, pull images, or delete volumes."
}

function Remove-WatchdogTask {
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($null -eq $task) {
        Write-Host "Scheduled task is not installed: $TaskName"
        return
    }

    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Scheduled task removed: $TaskName"
}

function Get-FreeMemoryMB {
    try {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem
        return [int][Math]::Floor($os.FreePhysicalMemory / 1024)
    }
    catch {
        return -1
    }
}

function Get-DockerContainer {
    $ids = @(& docker ps -a --filter "label=pi.ui.primary=true" --format "{{.ID}}" 2>$null | Where-Object { $_ -match "^[0-9a-f]{12,64}$" })

    if ($ids.Count -eq 0) {
        # Older local Hermes installs may not carry the SoloHost primary label.
        $ids = @(& docker ps -a --filter "ancestor=$ImagePrefix" --format "{{.ID}}" 2>$null | Where-Object { $_ -match "^[0-9a-f]{12,64}$" })
    }

    if ($ids.Count -ne 1) {
        if ($ids.Count -gt 1) {
            Write-WatchdogLog "Skipped: found multiple Hermes candidates; no container was changed."
        }
        else {
            Write-WatchdogLog "No matching Hermes container found; nothing changed."
        }
        return $null
    }

    $json = (& docker inspect $ids[0] 2>$null | Out-String)
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($json)) {
        Write-WatchdogLog "Could not inspect the selected container; nothing changed."
        return $null
    }

    $container = @($json | ConvertFrom-Json)[0]
    $image = [string]$container.Config.Image
    if (-not $image.StartsWith($ImagePrefix, [StringComparison]::OrdinalIgnoreCase)) {
        Write-WatchdogLog "Skipped: selected container does not use the expected Hermes Agent image."
        return $null
    }

    $labelsProperty = $container.Config.PSObject.Properties["Labels"]
    $labels = if ($null -ne $labelsProperty) { $labelsProperty.Value } else { $null }
    if ($null -ne $labels -and $null -ne $labels.PSObject.Properties["pi.ui.primary"]) {
        if ([string]$labels.'pi.ui.primary' -ne "true") {
            Write-WatchdogLog "Skipped: container is not marked as the SoloHost primary service."
            return $null
        }
    }

    return $container
}

function Get-RecentRestartTimes {
    if (-not (Test-Path -LiteralPath $StatePath)) {
        return @()
    }

    try {
        $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
        $allTimes = @($state.restartTimes)
        $cutoff = (Get-Date).ToUniversalTime().AddMinutes(-$RestartWindowMinutes)
        return @($allTimes | Where-Object {
            try { ([DateTimeOffset]::Parse([string]$_).UtcDateTime) -ge $cutoff }
            catch { $false }
        })
    }
    catch {
        Write-WatchdogLog "State file could not be read; restart budget was treated as exhausted for safety."
        return @("state-read-error", "state-read-error")
    }
}

function Save-RestartTimes {
    param([string[]]$Times)
    $state = [ordered]@{ restartTimes = @($Times) }
    $state | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $StatePath -Encoding UTF8
}

if ($InstallTask -and $UninstallTask) {
    throw "Choose either -InstallTask or -UninstallTask, not both."
}
if ($InstallTask) {
    Install-WatchdogTask
    return
}
if ($UninstallTask) {
    Remove-WatchdogTask
    return
}
if ($env:OS -ne "Windows_NT") {
    throw "This watchdog is intended for Windows PowerShell on the local Docker Desktop host."
}

Initialize-StateDirectory

$lockStream = $null
try {
    try {
        $lockStream = [System.IO.File]::Open($LockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    }
    catch {
        Write-WatchdogLog "Skipped: another watchdog run is already active."
        return
    }

    $dockerVersion = & docker info --format "{{.ServerVersion}}" 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($dockerVersion | Out-String).Trim())) {
        Write-WatchdogLog "Docker Engine is unavailable. No Docker Desktop or WSL restart was attempted."
        return
    }

    $container = Get-DockerContainer
    if ($null -eq $container) {
        return
    }

    if ([string]$container.State.Status -ne "running") {
        Write-WatchdogLog "Hermes is not running. Docker restart policy remains responsible for exited containers."
        return
    }

    $healthProperty = $container.State.PSObject.Properties["Health"]
    $health = if ($null -ne $healthProperty) { $healthProperty.Value } else { $null }
    if ($null -eq $health -or [string]$health.Status -ne "unhealthy") {
        return
    }

    $healthLog = @($health.Log | Select-Object -Last 3)
    if ($healthLog.Count -lt 3 -or @($healthLog | Where-Object { [int]$_.ExitCode -eq 0 }).Count -gt 0) {
        Write-WatchdogLog "Health is unhealthy, but three consecutive failed probes were not confirmed; no restart."
        return
    }

    $freeMemoryMB = Get-FreeMemoryMB
    if ($freeMemoryMB -lt 0) {
        Write-WatchdogLog "Host free memory could not be measured; no restart was attempted."
        return
    }

    if ($freeMemoryMB -lt $Llama32RecommendedFreeMemoryMB) {
        Write-WatchdogLog "Low-memory warning: $freeMemoryMB MiB free. Local Llama 3.2 3B Q4 is not recommended; use the low-memory SmolLM2 360M Q4 model."
    }
    if ($freeMemoryMB -lt $RequiredFreeMemoryForRestartMB) {
        Write-WatchdogLog "Restart withheld: only $freeMemoryMB MiB host RAM is free; restarting could worsen memory pressure."
        return
    }

    $recentRestarts = @(Get-RecentRestartTimes)
    if ($recentRestarts.Count -ge $MaximumRestartsInWindow) {
        Write-WatchdogLog "Restart withheld: the limit of $MaximumRestartsInWindow restarts per $RestartWindowMinutes minutes was reached."
        return
    }

    $containerId = [string]$container.Id
    if ($DryRun) {
        Write-WatchdogLog "DRY RUN: would restart unhealthy Hermes container $($containerId.Substring(0, 12))."
        return
    }

    # Reserve the restart budget before touching Docker. If the state write fails,
    # fail closed rather than allowing repeated restarts without a persisted limit.
    $recentRestarts += (Get-Date).ToUniversalTime().ToString("o")
    try {
        Save-RestartTimes -Times $recentRestarts
    }
    catch {
        Write-WatchdogLog "Restart withheld: restart-budget state could not be persisted."
        return
    }

    $null = & docker restart --time 15 $containerId 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-WatchdogLog "Docker restart failed for Hermes container $($containerId.Substring(0, 12)); the restart budget remains reserved."
        return
    }

    Start-Sleep -Seconds 10

    $postHealth = & docker inspect --format "{{.State.Health.Status}}" $containerId 2>$null
    if ($LASTEXITCODE -eq 0) {
        $postHealthText = ($postHealth | Out-String).Trim()
        Write-WatchdogLog "Restart requested for Hermes container $($containerId.Substring(0, 12)); health after 10 seconds: $postHealthText."
    }
    else {
        Write-WatchdogLog "Restart requested for Hermes container $($containerId.Substring(0, 12)); post-restart health is not yet available."
    }
}
catch {
    try { Write-WatchdogLog ("Watchdog error: " + $_.Exception.Message) } catch {}
}
finally {
    if ($null -ne $lockStream) {
        $lockStream.Dispose()
    }
}
