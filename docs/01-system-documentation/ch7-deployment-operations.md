# Chapter 7 — Deployment and Operations

Step-by-step runbooks are in [`docs/operations`](../operations/README.md); this chapter explains the design and records
what was actually done.

## 7.1 Infrastructure

The submitted deployment runs on a single host with Docker Engine/Docker Desktop and Docker Compose v2. For this project
the host is the team's development machine and the system is served on **localhost** (and on the LAN so Android phones
can reach it). The same `compose.yaml` runs unchanged on an Ubuntu server.

Minimum host: 2 vCPU, 2 GB RAM, 10 GB disk, outbound internet for image builds and map tiles.

## 7.2 Docker configuration

| Service | Image / build | Network | Notes |
|---|---|---|---|
| db | `postgres:17-alpine` | backend (internal) | Named volume `geoattend_pgdata`; health check `pg_isready`; no published port |
| api | `backend/Dockerfile` (multi-stage, `node:24-bookworm-slim`, runs as `node`) | backend + frontend | Entrypoint runs `prisma migrate deploy`; `GIT_SHA` baked in as build arg and env; HTTP health check |
| web | `frontend/Dockerfile` (Vite build → `caddy:2-alpine`) | frontend | SPA fallback, immutable asset caching, CSP, `X-Frame-Options: DENY` |
| proxy | `caddy:2-alpine` + `deploy/Caddyfile` | frontend | **Only published port** (`${PUBLIC_BIND}:${PUBLIC_PORT}:80`); `/api/*` → api, rest → web; automatic HTTPS when `SITE_ADDRESS` is a hostname |
| tunnel | `cloudflare/cloudflared` (profile `tunnel`) | frontend | Optional public HTTPS without opening ports |

Start: `docker compose up -d`. The `backend` network is `internal: true`, so the database cannot reach or be reached from
outside Docker.

## 7.3 Public HTTPS deployment

Status for this submission: **served on localhost/LAN over HTTP** (as directed). The configuration supports two HTTPS
options without code changes:

1. **Server with a domain:** set `SITE_ADDRESS=attend.example.edu`, publish ports 80/443, set `COOKIE_SECURE=true` and
   `CORS_ORIGINS=https://attend.example.edu`. Caddy obtains and renews certificates automatically.
2. **Cloudflare Tunnel:** create a named tunnel to `http://proxy:80` on a stable hostname, put its token in
   `CLOUDFLARE_TUNNEL_TOKEN`, and run `docker compose --profile tunnel up -d`.

For production the mobile app must be built with `--dart-define=API_BASE_URL=https://<host>/api/v1` (release builds refuse
plain HTTP).

## 7.4 GitHub Actions workflow

Described in §5.10. Status: the workflow file is complete and passes `actionlint` (including shellcheck of its scripts) with no findings; the deploy logic it calls (`scripts/deploy.sh`) was executed
successfully on the local Docker host several times (§7.6). The workflow itself has **not yet run on GitHub**, because the
repository has not been pushed from this environment and no runner is registered.

## 7.5 Self-hosted runner

Deployment jobs run only on a Linux runner labelled `self-hosted, linux, geoattend-prod`. Setup (one time, on the server,
as a non-root user in the `docker` group): see [`docs/operations/self-hosted-runner.md`](../operations/self-hosted-runner.md).
Security measures: the deploy job runs only for `push` events on `main` (never for pull requests); production secrets stay
in `/opt/geoattend/.env` on the server, not in GitHub; the `production` environment can require reviewer approval.

## 7.6 Deployment record

`scripts/deploy.sh` was run against the local Docker host with `PUBLIC_PORT=18080`. Selected runs:

