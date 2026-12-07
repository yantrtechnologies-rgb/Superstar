# Packages the current code (only files Git tracks, so no secrets, local logs, videos or build output), uploads it,
# and rebuilds/restarts it on the AWS server. Uncommitted edits to tracked files are included; new files must be
# added to Git first (git add) or they are left out.
# Usage: powershell -ExecutionPolicy Bypass -File infra\aws-server\deploy-from-pc.ps1 [-PackageOnly]
#   -PackageOnly builds the package and lists what is in it, without uploading or deploying.
param([switch]$PackageOnly)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$out = Join-Path $env:TEMP 'superstar-release.tgz'
$list = Join-Path $env:TEMP 'superstar-release-files.txt'
if (Test-Path $out) { Remove-Item $out }
Push-Location $Root
try {
  # Tracked files that exist on disk (a deleted but uncommitted file is skipped). Settings files stay out even if tracked.
  $files = git -c core.quotepath=off ls-files | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) -and ((Split-Path $_ -Leaf) -notlike '.env*') }
  if ($LASTEXITCODE -ne 0 -or -not $files) { throw 'git ls-files failed: run this from the Superstar Git checkout' }
  [IO.File]::WriteAllLines($list, [string[]]$files, (New-Object Text.UTF8Encoding $false))
  # Windows' own tar (Git's GNU tar misreads "C:" as a remote host).
  & "$env:SystemRoot\System32\tar.exe" -czf $out -T $list
  if ($LASTEXITCODE -ne 0) { throw 'packaging failed' }
} finally { Pop-Location }
Write-Host ("package: {0:N1} MB, {1} files" -f ((Get-Item $out).Length / 1MB), $files.Count)
if ($PackageOnly) { Write-Host "package only: $out (file list: $list)"; return }
aws s3 cp $out s3://superstar-media-569659729378/deploy/superstar-release.tgz --region ap-southeast-2 --profile superstar --only-show-errors
if ($LASTEXITCODE -ne 0) { throw 'upload failed' }
$script = Get-Content (Join-Path $PSScriptRoot 'deploy.sh') -Raw
& (Join-Path $PSScriptRoot 'run-remote.ps1') -Script $script -TimeoutSeconds 3000 | Select-Object -Last 12
