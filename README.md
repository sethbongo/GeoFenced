# GeoAttend — Geofenced Event Attendance with QR Codes

GeoAttend records event attendance only when an attendee scans the event's **current QR code** (it changes every 30 seconds)
**and** their phone's **GPS position is inside the venue boundary** drawn by the organizer. Every check is made by the
server; the mobile app only sends measurements.

**Time-bound QR code + mobile GPS location + backend geofence verification = validated attendance.**

| | |
|---|---|
| Live URL | *Localhost deployment for this submission:* `http://localhost:<PUBLIC_PORT>` (8080 by default; the team machine used 18080). Public HTTPS: see [deployment](docs/operations/deployment.md#public-https). |
| API documentation | `http://localhost:<PUBLIC_PORT>/api/docs` · spec: [`docs/03-api/openapi.yaml`](docs/03-api/openapi.yaml) |
| Health | `http://localhost:<PUBLIC_PORT>/api/health` (status, version, commit SHA, database) |
| Course | ITSD 85 Final Project |

## Team

| Member | Role | GitHub |
|---|---|---|
| *(to be filled in)* | Project lead / backend | |
| *(to be filled in)* | Web frontend | |
| *(to be filled in)* | Mobile app | |
| *(to be filled in)* | QA / DevOps / documentation | |

## Features by role

**Attendee (Android app):** register with privacy consent · sign in · browse open and upcoming events · event details with
venue map · scan QR (camera permission handling) · one-shot GPS reading (permission, services-off, timeout and retry
handling) · clear accepted/rejected results with reasons · attendance history and details · profile · settings and privacy
notice.

**Organizer (web console):** dashboard · create/edit/publish/cancel/delete events with attendance windows · draw, edit and
delete polygon venue boundaries on OpenStreetMap (search, my location, accuracy limit) · boundary preview before publishing ·
full-screen live QR with server-synchronised countdown, auto-refresh and revocation · live check-ins · attendance records and
rejected attempts with filters · record details with map · manual attendance and revoke/restore with reasons · reports with
charts · CSV export.

**Administrator:** everything above for all events, plus user and role management, activation/deactivation, audit logs,
system settings (QR validity, accuracy limit, location age, clock skew, mock-location policy, retention) and data-retention
runs.

## Architecture

```mermaid
flowchart LR
  W[React web console] --> P[Caddy reverse proxy]
  M[Flutter Android app] --> P
  P -- /api/* --> A[Node.js + Express API<br/>Prisma · Turf.js · Argon2 · JWT]
  P -- other paths --> S[Static web files]
  A --> D[(PostgreSQL 17<br/>internal network only)]
```

More diagrams (use case, ERD, sequences, state machine, CI/CD): [`docs/diagrams`](docs/diagrams/README.md).

## Technology stack

| Part | Stack |
|---|---|
| Web | React 19, Vite 8, TypeScript, Tailwind CSS 4, React Router 7, TanStack Query 5, React Hook Form + Zod, Leaflet + Leaflet-Geoman, OpenStreetMap/Nominatim, qrcode.react, Recharts |
| Mobile | Flutter 3.50 / Dart 3.14, Riverpod 3, Dio, Geolocator, mobile_scanner, permission_handler, flutter_secure_storage, flutter_map |
| API | Node.js 24, Express 5, TypeScript, Prisma 7, Zod, JWT, Argon2id, Turf.js, Helmet, express-rate-limit, Pino, Swagger UI |
| Database | PostgreSQL 17 with Prisma migrations |
| Delivery | Docker Compose, Caddy 2, GitHub Actions (self-hosted deploy runner), Dependabot |

## Repository layout

```
backend/    API, Prisma schema/migrations/seed, tests, Dockerfile
frontend/   React console, Vitest + Playwright tests, Dockerfile
mobile/     Flutter app and tests
deploy/     Caddyfile (reverse proxy)
scripts/    deploy.sh, backup.sh, restore.sh
docs/       system documentation, user manual, API, IEEE paper, diagrams, evaluation, operations, presentation
.github/    CI/CD workflow, Dependabot
compose.yaml, .env.example, REQUIREMENTS_CHECKLIST.md
```

## Quick start with Docker

Requirements: Docker with Compose v2, Git, Bash (Git Bash on Windows).

```bash
cp .env.example .env            # set POSTGRES_PASSWORD, JWT_ACCESS_SECRET (≥32 chars), PUBLIC_PORT, CORS_ORIGINS, seed passwords
./scripts/deploy.sh             # build, start, migrate, verify /api/health and commit SHA
docker compose exec api node dist/scripts/seed.js    # optional demo data (accounts + events; never attendance)
```

`docker compose up -d` alone also works (the API applies migrations on start). Only the proxy publishes a port; PostgreSQL is
not exposed.

### Demo accounts (created by the seed; passwords come from `.env`)

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@geoattend.local` | `SEED_ADMIN_PASSWORD` |
| Organizer | `organizer@geoattend.local`, `organizer2@geoattend.local` | `SEED_DEMO_PASSWORD` |
| Attendee | `student1@geoattend.local` … `student3@geoattend.local` | `SEED_DEMO_PASSWORD` |

Change or remove these accounts on a real deployment.

## Local development

```bash
# Database (any PostgreSQL 17; example with Docker)
docker run -d --name geoattend-devdb -e POSTGRES_USER=geoattend -e POSTGRES_PASSWORD=geoattend_dev -e POSTGRES_DB=geoattend -p 55432:5432 postgres:17-alpine

# API
cd backend && cp .env.example .env     # point DATABASE_URL / TEST_DATABASE_URL at the database
npm ci && npx prisma migrate dev && npm run db:seed && npm run dev      # http://localhost:4000

# Web (proxies /api to :4000)
cd frontend && npm ci && npm run dev    # http://localhost:5173

# Mobile (emulator reaches the host at 10.0.2.2)
cd mobile && flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000/api/v1
```

### Environment configuration

- Deployment variables: [`.env.example`](.env.example). Backend development variables: [`backend/.env.example`](backend/.env.example).
- Never commit `.env` files (they are git-ignored). Production values live on the server in `/opt/geoattend/.env`.

### Database migrations

- Create: `cd backend && npx prisma migrate dev --name <change>` (commit the generated folder).
- Apply in production: automatic on container start and in `deploy.sh` (`prisma migrate deploy`). Back up first.

## Testing

| Suite | Command | Result (2026-12-02) |
|---|---|---|
| Backend unit + integration (needs PostgreSQL) | `cd backend && npm run test:coverage` | 157 passed, 97.88% line coverage |
| OpenAPI lint | `cd backend && npm run docs:lint` | valid |
| Web unit/component | `cd frontend && npm test` | 24 passed |
| Web end-to-end (needs the Docker stack + seed) | `cd frontend && E2E_BASE_URL=http://127.0.0.1:<port> npx playwright test` | 4 passed |
| Flutter | `cd mobile && flutter analyze && flutter test` | no issues, 38 passed |
| Flutter client vs live API (deployed stack + seed) | `cd mobile && LIVE_API_BASE_URL=http://127.0.0.1:<port>/api/v1 flutter test test/live_api_test.dart` | passed |
| Geofence/QR evaluation (deployed stack) | `cd backend && EVAL_BASE_URL=http://127.0.0.1:<port> npm run evaluate` | 49/49 correct, 0% FAR, 0% FRR |

User-manual screenshots: `SCREENSHOTS=1 npx playwright test` (web) and
`SCREENSHOTS=1 flutter test test/screenshots_test.dart --update-goldens` (mobile).

## Flutter build

```bash
cd mobile
flutter build apk --debug   --dart-define=API_BASE_URL=http://<LAN-IP>:<port>/api/v1    # plain HTTP allowed in debug builds
flutter build apk --release --dart-define=API_BASE_URL=https://<host>/api/v1             # release requires HTTPS (configure signing first)
```

CI builds the debug APK on every pull request and uploads it as the `geoattend-debug-apk` artifact.

## CI/CD

[`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml):

- **Pull requests → `main`:** backend (lint, types, migrations, tests, ≥ 60% coverage, OpenAPI lint, audit), web (lint,
  types, tests, build, audit), Flutter (analyze, tests, debug APK artifact), end-to-end (Compose stack via `deploy.sh`,
  Playwright). All on GitHub-hosted runners.
- **Push to `main`:** the same checks, then `deploy` on the self-hosted runner `[self-hosted, linux, geoattend-prod]`:
  `ENV_FILE=/opt/geoattend/.env ./scripts/deploy.sh`, which fails unless `/api/health` reports the pushed commit.
- **Weekly:** dependency audits; Dependabot proposes updates.

Setup steps for branch protection, the project board, the runner and the v1.0 release:
[`docs/operations`](docs/operations/README.md).

## Deployment information

- Runbooks: [deployment](docs/operations/deployment.md), [backup & restore](docs/operations/backup-restore.md) (tested
  2026-12-02, row counts matched), [rollback](docs/operations/rollback.md).
- Public HTTPS options: Caddy automatic HTTPS with a domain, or Cloudflare Tunnel (`docker compose --profile tunnel up -d`).

## Documentation

| Deliverable | Location |
|---|---|
| D1 System Documentation | [PDF](docs/01-system-documentation/ITSD85_Final_BSIT4C_KerwinNoja_SystemDocumentation.pdf) · [DOCX](docs/01-system-documentation/ITSD85_Final_BSIT4C_KerwinNoja_SystemDocumentation.docx) · [Markdown chapters](docs/01-system-documentation/README.md) |
| D2 User Manual | [PDF](docs/02-user-manual/ITSD85_Final_BSIT4C_KerwinNoja_UserManual.pdf) · [DOCX](docs/02-user-manual/ITSD85_Final_BSIT4C_KerwinNoja_UserManual.docx) · [Markdown](docs/02-user-manual/user-manual.md) |
| D3 API Reference | [`docs/03-api`](docs/03-api/README.md) and `/api/docs` |
| D4 IEEE Paper | [PDF](docs/04-paper/ITSD85_Final_BSIT4C_KerwinNoja_Paper.pdf) · [DOCX](docs/04-paper/ITSD85_Final_BSIT4C_KerwinNoja_Paper.docx) · [LaTeX](docs/04-paper/geoattend-ieee.tex) |
| D5 README | this file |
| Requirements checklist | [`REQUIREMENTS_CHECKLIST.md`](REQUIREMENTS_CHECKLIST.md) |
| Evaluation results | [`docs/evaluation/results/latest.md`](docs/evaluation/results/latest.md) |
| UAT kit (SUS, ISO/IEC 25010) | [`docs/evaluation/uat`](docs/evaluation/uat/README.md) |
| Defense slides | [`docs/presentation/ITSD85_Final_BSIT4C_KerwinNoja_Slides.pptx`](docs/presentation/ITSD85_Final_BSIT4C_KerwinNoja_Slides.pptx) |
| Defense demo script | [`docs/presentation/defense-demo-script.md`](docs/presentation/defense-demo-script.md) |

## Known limitations

GPS can be spoofed on rooted/modified phones (mock-location flag is used as a risk signal, not proof); indoor GPS accuracy
may require a higher per-event limit; Android only; one polygon per event. Details: Chapter 7.10 of the System Documentation.

## Credits and licenses

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); place search by Nominatim (usage
policy: ≤ 1 request/second). Libraries: Leaflet (BSD-2-Clause), Leaflet-Geoman Free (MIT), Turf.js (MIT), React (MIT),
Vite (MIT), Tailwind CSS (MIT), TanStack Query (MIT), React Router (MIT), React Hook Form (MIT), Zod (MIT), qrcode.react
(ISC), Recharts (MIT), lucide-react (ISC), Sonner (MIT), Public Sans (OFL-1.1), Express (MIT), Prisma (Apache-2.0),
Helmet (MIT), Pino (MIT), argon2 (MIT), jsonwebtoken (MIT), swagger-ui-express (MIT), Flutter (BSD-3-Clause), Riverpod
(MIT), Dio (MIT), Geolocator (MIT), mobile_scanner (BSD-3-Clause), permission_handler (MIT), flutter_secure_storage
(BSD-3-Clause), flutter_map (BSD-3-Clause), PostgreSQL (PostgreSQL License), Caddy (Apache-2.0). Full license texts are
in each package; the mobile app lists them under *Settings → About GeoAttend*.
