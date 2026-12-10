# Chapter 6 — Testing and Evaluation

All figures in this chapter come from test runs and measurements executed on 2 December 2026 (Asia/Manila) on the
development machine (Windows 11, AMD Ryzen 5 5500U, Node.js 24.13, Flutter 3.50.1, Docker Desktop 29.4, PostgreSQL 17).
Nothing was estimated or entered by hand. User acceptance testing has **not yet been conducted** (§6.10–6.12).

## 6.1 Test plan

| Level | Tool | Scope | Runs in CI |
|---|---|---|---|
| Backend unit | Vitest | Geofence validation and point-in-polygon, QR payload, CSV, Manila time, status lifecycle | backend job |
| Backend integration | Vitest + Supertest + real PostgreSQL | Every endpoint: success, validation, 401, 403, 404, 409, 413, 422, 429, 500, database-down, concurrency | backend job |
| API contract | Route-drift test + Redocly lint | Spec ↔ routes ↔ exported copy | backend job |
| Web unit/component | Vitest + React Testing Library (fetch mocked) | Login, dashboard, role-based UI, event create/edit, geofence, live QR, attendance list/filters, manual entry, export | frontend job |
| Mobile | flutter_test with fake services | Login, listing, details, camera permission, QR parsing, location permission, GPS errors, submission, success/rejection display, history, API client | mobile job |
| End-to-end | Playwright against the Docker Compose stack | Full organizer → attendee workflow, rejections, roles, admin pages, docs, health | e2e job |
| Technology evaluation | `backend/scripts/evaluate.ts` against the deployed stack | 34 geofence cases + 15 QR cases with known outcomes, timing | manual (`npm run evaluate`) |
| Operations | `scripts/deploy.sh`, `backup.sh`, `restore.sh` | Deployment with SHA verification; backup/restore with row counts | deploy job / manual |
| User acceptance | SUS + ISO/IEC 25010 questionnaires | ≥ 5 target users | pending |

## 6.2 Backend test results

`npx vitest run --coverage` in `backend/`: **9 test files, 157 tests, 157 passed, 0 failed.**

| File | Focus |
|---|---|
| `unit/geofence.logic.test.ts` | inside/outside, edge and vertex (boundary rule), just-outside, coordinate-order swap, different event geofences, concave polygon, 14 invalid-polygon cases, vertex limit |
| `unit/utils.test.ts` | QR payload round-trip and 9 malformed payloads, token uniqueness (1,000 tokens), SHA-256 vector, CSV formula injection and quoting, Manila conversions, status lifecycle |
| `integration/auth.test.ts` | registration (validation, duplicates, consent, role escalation ignored), login (generic errors, audit, inactive), 429 login and API limits, refresh rotation via body and cookie, reuse detection, expiry, logout, profile, password change |
| `integration/users.test.ts` | list/filter/search/sort/paginate, create, 404/400, role assignment, deactivate/reactivate, self-lockout prevention, soft delete, 401/403 |
| `integration/events.test.ts` | create/validate/assign, role-scoped lists, search/filter/sort/paginate, ownership on read/update, locked events, publish requires geofence, transitions and reasons, scheduler, soft delete, `ON DELETE RESTRICT` |
| `integration/geofence-qr.test.ts` | geofence create/update/validate/ownership/attendee view/delete; QR issue (hash only), TTL capped by window, refusal outside window, current status, revoke, role checks |
| `integration/check-in.test.ts` | the 8 required QR cases and 8 required geofence cases (below), event states, mock-location policy, client-supplied "result" ignored, authorization |
| `integration/attendance-reports.test.ts` | record listing/filters/scope, history, details access, attempts, override and manual entry rules, summary numbers, event report without coordinates, CSV content and permissions, audit logs, settings, retention |
| `integration/openapi-and-failures.test.ts` | every route documented and routed, no undocumented routes, exported spec identical; database down → 503; unexpected error → 500 without details; Prisma P2002/P2025/P2003 mapping; 413 |

### Required geofence tests (ITSD 85 §19)

| # | Case | Result |
|---|---|---|
| 1 | Coordinates inside the polygon | Accepted (201) — pass |
| 2 | Coordinates outside the polygon | `OUTSIDE_GEOFENCE` (422), attempt stores `OUTSIDE` — pass |
| 3 | Coordinates on the boundary | Accepted (boundary counts as inside) — pass |
| 4 | Invalid coordinates (out of range, wrong type, missing) | `INVALID_LOCATION` (422) for 8 variants — pass |
| 5 | Insufficient accuracy | 45.5 m > 30 m → `LOW_GPS_ACCURACY`; exactly 30 m accepted — pass |
| 6 | Stale timestamps | 10 min old and 5 min in the future → `STALE_LOCATION`; 5 s old accepted — pass |
| 7 | Invalid geofence data | 14 invalid shapes rejected by the validator; API returns `INVALID_GEOFENCE` — pass |
| 8 | Different event geofences | Same point accepted for its own venue, rejected for another — pass |

