# Levanta los contenedores de producción en Docker (si no están activos) y abre un túnel HTTPS público gratuito.
$ErrorActionPreference = "Stop"
Set-Location "$PSScriptRoot\.."

if (-not (Test-Path ".env.prod")) {
  Copy-Item ".env" ".env.prod"
}

docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
New-Item -ItemType Directory -Force -Path ".tools" | Out-Null
if (-not (Test-Path ".tools\tunnel_key")) {
  ssh-keygen.exe -t ed25519 -f ".tools\tunnel_key" -N '""' -q
}

Write-Host "`nAbriendo enlace HTTPS público gratuito hacia http://127.0.0.1:8080 (presiona Ctrl+C para cerrar)..." -ForegroundColor Cyan
ssh.exe -T -p 443 -i ".tools\tunnel_key" -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o ServerAliveInterval=30 -R0:127.0.0.1:8080 a.pinggy.io
