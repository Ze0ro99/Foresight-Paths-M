Set-StrictMode -Version Latest

function Get-ForesightFileSha256 {
    param([Parameter(Mandatory)][string]$Path)
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Write-ForesightAtomicText {
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][string]$Content
    )
    $parent = Split-Path -Parent $Path
    if ($parent -and !(Test-Path -LiteralPath $parent -PathType Container)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $tempPath = "$Path.foresight-tmp-$([Guid]::NewGuid().ToString('N'))"
    try {
        [System.IO.File]::WriteAllText($tempPath, $Content, [System.Text.UTF8Encoding]::new($false))
        Move-Item -LiteralPath $tempPath -Destination $Path -Force
    } finally {
        if (Test-Path -LiteralPath $tempPath) {
            Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
        }
    }
}

function Set-ForesightWslConfig {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$ConfigPath,
        [Parameter(Mandatory)][string]$StatePath,
        [Parameter(Mandatory)][string]$BackupDirectory,
        [Parameter(Mandatory)][string]$LegacyBackupPath,
        [Parameter(Mandatory)][string]$LegacyCreatedMarkerPath,
        [Parameter(Mandatory)][string]$Content
    )

    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $digest = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Content))
        $desiredHash = ([BitConverter]::ToString($digest)).Replace("-", "").ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
    $currentHash = Get-ForesightFileSha256 -Path $ConfigPath
    $state = $null

    if (Test-Path -LiteralPath $StatePath -PathType Leaf) {
        $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
        if ([int]$state.SchemaVersion -ne 1) { throw "Unsupported Foresight WSL state schema." }

        if ($currentHash -eq [string]$state.ManagedSha256) {
            if ($desiredHash -eq [string]$state.ManagedSha256) {
                return "AlreadyApplied"
            }
            throw "A different Foresight profile is already applied. Restore it first; refusing to replace a managed profile in place."
        } elseif ($state.OriginalExisted -and $currentHash -eq [string]$state.OriginalSha256) {
            # Recover safely if the previous run saved state/backup but stopped before writing.
        } elseif (-not $state.OriginalExisted -and $null -eq $currentHash) {
            # Recover safely if the previous run saved state but stopped before creating the file.
        } else {
            throw "The current .wslconfig differs from the last Foresight-managed version. Refusing to overwrite user changes."
        }
    } else {
        if ((Test-Path -LiteralPath $LegacyBackupPath -PathType Leaf) -or
            (Test-Path -LiteralPath $LegacyCreatedMarkerPath -PathType Leaf)) {
            throw "Legacy Foresight WSL backup markers exist without a verifiable state file. Review .wslconfig manually before applying or restoring."
        }

        $originalExisted = Test-Path -LiteralPath $ConfigPath -PathType Leaf
        $originalHash = $null
        $backupPath = $null
        if ($originalExisted) {
            $originalHash = $currentHash
            if (!(Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
                New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
            }
            $stamp = Get-Date -Format "yyyyMMdd-HHmmss-fff"
            $backupPath = Join-Path $BackupDirectory ".wslconfig.original-$stamp-$([Guid]::NewGuid().ToString('N')).bak"
            Copy-Item -LiteralPath $ConfigPath -Destination $backupPath
            if ((Get-ForesightFileSha256 -Path $backupPath) -ne $originalHash) {
                throw "The WSL backup verification failed. The current .wslconfig was not changed."
            }
        }

        $state = [pscustomobject]@{
            SchemaVersion = 1
            CreatedAtUtc = [DateTime]::UtcNow.ToString("o")
            OriginalExisted = [bool]$originalExisted
            OriginalSha256 = $originalHash
            BackupPath = $backupPath
            ManagedSha256 = $desiredHash
        }
        Write-ForesightAtomicText -Path $StatePath -Content ($state | ConvertTo-Json -Depth 4)
        $currentHash = Get-ForesightFileSha256 -Path $ConfigPath
    }

    # Persist the requested hash before replacing the file. If interrupted, the next
    # invocation accepts only the original hash or this exact managed hash.
    $state.ManagedSha256 = $desiredHash
    Write-ForesightAtomicText -Path $StatePath -Content ($state | ConvertTo-Json -Depth 4)
    Write-ForesightAtomicText -Path $ConfigPath -Content $Content

    if ((Get-ForesightFileSha256 -Path $ConfigPath) -ne $desiredHash) {
        throw "The written .wslconfig did not match the expected SHA-256."
    }
    return "Applied"
}

function Write-ForesightAtomicBytes {
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][byte[]]$Bytes
    )
    $parent = Split-Path -Parent $Path
    if ($parent -and !(Test-Path -LiteralPath $parent -PathType Container)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $tempPath = "$Path.foresight-tmp-$([Guid]::NewGuid().ToString('N'))"
    try {
        [System.IO.File]::WriteAllBytes($tempPath, $Bytes)
        Move-Item -LiteralPath $tempPath -Destination $Path -Force
    } finally {
        if (Test-Path -LiteralPath $tempPath) {
            Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
        }
    }
}

function Restore-ForesightWslConfig {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$ConfigPath,
        [Parameter(Mandatory)][string]$StatePath
    )

    if (!(Test-Path -LiteralPath $StatePath -PathType Leaf)) {
        throw "No verified Foresight WSL state exists. Nothing was restored."
    }
    $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if ([int]$state.SchemaVersion -ne 1) { throw "Unsupported Foresight WSL state schema." }

    $currentHash = Get-ForesightFileSha256 -Path $ConfigPath
    $managedHash = [string]$state.ManagedSha256
    $originalHash = [string]$state.OriginalSha256

    if ($currentHash -eq $originalHash -and $state.OriginalExisted) {
        # Restore completed before the previous process could remove its state file.
        Remove-Item -LiteralPath $StatePath -Force
        return "AlreadyRestored"
    }
    if ($currentHash -ne $managedHash) {
        throw "The current .wslconfig was edited after Foresight applied its profile. Refusing to overwrite user changes."
    }

    if ($state.OriginalExisted) {
        $backupPath = [string]$state.BackupPath
        if ([string]::IsNullOrWhiteSpace($backupPath) -or !(Test-Path -LiteralPath $backupPath -PathType Leaf)) {
            throw "The verified original .wslconfig backup is missing. Current configuration was preserved."
        }
        if ((Get-ForesightFileSha256 -Path $backupPath) -ne $originalHash) {
            throw "The original .wslconfig backup hash changed. Current configuration was preserved."
        }
        $originalBytes = [System.IO.File]::ReadAllBytes($backupPath)
        Write-ForesightAtomicBytes -Path $ConfigPath -Bytes $originalBytes
    } else {
        Remove-Item -LiteralPath $ConfigPath -Force
    }

    Remove-Item -LiteralPath $StatePath -Force
    return "Restored"
}

Export-ModuleMember -Function Set-ForesightWslConfig, Restore-ForesightWslConfig