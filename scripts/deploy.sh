#!/usr/bin/env bash
# GeoAttend deployment: build, start/update containers, migrate, verify health and commit SHA.
# Used by the GitHub Actions self-hosted runner and for manual deployments.
#
#   ENV_FILE=/opt/geoattend/.env ./scripts/deploy.sh
#
# The PostgreSQL volume (geoattend_pgdata) is never removed by this script.
set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE="${ENV_FILE:-.env}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"

if [ ! -f "$ENV_FILE" ]; then
  echo "::error::Environment file '$ENV_FILE' not found. Copy .env.example and fill in real values." >&2
  exit 1
fi

# Read only the values this script needs (the file itself is passed to Compose).
PUBLIC_PORT="$(grep -E '^PUBLIC_PORT=' "$ENV_FILE" | tail -1 | cut -d= -f2- || true)"
PUBLIC_PORT="${PUBLIC_PORT:-8080}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${PUBLIC_PORT}/api/health}"

export GIT_SHA="${GIT_SHA:-$(git rev-parse HEAD)}"
COMPOSE=(docker compose --env-file "$ENV_FILE")

echo "==> Deploying commit ${GIT_SHA}"

on_failure() {
  echo "::error::Deployment of ${GIT_SHA} failed. Recent logs:" >&2
  "${COMPOSE[@]}" ps || true
  "${COMPOSE[@]}" logs --tail=150 api proxy db || true
  exit 1
}
trap on_failure ERR

echo "==> Building images"
BUILD_ARGS=()
[ "${PULL:-0}" = "1" ] && BUILD_ARGS+=(--pull)
built=0
for attempt in 1 2 3; do
  # Retries absorb transient registry/DNS failures; a real build error fails all three attempts.
  if "${COMPOSE[@]}" build "${BUILD_ARGS[@]}"; then built=1; break; fi
  echo "Build attempt ${attempt} failed; retrying in 10 s..." >&2
  sleep 10
done
[ "$built" = "1" ] || on_failure

echo "==> Starting / updating services"
"${COMPOSE[@]}" up -d --remove-orphans

echo "==> Applying database migrations"
# The API entrypoint also runs this on start; running it again is idempotent and surfaces errors here.
"${COMPOSE[@]}" exec -T api npx prisma migrate deploy

echo "==> Waiting for ${HEALTH_URL}"
deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
body=""
until body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null)" && echo "$body" | grep -q '"database":"up"'; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::Health check did not pass within ${HEALTH_TIMEOUT}s. Last response: ${body:-none}" >&2
    on_failure
  fi
  sleep 3
done

reported="$(echo "$body" | sed -n 's/.*"commitSha":"\([^"]*\)".*/\1/p')"
echo "==> Health: ${body}"
if [ "$reported" != "$GIT_SHA" ]; then
  echo "::error::API reports commit '${reported}' but '${GIT_SHA}' was deployed." >&2
  on_failure
fi

trap - ERR
echo "==> Deployment succeeded: commit ${GIT_SHA} is live and healthy."
