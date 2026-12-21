param(
    [switch]$Install,
    [switch]$StartDocker,
    [switch]$StartLocalStack
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $projectRoot

Write-Host "Foresight Paths Mainnet - local Supabase tooling preparation" -ForegroundColor Cyan
Write-Host "Project: $projectRoot"

if ($Install) {
    if (-not (Get-Command scoop -ErrorAction SilentlyContinue)) {
        Write-Error "Scoop is not installed. Install Scoop per-user from https://scoop.sh/ and rerun with -Install. This script does not change Windows accounts or system permissions."
        exit 1
    }

    scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
    scoop install supabase deno jq postgresql
}

$tools = @("supabase", "psql", "pg_dump", "pg_restore", "deno", "jq", "docker")
foreach ($tool in $tools) {
    if (Get-Command $tool -ErrorAction SilentlyContinue) {
        Write-Host ("{0,-14} available" -f $tool) -ForegroundColor Green
    } else {
        Write-Host ("{0,-14} missing" -f $tool) -ForegroundColor Yellow
    }
}

$dockerReady = $false
if (Get-Command docker -ErrorAction SilentlyContinue) {
    $dockerInfo = & docker info --format '{{.ServerVersion}}' 2>$null
    if ($LASTEXITCODE -eq 0 -and $dockerInfo) {
        $dockerReady = $true
        Write-Host "Docker engine   reachable (server $dockerInfo)" -ForegroundColor Green
    }
}

if (-not $dockerReady -and $StartDocker) {
    $desktop = @(
        "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe",
        "$env:LOCALAPPDATA\Programs\Docker\Docker\Docker Desktop.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1

    if (-not $desktop) {
        Write-Warning "Docker Desktop executable was not found; no service or permission changes were made."
    } else {
        Start-Process -FilePath $desktop
        Write-Host "Docker Desktop launch requested. Re-run this script after the engine reports ready." -ForegroundColor Yellow
    }
}

if ($StartLocalStack) {
    $memoryGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
    if ($memoryGb -lt 7) {
        Write-Warning "Local Supabase stack not started: this device reports $memoryGb GB RAM; Supabase documents recommend at least 7 GB. Use remote-only CLI diagnostics instead."
    } elseif (-not $dockerReady) {
        Write-Warning "Local Supabase stack not started because Docker is not reachable."
    } else {
        npx --yes supabase@latest start
        if ($LASTEXITCODE -ne 0) { throw "supabase start failed; review Docker and Supabase CLI output." }
    }
}

if (Test-Path "supabase\config.toml") {
    Write-Host "Supabase project config found; supabase init is not required." -ForegroundColor Green
} else {
    Write-Warning "Supabase config missing. Do not run init blindly; confirm this is the correct repository first."
}

Write-Host ""
Write-Host "Next: run npm run supabase:preflight. Create and verify the database backup before any migration, cleanup, or policy change."