### Required QR tests

| # | Case | Result |
|---|---|---|
| 1 | Valid token | Accepted; record links the token — pass |
| 2 | Expired token | `QR_EXPIRED` (400) — pass |
| 3 | Invalid token | Unknown token and malformed text → `INVALID_QR` — pass |
| 4 | Revoked token | `QR_REVOKED` — pass |
| 5 | Token of another event | Tampered payload → `INVALID_QR`; token of another event than the selected one → `QR_EVENT_MISMATCH` — pass |
| 6 | Several attendees, same valid token | 4 attendees accepted; token still valid — pass |
| 7 | Same attendee twice | Second scan `DUPLICATE_ATTENDANCE` (409) — pass |
| 8 | Simultaneous duplicates | 6 parallel requests → exactly 1 × 201 and 5 × 409 — pass (repeated 8 times while fixing a race in settings initialisation) |

## 6.3 API test coverage

V8 coverage over `backend/src` (generated Prisma client, server bootstrap and CLI scripts excluded):

| Metric | Covered | Percentage | CI threshold |
|---|---|---|---|
| Lines | 834 / 852 | **97.88%** | 60% |
| Statements | 974 / 1013 | 96.15% | 60% |
| Functions | 174 / 184 | 94.56% | 60% |
| Branches | 627 / 697 | 89.95% | 50% |

All 41 API operations are exercised by integration tests, and the route-drift test proves each is documented.

## 6.4 Frontend test results

`npx vitest run` in `frontend/`: **2 files, 24 tests, 24 passed.** Covered: login validation, success and attendee refusal;
redirect when unauthenticated; organizer vs administrator navigation; organizer blocked from `/users`; event list
filters sent to the API; event creation with Manila→UTC conversion; client-side schedule validation; editing with
PATCH; geofence three-point rule, saved GeoJSON and accuracy limit; server geofence errors shown; live QR rendering,
countdown and pre-expiry refresh; QR display stopping when the window is closed; attendance table and filters;
attempts tab; CSV export with filters; manual attendance with required reason; format and countdown utilities.
ESLint: 0 errors (3 fast-refresh warnings). TypeScript: 0 errors. Production build succeeds.

## 6.5 Flutter test results

`flutter test`: **38 tests, all passed**; `flutter analyze`: no issues. Covered: QR parser (valid, trimmed/case, 8
invalid inputs); login validation, success and error; event grouping, attended chip, empty and network-error states with
retry; event details while open, after attendance and before opening; camera permission denied and permanently denied
(opens settings); invalid QR rejected locally, valid QR goes to verification without marking attendance; location
services disabled, permission denied, permanently denied, GPS timeout with successful retry; exact JSON submitted
(measurements only); success screen fields with the time shown in Asia/Manila; outside-venue, expired-QR and
duplicate messages; network failure never shows success and can be retried; history list and details; API client
bearer header, error conversion, network error, token refresh and retry, organizer accounts refused.
In addition, the opt-in `test/live_api_test.dart` runs the app's real `ApiClient`, repositories and models against the deployed server (register → list events → event details → geofence → organizer issues QR → check-in accepted → duplicate rejected → history → token refresh → logout); it passed against the Docker deployment. `flutter build apk --debug` produces `app-debug.apk` (it required `compileSdk = 37` because of permission_handler).

## 6.6 Integration (end-to-end) test results

`npx playwright test` against `http://127.0.0.1:18080` (Docker Compose deployment): **4 tests, 4 passed** on commit `284c87a` (55.4 s) and again on the final deployed commit `78931fd` (32.1 s).

1. Organizer logs in → creates an event through the form (10-second QR) → draws a rectangle geofence on the real Leaflet
   map after "My location" → saves → previews and publishes → opens the live QR (token captured from the API response)
   → attendee logs in and checks in from inside (201, `GPS_VERIFIED`, `INSIDE`) → second attendee 1 km away rejected
   (`OUTSIDE_GEOFENCE`) → duplicate rejected → organizer's live list shows the attendee → after 11 s the first token is
   rejected (`QR_EXPIRED`) → organizer sees the record and all three rejection reasons, opens the record details with map,
   downloads the CSV, opens reports.
