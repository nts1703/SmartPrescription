param([switch]$Apply, [int]$MaxMiB=300, [int]$BatchSize=1000)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if (!(Test-Path '.env') -or !(Test-Path 'prisma7.config.ts') -or !(Test-Path 'prisma/schema.prisma')) { throw 'Run from the SmartPrescription project with its existing .env and Prisma config.' }
New-Item -ItemType Directory -Force -Path 'data/reports' | Out-Null
$log = Join-Path (Get-Location) ('data/reports/catalog_run_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '.log')
Start-Transcript -Path $log | Out-Null
$oldMax = $env:CATALOG_MAX_MIB; $oldBatch = $env:CATALOG_BATCH_SIZE
try {
    Write-Host '========== PREPARE / VALIDATE ALL CSV ==========' -ForegroundColor Cyan
    if (Get-Command python -ErrorAction SilentlyContinue) { & python 'scripts/prepare-catalog-v1.py' }
    elseif (Get-Command py -ErrorAction SilentlyContinue) { & py -3 'scripts/prepare-catalog-v1.py' }
    else { throw 'Python not found' }
    if ($LASTEXITCODE -ne 0) { throw 'CSV preparation failed; no database write attempted by this run.' }
    Write-Host '========== PRISMA CHECKS ==========' -ForegroundColor Cyan
    & npx prisma validate --config prisma7.config.ts
    if ($LASTEXITCODE -ne 0) { throw 'Prisma validate failed' }
    & npx prisma migrate status --config prisma7.config.ts
    if ($LASTEXITCODE -ne 0) { throw 'Migration status failed' }
    & npx prisma migrate diff --from-config-datasource --to-schema 'prisma/schema.prisma' --exit-code --config prisma7.config.ts
    if ($LASTEXITCODE -ne 0) { throw 'Schema drift detected or migration diff failed' }
    if (!$Apply) { Write-Host 'PRECHECK COMPLETE (no writes). Use -Apply to import.'; return }
    Write-Host '========== IMPORT / RESUME / AUDIT ==========' -ForegroundColor Cyan
    $env:CATALOG_MAX_MIB = [string]$MaxMiB
    $env:CATALOG_BATCH_SIZE = [string]$BatchSize
    & node --env-file=.env 'scripts/import-catalog-v1.mjs' --apply
    if ($LASTEXITCODE -ne 0) { throw 'Import stopped. Review data/reports/catalog_import_report.json and transcript. Correct the cause and rerun.' }
    Write-Host '========== COMPLETE (DRAFT ONLY) ==========' -ForegroundColor Green
} finally {
    $env:CATALOG_MAX_MIB = $oldMax; $env:CATALOG_BATCH_SIZE = $oldBatch
    Write-Host "Log: $log"
    Stop-Transcript | Out-Null
}
