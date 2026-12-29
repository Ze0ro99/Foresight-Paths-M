param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function ConvertFrom-SecurePrompt {
    param([Parameter(Mandatory = $true)][System.Security.SecureString]$Value)
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
    }
}

function Set-RestrictedBackupAcl {
    param([Parameter(Mandatory = $true)][string]$DirectoryPath)

    $currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    if ($null -eq $currentSid) { throw "Could not resolve the current Windows user SID." }

    $acl = [System.Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner($currentSid)

    $allowedSids = @($currentSid.Value, "S-1-5-18", "S-1-5-32-544") | Select-Object -Unique
    foreach ($sidValue in $allowedSids) {
        $sid = [System.Security.Principal.SecurityIdentifier]::new($sidValue)
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new(
            $sid,
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            ([System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit),
            [System.Security.AccessControl.PropagationFlags]::None,
            [System.Security.AccessControl.AccessControlType]::Allow
        )
        [void]$acl.AddAccessRule($rule)
    }

    Set-Acl -LiteralPath $DirectoryPath -AclObject $acl
    $verified = Get-Acl -LiteralPath $DirectoryPath
    if (-not $verified.AreAccessRulesProtected) {
        throw "Backup directory ACL inheritance remains enabled."
    }
    foreach ($sidValue in $allowedSids) {
        $found = $false
        foreach ($accessRule in $verified.GetAccessRules($true, $false, [System.Security.Principal.SecurityIdentifier])) {
            if ($accessRule.IdentityReference.Value -eq $sidValue -and
                $accessRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and
                (($accessRule.FileSystemRights -band [System.Security.AccessControl.FileSystemRights]::FullControl) -eq [System.Security.AccessControl.FileSystemRights]::FullControl)) {
                $found = $true
                break
            }
        }
        if (-not $found) { throw "Backup directory ACL read-back failed." }
    }
}

function Convert-PostgresSizeToBytes {
    param([Parameter(Mandatory = $true)][string]$ProbeLine)
    $match = [regex]::Match($ProbeLine, '\|(?<value>\d+(?:\.\d+)?)\s*(?<unit>bytes|kB|MB|GB|TB)\s*$',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if (-not $match.Success) { throw "Could not safely parse the PostgreSQL logical database size." }
    $value = [double]::Parse($match.Groups["value"].Value, [System.Globalization.CultureInfo]::InvariantCulture)
    switch ($match.Groups["unit"].Value.ToLowerInvariant()) {
        "bytes" { return [int64][math]::Ceiling($value) }
        "kb"    { return [int64][math]::Ceiling($value * 1KB) }
        "mb"    { return [int64][math]::Ceiling($value * 1MB) }
        "gb"    { return [int64][math]::Ceiling($value * 1GB) }
        "tb"    { return [int64][math]::Ceiling($value * 1TB) }
        default { throw "Unsupported database-size unit." }
    }
}

if ($env:OS -ne "Windows_NT") { throw "This helper is intended for Windows PowerShell." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is required." }
if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) { throw "pg_dump is missing. Run scripts/windows/prepare-supabase-tools.ps1 -Install first." }

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$scriptPath = Join-Path $repoRoot "scripts/supabase-recovery.mjs"
if (-not (Test-Path -LiteralPath $scriptPath -PathType Leaf)) { throw "The encrypted recovery tool is missing from this checkout." }

$pgDumpVersion = (& pg_dump --version 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $pgDumpVersion -notmatch '\b(1[7-9]|[2-9]\d)\.') {
    throw "pg_dump 17 or later is required. Detected: $pgDumpVersion"
}
Write-Host ("PostgreSQL dump client: " + $pgDumpVersion)

$backupParentInput = Read-Host "Enter an existing folder on an encrypted local fixed drive (for example D:\SecureBackups)"
if ([string]::IsNullOrWhiteSpace($backupParentInput)) { throw "A backup destination folder is required." }
$uncPrefix = ([string][char]92) + ([char]92)
if ($backupParentInput.StartsWith($uncPrefix)) { throw "Network/UNC destinations are not accepted." }
if (-not (Test-Path -LiteralPath $backupParentInput -PathType Container)) {
    throw "The selected backup parent folder must already exist."
}
$backupParent = (Resolve-Path -LiteralPath $backupParentInput).Path
$driveRoot = [System.IO.Path]::GetPathRoot($backupParent)
if ($driveRoot -notmatch '^[A-Za-z]:\\$') { throw "Use a local drive-letter volume." }
$driveInfo = [System.IO.DriveInfo]::new($driveRoot)
if ($driveInfo.DriveType -ne [System.IO.DriveType]::Fixed) { throw "Only a local fixed disk is accepted." }
if ($backupParent.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "The backup destination must be outside the Git repository."
}

$encryptionConfirmation = Read-Host "Confirm that this volume is encrypted (BitLocker or equivalent). Type YES"
if ($encryptionConfirmation -cne "YES") { throw "Volume encryption was not confirmed; backup stopped." }

$databaseUrlSecure = $null
$encryptionKeySecure = $null
$databaseUrl = $null
$encryptionKey = $null
$originalDb = $env:SUPABASE_DB_URL
$originalDatabaseUrl = $env:DATABASE_URL
$originalKey = $env:SUPABASE_BACKUP_ENCRYPTION_KEY
$originalBackupDir = $env:SUPABASE_BACKUP_DIR
$hadDb = Test-Path Env:SUPABASE_DB_URL
$hadDatabaseUrl = Test-Path Env:DATABASE_URL
$hadKey = Test-Path Env:SUPABASE_BACKUP_ENCRYPTION_KEY
$hadBackupDir = Test-Path Env:SUPABASE_BACKUP_DIR

try {
    $databaseUrlSecure = Read-Host "Enter the exact Mainnet PostgreSQL URL (hidden input)" -AsSecureString
    $databaseUrl = ConvertFrom-SecurePrompt -Value $databaseUrlSecure
    $parsedUrl = $null
    try { $parsedUrl = [System.Uri]::new($databaseUrl) } catch { throw "The database connection URL is invalid." }
    if ($parsedUrl.Scheme -notin @("postgres", "postgresql")) { throw "Only a PostgreSQL connection URL is accepted." }
    $isDirectMainnet = $parsedUrl.Host -eq "db.zbnhrfndkonltgvwsiev.supabase.co"
    $isMainnetPooler = $parsedUrl.Host.EndsWith(".pooler.supabase.com") -and
        [uri]::UnescapeDataString($parsedUrl.UserInfo).StartsWith("postgres.zbnhrfndkonltgvwsiev:")
    if (-not ($isDirectMainnet -or $isMainnetPooler)) {
        throw "The URL does not target the exact Foresight Mainnet Supabase project."
    }

    $encryptionKeySecure = Read-Host "Enter the separate 64-character encryption key from your recovery vault (hidden input)" -AsSecureString
    $encryptionKey = ConvertFrom-SecurePrompt -Value $encryptionKeySecure
    if ($encryptionKey -notmatch '^[0-9a-fA-F]{64}$') {
        throw "The encryption key must contain exactly 64 hexadecimal characters (32 random bytes)."
    }

    $runName = "Foresight-Mainnet-Encrypted-Backup-" + (Get-Date -Format "yyyyMMdd-HHmmss") + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
    $runDirectory = Join-Path $backupParent $runName
    New-Item -ItemType Directory -Path $runDirectory -ErrorAction Stop | Out-Null
    Set-RestrictedBackupAcl -DirectoryPath $runDirectory

    $env:DATABASE_URL = $databaseUrl
    $env:SUPABASE_DB_URL = $databaseUrl
    $env:SUPABASE_BACKUP_ENCRYPTION_KEY = $encryptionKey
    $env:SUPABASE_BACKUP_DIR = $runDirectory

    Push-Location $repoRoot
    try {
        Write-Host ""
        Write-Host "Running fresh, read-only Mainnet preflight..."
        $preflightOutput = @(& node $scriptPath --preflight 2>&1)
        $preflightExitCode = $LASTEXITCODE
        foreach ($line in $preflightOutput) {
            Write-Host ([regex]::Replace([string]$line, '(?i)postgres(?:ql)?://[^\s]+', '[redacted-database-url]'))
        }
        if ($preflightExitCode -ne 0) { throw "Mainnet preflight failed. No backup dump was started." }

        $probeLine = $null
        foreach ($line in $preflightOutput) {
            if ([string]$line -match '^PostgreSQL probe\s+(?<probe>.+)$') {
                $probeLine = $Matches["probe"]
                break
            }
        }
        if ([string]::IsNullOrWhiteSpace($probeLine) -or $probeLine -notmatch '\|false\|off\|') {
            throw "PostgreSQL did not confirm a writable, non-recovery Mainnet database. No dump was started."
        }

        $databaseBytes = Convert-PostgresSizeToBytes -ProbeLine $probeLine
        $requiredFreeBytes = [int64][math]::Max(1GB, [math]::Ceiling($databaseBytes * 2.0))
        $availableFreeBytes = $driveInfo.AvailableFreeSpace
        Write-Host ("Destination free space: {0:N0} bytes" -f $availableFreeBytes)
        Write-Host ("Minimum required free space: {0:N0} bytes" -f $requiredFreeBytes)
        if ($availableFreeBytes -lt $requiredFreeBytes) {
            throw "Insufficient free space on the selected volume. No backup dump was started."
        }

        Write-Host ""
        Write-Host "Starting encrypted streaming backup; plaintext SQL is not written to disk."
        $backupOutput = @(& node $scriptPath --backup 2>&1)
        $backupExitCode = $LASTEXITCODE
        foreach ($line in $backupOutput) {
            Write-Host ([regex]::Replace([string]$line, '(?i)postgres(?:ql)?://[^\s]+', '[redacted-database-url]'))
        }
        if ($backupExitCode -ne 0) {
            throw "Encrypted Mainnet backup failed. No incomplete backup is accepted."
        }

        $encryptedFiles = @(Get-ChildItem -LiteralPath $runDirectory -Filter "backup_pre_agent.sql.enc" -File -Recurse -ErrorAction Stop)
        $manifestFiles = @(Get-ChildItem -LiteralPath $runDirectory -Filter "backup_manifest.json" -File -Recurse -ErrorAction Stop)
        if ($encryptedFiles.Count -ne 1 -or $manifestFiles.Count -ne 1) {
            throw "Expected exactly one encrypted dump and one backup manifest."
        }

        $manifest = Get-Content -LiteralPath $manifestFiles[0].FullName -Raw | ConvertFrom-Json
        $cipherHash = (Get-FileHash -LiteralPath $encryptedFiles[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($cipherHash -ne ([string]$manifest.ciphertextSha256).ToLowerInvariant()) {
            throw "Ciphertext SHA-256 does not match the manifest."
        }
        if ($manifest.projectRef -ne "zbnhrfndkonltgvwsiev" -or
            $manifest.encryption.algorithm -ne "AES-256-GCM" -or
            $manifest.verification.gcmAuthentication -ne "passed" -or
            $manifest.verification.pgDumpCompletionFooter -ne "passed" -or
            $manifest.verification.plaintextWasWrittenToDisk -ne $false) {
            throw "The backup manifest does not satisfy the encrypted Mainnet backup contract."
        }

        Write-Host ""
        Write-Host "Encrypted backup verified."
        Write-Host ("Encrypted file: " + $encryptedFiles[0].FullName)
        Write-Host ("Manifest: " + $manifestFiles[0].FullName)
        Write-Host ("Encrypted bytes: " + $manifest.encryptedBytes)
        Write-Host ("Ciphertext SHA-256: " + $cipherHash)
        Write-Host "Keep the encryption key separate from the backup files."
        Write-Host "Copy the encrypted file and manifest to a second encrypted location and verify the ciphertext SHA-256 there."
        Write-Host "An isolated restore drill is still required before marking backup recovery complete."
    } finally {
        Pop-Location
    }
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:SUPABASE_DB_URL -ErrorAction SilentlyContinue
    Remove-Item Env:SUPABASE_BACKUP_ENCRYPTION_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:SUPABASE_BACKUP_DIR -ErrorAction SilentlyContinue
    if ($hadDatabaseUrl) { $env:DATABASE_URL = $originalDatabaseUrl }
    if ($hadDb) { $env:SUPABASE_DB_URL = $originalDb }
    if ($hadKey) { $env:SUPABASE_BACKUP_ENCRYPTION_KEY = $originalKey }
    if ($hadBackupDir) { $env:SUPABASE_BACKUP_DIR = $originalBackupDir }

    $databaseUrl = $null
    $encryptionKey = $null
    if ($databaseUrlSecure) { $databaseUrlSecure.Dispose() }
    if ($encryptionKeySecure) { $encryptionKeySecure.Dispose() }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
