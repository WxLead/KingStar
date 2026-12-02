param([switch]$Watch)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Python = Join-Path $RepoRoot "services\api\.venv\Scripts\python.exe"
$WebIndex = Join-Path $RepoRoot "apps\web\dist\index.html"

if (-not (Test-Path $Python)) {
  throw "API virtual environment missing. Create services\api\.venv first."
}
if (-not $Watch -and -not (Test-Path $WebIndex)) {
  throw "Frontend build missing. Run npm run build in apps\web first."
}

if ($Watch) {
  if (-not (Test-Path (Join-Path $RepoRoot "apps\web\node_modules\vite"))) {
    throw "Frontend dependencies missing. Run npm install in apps\web first."
  }
  $env:KINGSTAR_DESKTOP_WATCH = "1"
}

& $Python (Join-Path $RepoRoot "apps\desktop\kingstar_desktop.py")
