# GeoAttend requirements checklist

Status legend: **Done** = implemented and verified by the listed evidence · **Partial** = implemented, but a step that
needs external access or people remains · **Pending** = not done; requires action by the team (reason given).

Verification date: 2026-12-02. Test counts: backend 157 · web 24 · mobile 38 · end-to-end 4 (all passing).

## System architecture

| Requirement | Implementation | Endpoint / screen | Evidence | Status |
|---|---|---|---|---|
| Separate React web application | `frontend/` | 13 screens | Vitest/RTL, Playwright | Done |
| Separate Flutter mobile application | `mobile/` | 11 screens | 38 Flutter tests, debug APK built | Done |
| Node.js REST API | `backend/src` | `/api/v1/*` (41 ops) | 157 tests | Done |
| PostgreSQL database | `backend/prisma/schema.prisma`, `compose.yaml` | — | migrations applied in tests and deployment | Done |
| Proper client-server communication | `services/api.ts`, `api_client.dart` | same endpoints/auth for both clients | E2E (web console vs deployment), Flutter `live_api_test.dart` (real Dart client vs deployment) | Done |
| No direct client-to-database connection | DB on internal Docker network, no published port | — | `compose.yaml` (`backend: internal: true`) | Done |

## Functional requirements

| Requirement | Implementation | Endpoint / screen | Evidence | Status |
|---|---|---|---|---|
| Three user roles | `Role` enum, `authorize()` | all | users/events/attendance tests, E2E role test | Done |
| Secure authentication | Argon2id, JWT 15 min, rotating hashed refresh tokens, reuse detection | `/auth/*` | `auth.test.ts` (19) | Done |
| Role-based access control | middleware + ownership checks | all protected | 401/403 tests across suites, E2E | Done |
| Event management | `modules/events` | `/events*`; Events, Create/Edit, Details | `events.test.ts` (17+), web tests, E2E | Done |
| Interactive map and geofence configuration | Leaflet + Geoman, `geofence.logic.ts` | `/events/{id}/geofence`; Geofence page | unit + integration + web + E2E drawing | Done |
| QR code generation | `qr-tokens.routes.ts`, `LiveQrPage` | `/events/{id}/qr-tokens` | `geofence-qr.test.ts`, E2E | Done |
| QR expiration and automatic refresh | TTL ≤ window, pre-expiry refresh, server clock | Live QR | web Live QR test (timer), E2E expiry | Done |
| Mobile QR scanning | `scanner_screen.dart`, `qr_parser.dart` | QR Scanner | Flutter tests | Done (camera on a physical phone not yet field-tested) |
| GPS location acquisition | `location_service.dart`, `verification_screen.dart` | GPS Verification | Flutter permission/GPS tests (fakes) | Done (real-device test pending UAT) |
| Backend geofence verification | `check-in.service.ts`, Turf.js | `POST /attendance/check-in` | 25+ check-in tests, evaluation 34/34 | Done |
| Duplicate attendance prevention | unique constraint + transaction | check-in | concurrency test (6 parallel → 1 accepted), evaluation Q10 | Done |
| Attendance history | `/attendance/me`, History screen | — | API + Flutter tests | Done |
| Attendance dashboard | Dashboard, Attendance pages, summary report | `/reports/attendance-summary` | API + web tests, E2E | Done |
| Reports and CSV export | `reports.routes.ts`, `utils/csv.ts` | `/reports/*`; Reports page | CSV unit tests, API export tests, E2E download | Done |
| Audit logs | `audit.service.ts` | `/audit-logs`; Audit Logs page | API test, E2E admin | Done |
| At least eight functional web screens | 13 screens | — | all API-backed; E2E visits 12 | Done |

## Backend and database

| Requirement | Evidence | Status |
|---|---|---|
| REST API follows the required standards (`/api/v1`, plural resources, JSON, status codes, error envelope) | `openapi.yaml`, error-handler tests | Done |
| Full CRUD on at least two main resources | users, events (+ geofences, attendance) | Done |
| At least four related database entities | 9 tables with FKs (ERD in `docs/diagrams`) | Done |
| Server-side validation | Zod on every write; 422/400 tests | Done |
| Pagination, filtering and sorting | users, events, attendance, attempts, audit logs | Done |
| Secure password hashing | Argon2id (`$argon2id$` asserted in tests) | Done |
| Server-side role authorization | see RBAC | Done |
| OpenAPI documentation | 41 operations; drift test; Redocly valid | Done |
| `/api/docs` | Swagger UI; E2E renders it in Chromium | Done |
| `/api/health` | status, version, commit SHA, database; 503 test | Done |
| Database migrations | `prisma/migrations/20261201190511_init` | Done |
| Seed script | `npm run db:seed` / `node dist/scripts/seed.js` (idempotent, no attendance) | Done |
| Backup and restore procedure | `scripts/backup.sh`, `restore.sh`, runbook | Done |

