# Chapter 5 — Implementation

## 5.1 Technology stack

| Layer | Technology (version resolved at build time) |
|---|---|
| Web console | React 19.3, Vite 8.4, TypeScript 6.0, Tailwind CSS 4.3, React Router 7, TanStack Query 5, React Hook Form 7 + Zod 4, Leaflet 1.9 + Leaflet-Geoman 2.20, qrcode.react 4, Recharts 3, Sonner (toasts), Public Sans font |
| Mobile app | Flutter 3.50.1 / Dart 3.14, `material_ui`, flutter_riverpod 3.5, Dio 5.11, flutter_secure_storage 11, geolocator 14, mobile_scanner 7, permission_handler 13, flutter_map 8 + latlong2, shared_preferences, intl |
| API | Node.js 24, Express 5.3, TypeScript, Prisma 7.10 (driver adapter `@prisma/adapter-pg`), Zod 4, jsonwebtoken, argon2, Turf.js 7, Helmet 8, express-rate-limit 8, Pino 10, swagger-ui-express |
| Database | PostgreSQL 17 |
| Testing | Vitest 5 + Supertest (API), Vitest + React Testing Library + Playwright 1.65 (web), flutter_test (mobile), Redocly CLI (OpenAPI lint) |
| Delivery | Docker, Docker Compose, Caddy 2, GitHub Actions, Dependabot |

## 5.2 Software architecture and repository layout

```
backend/   src/{config,middleware,lib,modules/{auth,users,events,geofences,qr-tokens,attendance,reports,audit-logs,settings},services,utils,scripts,docs}
           prisma/{schema.prisma,migrations,seed.ts}  tests/{unit,integration,helpers}  scripts/{evaluate.ts,export-openapi.mjs}
frontend/  src/{components,layouts,pages,features/{auth,map},hooks,services,routes,types,utils}  tests/{unit,e2e}
mobile/    lib/{core,models,services,providers,features/*,routes}  test/
deploy/    Caddyfile          scripts/   deploy.sh, backup.sh, restore.sh
docs/      system documentation, user manual, API, paper, diagrams, evaluation, operations
.github/   workflows/ci-cd.yml, dependabot.yml
compose.yaml, .env.example
```

## 5.3 Backend implementation

- **Configuration** (`config/env.ts`) is validated with Zod at start-up; the process refuses to start with a missing
  `DATABASE_URL` or a JWT secret shorter than 32 characters.
- **Prisma 7** generates an ESM client into `src/generated/prisma` and connects through the official PostgreSQL driver
  adapter. Migrations live in `prisma/migrations`; production applies them with `prisma migrate deploy` (in the container
  entrypoint and again by the deploy script).
- **Validation.** `parseBody` (422) and `parseQuery` (400) wrap Zod schemas and produce the standard error envelope with
  field-level `details`. Strings are trimmed and stripped of control characters.
