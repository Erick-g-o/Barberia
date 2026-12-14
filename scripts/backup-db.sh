#!/usr/bin/env sh
# Copia de seguridad diaria en servidores Linux (ej. crontab: 0 2 * * * /opt/barberia/scripts/backup-db.sh)
set -eu

CONTAINER="${CONTAINER:-barberia_prod_db}"
DB_USER="${POSTGRES_USER:-barberia}"
DB_NAME="${POSTGRES_DB:-barberia}"
OUT_DIR="${OUT_DIR:-$(dirname "$0")/../backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

mkdir -p "$OUT_DIR"
TS="$(date -u +%Y%m%d_%H%M%S)"
FILE="$OUT_DIR/${DB_NAME}_${TS}.dump"

docker exec "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$FILE"
sha256sum "$FILE" > "${FILE}.sha256"

find "$OUT_DIR" -name "${DB_NAME}_*.dump*" -mtime +"$RETENTION_DAYS" -delete
echo "BACKUP_OK: $FILE"