| Commit | Result | Evidence |
|---|---|---|
| `f2b7700` | Success | Health `{"status":"ok","commitSha":"f2b7700…","database":"up"}` |
| `4e3ce8e` | **Failed (correctly)** | Docker Hub DNS lookup failed during build; script printed logs and exited 1 without reporting success |
| `1758630` | **Failed (correctly)** | Registry DNS failure; led to adding build retries and making `--pull` optional |
| `8e8eb72` | Success | Health reported `8e8eb72…`, matching `git rev-parse HEAD` |
| `284c87a` | Success | Health reported `284c87a…`; used for the evaluation and backup/restore test |
| `78931fd` | Success | Health reported `78931fd…`; E2E run 4/4 passed |
| `8d5375d` | **Failed (correctly)** | API start-up re-downloaded the Prisma schema engine (runtime user cache) and DNS failed; fixed by baking the engine into the image |
| `9041ec8` and later | Success | Engine verified present with `docker run --network none … prisma version`; final deployments of `main` |

## 7.7 Environment variables

All variables are listed with dummy values in [`.env.example`](../../.env.example) (deployment) and
[`backend/.env.example`](../../backend/.env.example) (local development). Required: `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`
(≥ 32 characters). Important: `PUBLIC_PORT`, `SITE_ADDRESS`, `CORS_ORIGINS`, `COOKIE_SECURE`. `.env` files are ignored by
Git; the CI pipeline creates a throw-away env file for its own test stack.

## 7.8 Backup and restore

Procedure: `scripts/backup.sh` (custom-format `pg_dump`, size check, SHA-256 file) and `scripts/restore.sh` (restores into a
separate database for verification, or over the live database with `CONFIRM=yes` after stopping the API).

**Restore test performed** on 2026-12-02 at 03:07 UTC:

- Backup file: `backups/geoattend-20261202T030727Z.dump` (59,343 bytes), from the live `geoattend` database.
- Restored into `geoattend_restore_test` with `pg_restore --exit-on-error`.
- Rows checked:

| Table | Live | Restored |
|---|---|---|
| users | 54 | 54 |
| events | 10 | 10 |
| geofences | 7 | 7 |
| qr_tokens | 44 | 44 |
| attendance_records | 25 | 25 |
| attendance_attempts | 58 | 58 |
| audit_logs | 79 | 79 |

## 7.9 Monitoring

- `GET /api/health` (used by Docker health checks and the deploy pipeline): status, version, commit SHA, database, uptime.
- Structured JSON logs (Pino) from the API and access logs from Caddy: `docker compose logs -f api proxy`.
- Application-level monitoring: the audit log (administrative actions) and the attempts table (rejection reasons, response
  times) visible in the console.

## 7.10 Rollback procedure and known limitations

**Rollback.** Revert the faulty merge on `main` (`git revert <sha>`) through a pull request; the pipeline redeploys the
previous code. For an urgent manual rollback on the server: `git checkout <good-sha>` then
`GIT_SHA=<good-sha> ENV_FILE=/opt/geoattend/.env ./scripts/deploy.sh`. Migrations are forward-only; a rollback across a
schema change requires restoring the backup taken before deployment (`restore.sh … CONFIRM=yes`). Details:
[`docs/operations/rollback.md`](../operations/rollback.md).

**Known limitations.**

1. **GPS spoofing.** A rooted or modified phone can report fake coordinates. GeoAttend treats Android's mock-location
   flag as a risk signal (rejected by default) and pairs location with a 30-second QR code that must be seen on site, but
   neither control is proof against a determined attacker who relays the live QR to a spoofing device. GPS alone does not
   make attendance impossible to fake; organizers should keep manual oversight for high-stakes events.
2. **Indoor accuracy.** Phones may report 20–50 m accuracy indoors, which can cause false rejections with a 30 m limit;
   the limit is configurable per event and should be set after testing at the venue. Reported accuracy can understate
   real error [3].
3. **Clock dependence.** Freshness checks compare the phone's reading time to server time with 60 s tolerance; phones with
   badly wrong clocks are rejected as stale.
4. **Single polygon per event**, Android-only mobile app, no event pre-registration.
5. **Localhost deployment** for this submission; public HTTPS was configured but not provisioned.
6. **CI/CD not yet executed on GitHub**, branch protection and the project board not yet configured (require repository
   admin access; steps in [`docs/operations/github-setup.md`](../operations/github-setup.md)).