2. Role checks: attendee cannot issue QR codes (403); organizer cannot list users or audit logs (403); anonymous 401;
   attendee refused by the web console.
3. Administrator: login, page reload keeps the session (refresh cookie over plain HTTP with `COOKIE_SECURE=false`), users,
   audit logs, settings.
4. `/api/health` reports ok with database up; Swagger UI renders at `/api/docs` in a real browser.

The end-to-end suite found two real defects that unit tests could not: Leaflet-Geoman crashing in the production
bundle (missing global `L`) and the QR code lacking an accessible name. Both were fixed.

## 6.7 Geofence verification results

Source: [`docs/evaluation/results/latest.md`](../evaluation/results/latest.md) (run `mx5johp5`, 03:07 UTC, against commit
`284c87a`). The evaluation venue is a rectangle of about 89 m × 88 m with a 30 m accuracy limit. Each case used a fresh
evaluation account and a fresh QR token.

| Measure | Value |
|---|---|
| Geofence cases | 34 (16 expected accept, 18 expected reject) |
| Correct outcomes (decision and reason code) | 34 / 34 |
| Geofence verification accuracy | **100%** |
| False acceptance rate | **0%** (0 / 18) |
| False rejection rate | **0%** (0 / 16) |

The cases cover the venue centre and four directions, points 5 m inside each corner, 1 m inside and outside edges, exact
edge and vertex, 3 m to 5 km outside, the "accuracy circle overlaps but point outside" case, accuracy 1 m, 30 m (limit),
30.5 m, 45 m and 150 m, readings 90 s old, 5 min old and 3 min in the future, swapped latitude/longitude, out-of-range
latitude, missing accuracy, and a mock-location flag. See the results file for every input, expected and actual result.

## 6.8 QR validation results

| Measure | Value |
|---|---|
| QR cases | 15 (8 expected accept, 7 expected reject) |
| Correct outcomes | 15 / 15 (100%) |
| False acceptance / false rejection | 0% / 0% |

Covered: valid token; 10-second token used after 11 s (`QR_EXPIRED`); unknown well-formed token and URL text
(`INVALID_QR`); revoked token; another event's token (`QR_EVENT_MISMATCH`); tampered payload (`INVALID_QR`); one token
used by 5 different attendees (all accepted); same attendee twice (second `DUPLICATE_ATTENDANCE`); 6 simultaneous
requests (exactly 1 accepted, 5 duplicates).

## 6.9 Performance measurements

| Measure (49 check-in requests, loopback through Caddy) | Mean | Median | 95th percentile | Max |
|---|---|---|---|---|
| Client round trip | 21.98 ms | 19.29 ms | 39.22 ms | 62.78 ms |
| Server processing (stored per attempt) | 10.2 ms | 9 ms | 19 ms | — |

These are local-network figures. Field latency will add the phone's network round trip and the GPS fix time
(seconds outdoors, longer indoors), which dominate the attendee's waiting time.

**Limitation.** The evaluation uses synthetic coordinates submitted to the real server. It verifies that the server
applies its rules exactly; it does not measure real-world GPS error. Field tests at the venue with several phone
models (§8.4) are required to tune the accuracy limit and estimate real false rejections indoors.

## 6.10 System Usability Scale results

**Pending — not yet conducted.** The standard 10-item SUS questionnaire [4], consent form, task script and scoring script
are in [`docs/evaluation/uat`](../evaluation/uat/README.md). After at least five sessions, run
`node docs/evaluation/uat/score_uat.mjs docs/evaluation/uat/responses.csv` and insert the generated table: number of
respondents, individual and mean SUS (0–100), Sauro–Lewis grade [6], Bangor acceptability and adjective rating [5], [17] and a feedback summary.

## 6.11 ISO/IEC 25010 evaluation

**Pending — not yet conducted.** The questionnaire has 17 five-point items: functional suitability (4), performance
efficiency (3), usability (4), reliability (3) and security (3) [7]. The scoring script reports the mean and standard
deviation per characteristic with the verbal interpretation (4.21–5.00 strongly agree, 3.41–4.20 agree, 2.61–3.40
neutral, 1.81–2.60 disagree, 1.00–1.80 strongly disagree).

## 6.12 User acceptance testing

**Pending.** Plan: at least five target users (attendees and organizers), informed consent signed, anonymous codes R1…Rn,
tasks A1–A8 (attendee) and O1–O8 (organizer) from the UAT script on the deployed system with the APK on Android phones,
followed by SUS and ISO/IEC 25010 questionnaires. Task success, time and observed difficulties are recorded per task.
No respondent data exists yet, and none has been invented.
