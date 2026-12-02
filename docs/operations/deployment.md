# Deployment runbook

## Prerequisites

- Docker Engine 24+ (or Docker Desktop) with Docker Compose v2, Git, `curl`, Bash (Git Bash on Windows).
- A free TCP port for the proxy (default 8080; this team's laptop used 18080 because 8080/8088 were taken).

## First installation

```bash
git clone https://github.com/<owner>/GeoFenced.git geoattend && cd geoattend
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, JWT_ACCESS_SECRET (≥ 32 random chars), PUBLIC_PORT, CORS_ORIGINS, seed passwords.
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # secret generator
./scripts/deploy.sh                       # build, start, migrate, verify health + commit SHA
docker compose exec api node dist/scripts/seed.js   # optional demo accounts and events (no attendance)
```

Open `http://localhost:<PUBLIC_PORT>` (console), `http://localhost:<PUBLIC_PORT>/api/docs` (API reference),
`http://localhost:<PUBLIC_PORT>/api/health`.

Without the script, `docker compose up -d` alone also works: the API container applies migrations on start.

## What `scripts/deploy.sh` does

1. Reads `ENV_FILE` (default `.env`) and the commit SHA (`git rev-parse HEAD`, or `GIT_SHA` if set).
2. Builds the images with `GIT_SHA` as a build argument (3 attempts to absorb registry/DNS hiccups; `PULL=1` forces fresh
   base images).
3. `docker compose up -d --remove-orphans` (the `geoattend_pgdata` volume is preserved).
4. `docker compose exec -T api npx prisma migrate deploy` (idempotent).
5. Polls `/api/health` for up to `HEALTH_TIMEOUT` seconds (default 180) until `database` is `up`.
6. Fails unless `commitSha` in the health response equals the deployed SHA.
7. On any failure prints container status and the last 150 log lines of api/proxy/db and exits 1.

## Migrations

- Development: `cd backend && npx prisma migrate dev --name <change>` creates a new migration; commit it.
- Production: applied automatically on container start and by `deploy.sh` via `prisma migrate deploy`.
- Never edit the production schema by hand; never run `migrate reset` against production.
- Take a backup before deploying a migration (`scripts/backup.sh`).

## Phones on the same network (localhost deployment)

1. Find the computer's LAN IP (e.g. `ipconfig` → 192.168.1.20) and allow the port through the firewall.
2. Add `http://192.168.1.20:<PUBLIC_PORT>` to `CORS_ORIGINS` only if the web console is opened from other computers.
3. Build/run the app with `--dart-define=API_BASE_URL=http://192.168.1.20:<PUBLIC_PORT>/api/v1`, or change
   *Settings → Server address* in the debug app. Debug builds allow plain HTTP; release builds require HTTPS.

## Public HTTPS

- **Domain + open ports:** `SITE_ADDRESS=attend.example.edu`, publish 80/443 (edit the `proxy.ports` mapping to
  `"80:80"` and `"443:443"`), `COOKIE_SECURE=true`, `CORS_ORIGINS=https://attend.example.edu`.
- **Cloudflare Tunnel:** in Cloudflare Zero Trust create a named tunnel with a public hostname pointing to `http://proxy:80`;
  set `CLOUDFLARE_TUNNEL_TOKEN`, `COOKIE_SECURE=true`, `CORS_ORIGINS=https://<hostname>`; run
  `docker compose --profile tunnel up -d`. Use a stable named tunnel, not a temporary `trycloudflare.com` URL.

## Useful commands

```bash
docker compose ps
docker compose logs -f api proxy
docker compose exec db psql -U geoattend -d geoattend
docker compose down            # stops containers, keeps data
# docker compose down -v       # DANGER: deletes the database volume
```
