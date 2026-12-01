#!/usr/bin/env bash
# Restores a pg_dump custom-format backup into a database.
#   ENV_FILE=/opt/geoattend/.env ./scripts/restore.sh backups/geoattend-XXXX.dump [target-db]
# Default target is the live database (requires CONFIRM=yes). Use a different target-db
# (e.g. geoattend_restore_test) to verify a backup without touching production data.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${ENV_FILE:-.env}"
FILE="${1:?Usage: restore.sh <backup.dump> [target-db]}"
DB_USER="$(grep -E '^POSTGRES_USER=' "$ENV_FILE" | cut -d= -f2- || true)"; DB_USER="${DB_USER:-geoattend}"
DB_NAME="$(grep -E '^POSTGRES_DB=' "$ENV_FILE" | cut -d= -f2- || true)"; DB_NAME="${DB_NAME:-geoattend}"
TARGET="${2:-$DB_NAME}"
COMPOSE=(docker compose --env-file "$ENV_FILE")

if [ "$TARGET" = "$DB_NAME" ] && [ "${CONFIRM:-}" != "yes" ]; then
  echo "Restoring over the live database '$DB_NAME'. Stop the API first and re-run with CONFIRM=yes." >&2
  exit 1
fi

if [ "$TARGET" != "$DB_NAME" ]; then
  "${COMPOSE[@]}" exec -T db psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$TARGET\";" -c "CREATE DATABASE \"$TARGET\";"
fi

"${COMPOSE[@]}" exec -T db pg_restore -U "$DB_USER" -d "$TARGET" --clean --if-exists --no-owner --exit-on-error < "$FILE"
echo "Restored $FILE into database '$TARGET'. Row counts:"
"${COMPOSE[@]}" exec -T db psql -U "$DB_USER" -d "$TARGET" -At -c "
  SELECT 'users', count(*) FROM users UNION ALL
  SELECT 'events', count(*) FROM events UNION ALL
  SELECT 'geofences', count(*) FROM geofences UNION ALL
  SELECT 'qr_tokens', count(*) FROM qr_tokens UNION ALL
  SELECT 'attendance_records', count(*) FROM attendance_records UNION ALL
  SELECT 'attendance_attempts', count(*) FROM attendance_attempts UNION ALL
  SELECT 'audit_logs', count(*) FROM audit_logs;"
