#!/usr/bin/env bash
# Creates a compressed logical backup of the GeoAttend database (custom pg_dump format).
#   ENV_FILE=/opt/geoattend/.env ./scripts/backup.sh [output-dir]
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${ENV_FILE:-.env}"
OUT_DIR="${1:-backups}"
mkdir -p "$OUT_DIR"
DB_USER="$(grep -E '^POSTGRES_USER=' "$ENV_FILE" | cut -d= -f2- || true)"; DB_USER="${DB_USER:-geoattend}"
DB_NAME="$(grep -E '^POSTGRES_DB=' "$ENV_FILE" | cut -d= -f2- || true)"; DB_NAME="${DB_NAME:-geoattend}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${OUT_DIR}/geoattend-${STAMP}.dump"

docker compose --env-file "$ENV_FILE" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" --format=custom --no-owner > "$FILE"
SIZE="$(wc -c < "$FILE" | tr -d ' ')"
if [ "$SIZE" -lt 1024 ]; then
  echo "Backup looks too small (${SIZE} bytes): $FILE" >&2
  exit 1
fi
sha256sum "$FILE" > "${FILE}.sha256" 2>/dev/null || true
echo "Backup written: $FILE (${SIZE} bytes)"
