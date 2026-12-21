$ErrorActionPreference = 'Stop'

$composeArgs = @(
  'compose',
  '--env-file', '.env.prod.local',
  '-f', 'docker-compose.yml',
  '-f', 'docker-compose.prod.yml',
  '-f', 'docker-compose.prod-local.yml',
  'exec', '-T', 'caddy',
  'cat', '/data/caddy/pki/authorities/local/root.crt'
)

$root = Join-Path $env:TEMP 'caddy-local-root.crt'
$certificate = docker @composeArgs
if ($LASTEXITCODE -ne 0 -or -not $certificate) {
  throw 'Cannot read Caddy Local CA root certificate from /data/caddy/pki/authorities/local/root.crt.'
}
$certificate | Set-Content -Encoding ascii $root

$fingerprint = (Get-FileHash -LiteralPath $root -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Output "Caddy Local CA SHA-256: $fingerprint"

& certutil.exe -user -addstore Root $root
if ($LASTEXITCODE -ne 0) {
  throw 'Cannot install Caddy local root certificate in the current-user trust store.'
}

Write-Output 'Caddy local root certificate trusted for the current Windows user.'