## Security and quality

| Requirement | Evidence | Status |
|---|---|---|
| OWASP Top 10 risks addressed | mapping in Ch. 5.9 | Done |
| Login rate limiting | 429 test | Done |
| CORS restriction | allowed/denied origin test | Done |
| No committed secrets | `.env` ignored; only `.env.example` with dummy values | Done |
| Secure QR token handling | 256-bit random, SHA-256 stored, test asserts raw token absent | Done |
| GPS limitations documented | Ch. 7.10, paper Discussion | Done |
| Personal data protected (RA 10173) | consent, one-shot location, no coords in exports, retention job, privacy notice | Done |
| Automated backend tests | 157 passing | Done |
| Backend coverage ≥ 60% | 97.88% lines (CI threshold 60%) | Done |
| React frontend tests | 24 Vitest/RTL + 4 Playwright | Done |
| Flutter tests | 38 passing | Done |
| Main workflow end-to-end test | Playwright workflow spec (incl. outside-geofence, expired QR, duplicate) | Done |

## CI/CD and deployment

| Requirement | Evidence | Status |
|---|---|---|
| Dockerfiles created | `backend/Dockerfile`, `frontend/Dockerfile` | Done |
| Docker Compose configured | `compose.yaml` (db, api, web, proxy, optional tunnel) | Done |
| React and backend run in containers | deployed and E2E-tested on port 18080 | Done |
| PostgreSQL uses persistent volume | named volume `geoattend_pgdata` | Done |
| Reverse proxy configured | `deploy/Caddyfile` (only published port) | Done |
| Public HTTPS address available | configuration ready (Caddy auto-HTTPS / Cloudflare Tunnel) | **Pending** — user chose localhost; needs a domain/server or tunnel |
| GitHub Actions workflow implemented | `.github/workflows/ci-cd.yml` (actionlint: no findings) | **Partial** — written and linted; deploy logic executed locally; workflow not yet run on GitHub (not pushed) |
| Pull request checks run automatically | workflow `pull_request` trigger | **Partial** — runs after the repository is pushed |
| Main branch is protected | steps in `docs/operations/github-setup.md` | **Pending** — needs repository admin |
| Linux self-hosted runner configured | steps in `docs/operations/self-hosted-runner.md` | **Pending** — needs a server |
| Merge to main triggers automatic deployment | `deploy` job (`push` to `main`) | **Partial** — wired; depends on runner |
| Database migrations run during deployment | entrypoint + `deploy.sh` (observed in deploy logs) | Done |
| Health check verifies the deployed commit SHA | `deploy.sh` compared SHA on 3 successful runs; failed runs reported failure | Done |
| Backup and restore tested | 2026-12-02 03:07 UTC, `geoattend-20261202T030727Z.dump`, all 7 table counts matched | Done |
| Flutter APK build available through CI | mobile job uploads `geoattend-debug-apk`; local `flutter build apk --debug` succeeded | Partial — CI artifact appears after first GitHub run |

## Documentation and submission

| Requirement | Location | Status |
|---|---|---|
| System Documentation | `docs/01-system-documentation` (8 chapters + references) | Done (author names to fill in; UAT sections pending) |
| User Manual (with screenshots) | `docs/02-user-manual` (17 web + 13 mobile screenshots) | Done |
| OpenAPI Reference | `docs/03-api/openapi.yaml`, `/api/docs` | Done |
| IEEE Research Paper | `docs/04-paper/geoattend-ieee.tex` (14 references) | Done (author names; usability results pending UAT) |
| README | `README.md` | Done (team table to fill in) |
| ERD and diagrams | `docs/diagrams/README.md` | Done |
| Requirements traceability matrix | Ch. 3.7 and this file | Done |
| SUS evaluation | instruments + scorer in `docs/evaluation/uat` | **Pending** — requires ≥ 5 real participants |
| ISO/IEC 25010 evaluation | questionnaire + scorer | **Pending** — requires participants |
| User acceptance testing | consent form, task script | **Pending** — requires participants |
| GitHub repository ready | code committed locally on `main` | **Partial** — push to `origin` and configure (needs the team) |
| GitHub v1.0 release created | steps in `github-setup.md` §5 | **Pending** — after pipeline runs |
| Public deployment verified | localhost deployment verified | **Pending** (public) / Done (localhost) |
| Final defense demonstration prepared | `docs/presentation/defense-demo-script.md` | Partial — script ready; rehearsal and backup video by the team |
