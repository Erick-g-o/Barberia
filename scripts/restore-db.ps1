param(
  [Parameter(Mandatory = $true)][string]$DumpFile,
  [string]$Container = "barberia_db",
  [string]$DbUser = "barberia",
  [string]$DbName = "barberia"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $DumpFile)) { throw "No existe el archivo: $DumpFile" }

$hashFile = "$DumpFile.sha256"
if (Test-Path $hashFile) {
  $expected = ((Get-Content $hashFile -Raw).Trim() -split '\s+')[0].ToLower()
  $actual = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash.ToLower()
  if ($expected -ne $actual) {
    throw "Verificación de integridad SHA-256 falló: esperado $expected, actual $actual"
  }
}

$tmpInContainer = "/tmp/restore_$([IO.Path]::GetFileName($DumpFile))"
docker cp $DumpFile "${Container}:${tmpInContainer}"
if ($LASTEXITCODE -ne 0) { throw "No se pudo copiar el respaldo al contenedor" }

try {
  docker exec $Container pg_restore -U $DbUser -d $DbName --clean --if-exists --no-owner $tmpInContainer
  if ($LASTEXITCODE -ne 0) { throw "pg_restore terminó con errores ($LASTEXITCODE)" }
} finally {
  docker exec $Container rm -f $tmpInContainer | Out-Null
}

Write-Output "RESTORE_OK: Base '$DbName' restaurada desde $DumpFile"
