param(
  [string]$Container = "barberia_db",
  [string]$DbUser = "barberia",
  [string]$DbName = "barberia",
  [string]$OutputDir = "$PSScriptRoot\..\backups",
  [int]$RetentionDays = 30
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
$dumpFile = Join-Path $OutputDir "${DbName}_${timestamp}.dump"
$hashFile = "$dumpFile.sha256"

# Generamos el volcado comprimido (-Fc) dentro del contenedor y lo copiamos de forma binaria intacta
$tmpInContainer = "/tmp/${DbName}_${timestamp}.dump"
docker exec $Container pg_dump -U $DbUser -d $DbName -Fc -f $tmpInContainer
if ($LASTEXITCODE -ne 0) { throw "pg_dump falló con código $LASTEXITCODE" }

try {
  docker cp "${Container}:${tmpInContainer}" $dumpFile
  if ($LASTEXITCODE -ne 0) { throw "docker cp falló con código $LASTEXITCODE" }
} finally {
  docker exec $Container rm -f $tmpInContainer | Out-Null
}

$item = Get-Item $dumpFile
if ($item.Length -lt 100) { throw "El archivo de copia de seguridad está vacío o corrupto: $dumpFile" }

$sha = (Get-FileHash -Path $dumpFile -Algorithm SHA256).Hash.ToLower()
Set-Content -Path $hashFile -Value "$sha  $($item.Name)" -Encoding ascii

# Rotación automática de copias antiguas
$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $OutputDir -Filter "${DbName}_*.dump*" | Where-Object { $_.LastWriteTime -lt $cutoff } | Remove-Item -Force

Write-Output "BACKUP_OK: $($item.FullName) ($($item.Length) bytes) SHA256=$sha"
