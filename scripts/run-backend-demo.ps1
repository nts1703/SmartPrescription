param([int]$Port=3107)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$env:SMARTPRESCRIPTION_ALLOW_DRAFT_CATALOG = '1'
# Ephemeral secret for local demo, never printed or written to a file.
if (-not $env:AUTH_SECRET) {
    $env:AUTH_SECRET = & node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
    if ($LASTEXITCODE -ne 0) { throw 'Cannot generate demo secret' }
}
& node '.\node_modules\next\dist\bin\next' dev --hostname 127.0.0.1 --port $Port
if ($LASTEXITCODE -ne 0) { throw 'Next dev failed' }
