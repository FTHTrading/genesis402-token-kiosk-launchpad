param(
  [switch]$NoBrowser,
  [int]$Port = 4020
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Error "Node.js >= 22.18 is required. Install from https://nodejs.org/"
  exit 1
}

$verRaw = (& node -v).Trim().TrimStart("v")
$parts = $verRaw.Split(".")
$major = [int]$parts[0]
$minor = [int]$parts[1]
if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 18)) {
  Write-Error "Node.js >= 22.18 is required (found v$verRaw)."
  exit 1
}

if (-not (Test-Path "node_modules")) {
  Write-Output "Installing dev dependencies..."
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Output "Running Launchpad test suite..."
& npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:HOST = "127.0.0.1"
$env:PORT = "$Port"
$url = "http://127.0.0.1:$Port"

if (-not $NoBrowser) {
  Start-Job -ScriptBlock {
    param($u)
    Start-Sleep -Seconds 2
    Start-Process $u
  } -ArgumentList $url | Out-Null
}

Write-Output "Starting Genesis402 x Token Kiosk Launchpad at $url ..."
& node src/server.ts
exit $LASTEXITCODE