- **Authorization.** `authenticate` verifies the JWT and reloads the user; `authorize(...roles)` checks roles;
  `getManageableEvent` enforces event ownership (404 for missing, 403 for someone else's event).
- **Check-in service** (`check-in.service.ts`) implements the ordered checks of §4.9. It stores a rejected attempt and
  throws a `CheckInRejection` (an `AppError` whose code is the rejection reason) for every failure, and wraps the
  successful insert of the record and the accepted attempt in `prisma.$transaction`.
- **Concurrency.** A race between simultaneous submissions is resolved by the database unique constraint. The settings
  row is created with `INSERT … ON CONFLICT DO NOTHING`, after a concurrency test exposed a race in an earlier upsert.
- **Status scheduler.** `computeEffectiveStatus` derives ACTIVE/COMPLETED from the schedule on every read and check-in; a
  30-second background job persists the transitions with two SQL `UPDATE` statements.
- **Reports** aggregate with Prisma `groupBy` and compute per-date buckets in Asia/Manila. CSV output adds a UTF-8 BOM,
  uses CRLF line endings, quotes per RFC 4180, and prefixes cells starting with `= + - @ TAB CR` with an apostrophe.
- **Audit logging** (`audit.service.ts`) can join the caller's transaction so that, for example, an override and its
  audit entry commit together.
- **Logging.** Pino with redaction of authorization headers, cookies, passwords, tokens and QR data; request logs record
  only method, path and status.
- **Retention.** `applyRetentionPolicy` nulls coordinates older than the retention period; it runs daily and can be run
  from System settings.

## 5.4 React frontend implementation

- **Routing.** `AppRoutes.tsx` lazy-loads 13 pages inside `RequireAuth` (role-aware); administrators-only routes show a
  "no access" page for organizers. Attendee accounts are refused at login with an explanation.
- **API client.** `services/api.ts` keeps the access token in memory only, sends credentials for the refresh cookie,
  retries once after a silent refresh on 401, and downloads CSV files through an authenticated `fetch`.
- **Screens.** Login, Dashboard, Events, Create/Edit Event, Event Details, Geofence Configuration, Live QR Display,
  Attendance (records and attempts tabs), Attendance Details, Reports and Analytics, Users, Audit Logs, System Settings,
  My Account.
- **Map.** `features/map/maps.tsx` wraps react-leaflet; Leaflet-Geoman provides polygon and rectangle drawing, vertex
  editing, dragging and removal. Bundled ESM Leaflet does not create the global `L` that Geoman expects, so
  `leaflet-global.ts` sets it before the plugin loads (this was found by the end-to-end test against the production build).
  Place search uses Nominatim on explicit submit only, throttled to one request per second per its usage policy.
- **Live QR.** Uses `serverTime` to compute a clock offset, ticks every 250 ms, requests the next token two seconds before
  expiry, polls the live check-in list every 4 seconds, offers full-screen mode and token revocation.
- **Design system.** Navy (`#10233F`) and campus blue (`#1F5FBF`) on light surfaces; Public Sans with tabular numerals;
  status colours green/red/amber/violet with text labels; a dashed "venue perimeter" motif reused in the logo, the QR
  frame and map boundaries; visible focus outlines, skip link, labelled inputs, reduced-motion support. Chart colours
  were checked with a CVD/contrast palette validator.
- **Times.** All dates are formatted with `Intl.DateTimeFormat(..., { timeZone: 'Asia/Manila' })`; forms convert Manila
  wall-clock inputs to ISO instants with a `+08:00` offset.

## 5.5 Flutter mobile implementation

- **Screens (11):** Splash, Login, Registration, Home (events), Event Details, QR Scanner, GPS Verification, Attendance
  Result, Attendance History, Profile, Settings. Home uses a bottom navigation bar for Events, History and Profile.
- **State.** Riverpod `Notifier`/`FutureProvider` providers; automatic retries are disabled so errors surface with a
  retry button instead of silently looping.
- **Networking.** `ApiClient` (Dio) adds the bearer token, identifies as a mobile client, refreshes an expired access token
  once (shared in-flight refresh) and converts failures to `ApiException`, including a specific "Network connection
  failed" message.
- **Abstractions for testability.** `LocationService`, `CameraPermissionService`, `TokenStorage` and the repositories are
  interfaces with real implementations (Geolocator, permission_handler, flutter_secure_storage, Dio) and fakes in tests.
  The scanner accepts an injectable camera builder so no camera is needed in CI.
- **Check-in flow.** Event Details → Scanner (camera permission states: denied, permanently denied, granted; format check
  of the QR text) → Verification (location services → permission → one-shot reading with 20 s timeout → submission
  guarded against double submit; Back is disabled after submission) → Result (built only from a 201 response; rejection
  shows the server message plus a tip and "Scan again" or "Try again").
- **Configuration.** API base URL from `--dart-define=API_BASE_URL` (default `http://10.0.2.2:8080/api/v1` for the
  emulator); it can be changed in Settings for testing on a phone over Wi-Fi. Plain HTTP is allowed only in the debug
  manifest; release builds require HTTPS. Only foreground location and camera permissions are declared.
- **Material.** Flutter 3.47+ deprecates `package:flutter/material.dart`; the app imports `package:material_ui`. The
  OpenStreetMap attribution is drawn with plain widgets because flutter_map's attribution widget still depends on the
  deprecated library.

## 5.6 Database implementation

Defined in `backend/prisma/schema.prisma`; the initial migration
`prisma/migrations/20261201190511_init/migration.sql` creates the enums, tables, foreign keys, unique constraints and
indexes of §4.3–4.4. The idempotent seed (`npm run db:seed`, or `node dist/scripts/seed.js` in the container) creates
demo accounts from environment-supplied passwords and demo events with geofences; **it never creates attendance**.

## 5.7 QR code implementation

Server: `qr.logic.ts` (payload build/parse), `qr-tokens.routes.ts` (issue, current, revoke), `utils/crypto.ts`
(`randomBytes`, SHA-256). Web: `LiveQrPage.tsx` renders with `QRCodeSVG` (error correction level M). Mobile:
`mobile_scanner` decodes, `qr_parser.dart` checks the same regular expression as the server before submitting.

## 5.8 Geolocation implementation

Server: `geofence.logic.ts` (validation, area, kinks, point-in-polygon), `geofences.routes.ts`, `check-in.service.ts`.
Web: Leaflet-Geoman editor returns `layer.toGeoJSON()` (already `[lng, lat]`); the saved boundary is drawn back by
converting to Leaflet `[lat, lng]` in one helper. Mobile: `GeolocatorLocationService.getCurrentReading()` with
`LocationAccuracy.best`, returning latitude, longitude, accuracy, timestamp and `isMocked`.

## 5.9 Security implementation (OWASP Top 10:2021 mapping)

The security controls are organised by the ten risk categories of the OWASP Top 10:2021 [13].

| Risk | Controls |
|---|---|
| A01 Broken access control | Role middleware, ownership checks, attendee visibility filters, 403/404 tests for every role boundary |
| A02 Cryptographic failures | Argon2id, SHA-256 token hashes, 256-bit QR tokens, httpOnly SameSite=Strict cookie, Secure flag when served over HTTPS |
| A03 Injection | Prisma parameterised queries (raw SQL only via tagged templates), Zod validation, CSV formula neutralisation, React escaping, strict CSP on the web container |
| A04 Insecure design | Server-side decision, documented rules, unique constraint, transaction, rejection logging, threat notes on GPS spoofing |
| A05 Security misconfiguration | Helmet, `x-powered-by` disabled, CORS allow-list, DB on internal network, only proxy published, env validation |
| A06 Vulnerable components | `npm audit --omit=dev` in CI, Dependabot for npm/pub/Docker/Actions |
| A07 Identification and authentication failures | Login rate limit, generic credential errors with timing equalisation, short-lived JWT, refresh rotation and reuse detection, session revocation on password/role/status change |
| A08 Software and data integrity | Lockfiles, CI on every PR, deployment only from protected `main` through a dedicated runner |
| A09 Logging and monitoring | Audit log, structured logs with redaction, health endpoint, attempt log with reasons |
| A10 SSRF | The server makes no outbound requests based on user input (poster URLs are rendered by the browser only) |

Dependency note: Prisma 7.10.1 pins `effect@3.20.0` (via `@prisma/config`), which is affected by the high-severity ReDoS advisory GHSA-7589-6fvf-x4pw (`effect` ≤ 3.22.0). Because `@prisma/client` declares the Prisma CLI as a peer dependency, it is also present in the production dependency tree, so the production audit initially failed. `backend/package.json` now uses an npm `overrides` entry to force the patched `effect@3.22.6` (same major version); afterwards `npm audit` and `npm audit --omit=dev` both report 0 vulnerabilities, and `prisma validate`, `prisma migrate status`, the 157 backend tests and the container build were re-run successfully. Remove the override once Prisma ships a fixed `@prisma/config`.

## 5.10 CI/CD implementation

`.github/workflows/ci-cd.yml`:

- **Triggers.** Pull requests to `main`, pushes to `main`, a weekly schedule (dependency audit) and manual dispatch.
- **backend** (ubuntu-latest + PostgreSQL 17 service): `npm ci`, `prisma generate`, ESLint, `tsc`, `prisma migrate deploy`,
  Vitest with v8 coverage (thresholds: 60% lines/statements/functions, 50% branches), Redocly OpenAPI lint, production
  `npm audit`, coverage artifact.
- **frontend:** ESLint, `tsc`, Vitest + RTL, production build, production audit.
- **mobile:** Java 17, Flutter stable, `flutter analyze`, `flutter test`, `flutter build apk --debug`, APK uploaded as the
  `geoattend-debug-apk` artifact.
- **e2e** (after backend and frontend): writes a CI-only env file, runs `scripts/deploy.sh` (the same script used in
  production), seeds demo data, installs Chromium, runs Playwright, uploads the report on failure, tears down.
- **deploy:** only on `push` to `main`, needs all four jobs, runs on `[self-hosted, linux, geoattend-prod]` in the
  `production` environment with a non-cancelling concurrency group, executes
  `ENV_FILE=/opt/geoattend/.env GIT_SHA=${{ github.sha }} ./scripts/deploy.sh`, and writes the health response to the job
  summary. Pull-request code never runs on the self-hosted runner.
- **deploy.sh:** builds images (retrying transient registry failures), `docker compose up -d --remove-orphans`,
  `prisma migrate deploy`, polls `/api/health` until the database is up, then fails unless the reported `commitSha`
  equals the deployed commit; on any failure it prints `docker compose ps` and recent logs and exits non-zero. The
  PostgreSQL volume is never removed.
