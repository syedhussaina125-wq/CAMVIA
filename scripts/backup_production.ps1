param([int]$RetentionDays = 30)

$ErrorActionPreference = 'Continue'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$backupRoot = Join-Path $env:LOCALAPPDATA 'CAMVIA\backups'
$clientBin = Join-Path $env:LOCALAPPDATA 'CAMVIA\tools\pgsql\bin'
$dumpTool = Join-Path $clientBin 'pg_dump.exe'
$restoreTool = Join-Path $clientBin 'pg_restore.exe'
$queryTool = Join-Path $clientBin 'psql.exe'
$runName = 'daily-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$runDir = Join-Path $backupRoot $runName
$partial = Join-Path $runDir 'database.dump.partial'
$archive = Join-Path $runDir 'database.dump'
$logPath = Join-Path $backupRoot 'backup-log.jsonl'

function Write-BackupLog([string]$status, [string]$detail) {
  $entry = [ordered]@{ at = (Get-Date).ToString('o'); status = $status; run = $runName; detail = $detail }
  Add-Content -LiteralPath $logPath -Value ($entry | ConvertTo-Json -Compress)
}

New-Item -ItemType Directory -Force -Path $backupRoot, $runDir -ErrorAction Stop | Out-Null
try {
  if (!(Test-Path -LiteralPath $dumpTool) -or !(Test-Path -LiteralPath $restoreTool) -or !(Test-Path -LiteralPath $queryTool)) {
    throw 'PostgreSQL backup tools are missing from the CAMVIA user tools folder.'
  }
  Set-Location $projectRoot
  $connectionScript = (& npx.cmd --no-install supabase db dump --remote --dry-run 2>$null | Out-String)
  if ($LASTEXITCODE -ne 0) { throw 'Could not obtain the remote database connection.' }
  foreach ($name in @('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE')) {
    $match = [regex]::Match($connectionScript, "(?m)^export $name=`"([^`"]+)`"")
    if (!$match.Success) { throw "The remote connection omitted $name." }
    [Environment]::SetEnvironmentVariable($name, $match.Groups[1].Value, 'Process')
  }
  $connectionScript = $null
  & $dumpTool --role=postgres --format=custom --file=$partial
  if ($LASTEXITCODE -ne 0) { throw 'The database export failed.' }
  $contents = & $restoreTool --list $partial
  if ($LASTEXITCODE -ne 0 -or $contents.Count -lt 100) { throw 'The database archive failed validation.' }
  foreach ($required in @('SCHEMA - auth', 'SCHEMA - storage', 'TABLE DATA public students')) {
    if (!($contents | Select-String -SimpleMatch $required -Quiet)) { throw "The archive is missing $required." }
  }
  Move-Item -LiteralPath $partial -Destination $archive

  $storageRoot = Join-Path $runDir 'storage'
  New-Item -ItemType Directory -Force -Path $storageRoot | Out-Null
  $buckets = @(& $queryTool -X -v ON_ERROR_STOP=1 -At -c 'set role postgres; select name from storage.buckets order by name;' | Where-Object { $_ -and $_ -ne 'SET' })
  if ($LASTEXITCODE -ne 0) { throw 'Could not list Storage buckets from the database.' }
  $populated = @(& $queryTool -X -v ON_ERROR_STOP=1 -At -c 'set role postgres; select distinct bucket_id from storage.objects order by bucket_id;' | Where-Object { $_ -and $_ -ne 'SET' })
  if ($LASTEXITCODE -ne 0) { throw 'Could not inspect Storage objects from the database.' }
  foreach ($bucketName in $buckets) {
    if ($bucketName -notmatch '^[A-Za-z0-9._-]+$') { throw 'Unexpected Storage bucket name.' }
    if ($bucketName -notin $populated) { continue }
    $destination = Join-Path $storageRoot $bucketName
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    & npx.cmd --no-install supabase --experimental storage cp --remote --recursive "ss:///$bucketName/" $destination | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not export Storage bucket $bucketName." }
  }

  $manifest = [ordered]@{
    createdAt = (Get-Date).ToString('o')
    project = 'hkvvwjiwdkdkezvmpsxp'
    database = 'database.dump'
    databaseBytes = (Get-Item -LiteralPath $archive).Length
    databaseSha256 = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    storageBuckets = $buckets
    archiveEntries = $contents.Count
  }
  Set-Content -LiteralPath (Join-Path $runDir 'manifest.json') -Value ($manifest | ConvertTo-Json -Depth 4)
  Write-BackupLog 'success' "Archive and Storage export complete ($($contents.Count) archive entries)."

  $resolvedRoot = [IO.Path]::GetFullPath($backupRoot).TrimEnd('\') + '\'
  Get-ChildItem -LiteralPath $backupRoot -Directory -Filter 'daily-*' | Where-Object {
    $_.LastWriteTime -lt (Get-Date).AddDays(-$RetentionDays) -and (Test-Path -LiteralPath (Join-Path $_.FullName 'manifest.json'))
  } | ForEach-Object {
    $resolvedTarget = [IO.Path]::GetFullPath($_.FullName)
    if (!$resolvedTarget.StartsWith($resolvedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Backup retention path escaped its root.' }
    Remove-Item -LiteralPath $resolvedTarget -Recurse -Force
  }
  Write-Output "CAMVIA backup complete: $runName"
} catch {
  Write-BackupLog 'failed' $_.Exception.Message
  Write-Error "CAMVIA backup failed: $($_.Exception.Message)"
  exit 1
} finally {
  foreach ($name in @('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE')) {
    [Environment]::SetEnvironmentVariable($name, $null, 'Process')
  }
}
