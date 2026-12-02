<#
.SYNOPSIS
  Build the KingStar Windows desktop executable.

.DESCRIPTION
  Builds the React frontend, installs optional desktop/build dependencies into
  services/api/.venv, then creates apps/desktop/dist/KingStar.exe.
#>

param(
  [switch]$SkipInstall,
  [switch]$SkipWebBuild,
  [switch]$Clean
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ApiDir = Join-Path $RepoRoot "services\api"
$ApiVenv = Join-Path $ApiDir ".venv"
$Python = Join-Path $ApiVenv "Scripts\python.exe"
$WebDir = Join-Path $RepoRoot "apps\web"
$DesktopDir = Join-Path $RepoRoot "apps\desktop"
$Spec = Join-Path $DesktopDir "KingStar.spec"

if (-not (Test-Path $Python)) {
  Write-Host "[setup] Creating API virtual environment" -ForegroundColor Cyan
  python -m venv $ApiVenv
}

if (-not $SkipInstall) {
  Write-Host "[setup] Installing Python desktop dependencies" -ForegroundColor Cyan
  & $Python -m pip install -e (Join-Path $RepoRoot "services\parse") `
    -e (Join-Path $RepoRoot "services\translate") `
    -e "${ApiDir}[desktop,desktop-build]"
  if ($LASTEXITCODE -ne 0) { throw "Python dependency installation failed" }

  if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
    Write-Host "[setup] Installing frontend dependencies" -ForegroundColor Cyan
    Push-Location $WebDir
    try { npm ci } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "Frontend dependency installation failed" }
  }
}

if (-not $SkipWebBuild) {
  Write-Host "[build] Building React frontend" -ForegroundColor Cyan
  Push-Location $WebDir
  try { npm run build } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
}

if (-not (Test-Path (Join-Path $WebDir "dist\index.html"))) {
  throw "Frontend build missing: apps\web\dist\index.html"
}

Write-Host "[build] Creating KingStar.exe" -ForegroundColor Cyan
$PyInstallerArgs = @(
  "-m", "PyInstaller",
  "--noconfirm",
  "--distpath", (Join-Path $DesktopDir "dist"),
  "--workpath", (Join-Path $DesktopDir "build")
)
if ($Clean) { $PyInstallerArgs += "--clean" }
$PyInstallerArgs += $Spec
& $Python @PyInstallerArgs
if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed" }

$Exe = Join-Path $DesktopDir "dist\KingStar.exe"
if (-not (Test-Path $Exe)) { throw "Build completed without KingStar.exe" }
Write-Host "[done] $Exe" -ForegroundColor Green
