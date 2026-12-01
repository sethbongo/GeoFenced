#!/bin/sh
# Applies pending Prisma migrations (idempotent, never drops data) and then starts the API.
set -e
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Applying database migrations..."
  npx prisma migrate deploy
fi
exec "$@"
