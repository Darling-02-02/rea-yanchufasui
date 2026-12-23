$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root "server"
Set-Location $server

Write-Host "YCFS Replica · FastAPI backend"
Write-Host "Workdir: $server"
Write-Host "Default: http://127.0.0.1:8000/ (serves web/dist if built)"
Write-Host "Magpie: $env:MAGPIE_BASE_URL (default http://127.0.0.1:3425/v1)"
Write-Host ""

if (-not (Test-Path "data\app.db")) {
  Write-Host "First run: database and seed data will be created automatically."
}

python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
