# Chapter 3 — Requirements Specification

## 3.1 Target users

| User group | Description | Main client |
|---|---|---|
| System administrators | Staff of the office that owns attendance policy (e.g. student affairs or IT) | Web console |
| Event organizers | Faculty, staff and student-organization officers who run events | Web console |
| Attendees / students | People attending events | Android app |

## 3.2 User roles

- **ADMIN** — manages accounts, roles, settings; sees every event, record, report and the audit log.
- **ORGANIZER** — manages only the events they own: details, schedule, geofence, QR display, attendance, overrides, reports.
- **ATTENDEE** — registers, views published events, checks in with QR + GPS, views own history and profile.

Roles are stored in `users.role` and enforced by the API on every request (`authorize()` middleware and ownership checks in
`event-access.service.ts`). Hiding a button in a client is never the only control.

## 3.3 Functional requirements

| ID | Requirement |
|---|---|
| FR-01 | Attendees can register with full name, email, password and optional student number, after accepting the privacy notice. |
| FR-02 | All users can log in, refresh their session and log out; inactive accounts cannot sign in or use existing tokens. |
| FR-03 | Administrators can create, view, edit, activate/deactivate users and assign roles; deletion deactivates. |
| FR-04 | Organizers and administrators can create events with title, description, category, date, start/end, attendance window, venue name and address, optional poster URL, expected attendees and QR validity. |
| FR-05 | Events have statuses DRAFT, PUBLISHED, ACTIVE, COMPLETED, CANCELLED with validated transitions; PUBLISHED→ACTIVE→COMPLETED also follows the schedule automatically. |
| FR-06 | Events can be searched, filtered (status, category, date range, organizer), sorted and paginated. |
| FR-07 | Only draft or cancelled events without attendance can be deleted, and deletion is soft. |
| FR-08 | Organizers can search a place or use their location, draw, edit, and delete a polygon venue boundary on an OpenStreetMap map and set a GPS accuracy limit. |
| FR-09 | The server validates geofences (GeoJSON Polygon, one ring, ≥ 3 distinct points, valid ranges, no self-intersection, 10 m²–25 km²). |
| FR-10 | Publishing requires a saved geofence; the organizer previews the boundary before publishing. |
| FR-11 | Organizers can display a live QR code that refreshes automatically before expiry with a visible countdown; tokens are only issued while attendance is open and never outlive the window. |
| FR-12 | Organizers can revoke all active QR codes of an event. |
| FR-13 | Attendees can view published events, event details and the venue map in the app. |
| FR-14 | The app requests camera permission, scans the QR code and validates its format before submitting. |
| FR-15 | The app requests location permission, detects disabled location services, takes one GPS reading and lets the attendee retry. |
| FR-16 | The server accepts attendance only when the token exists, matches the event, is not revoked or expired, the event is accepting attendance, the location is valid, accurate, fresh, not mocked (by policy) and inside the polygon, and no record exists yet. |
| FR-17 | Every check-in attempt, accepted or rejected, is stored with its reason, location measurements and processing time. |
| FR-18 | The app shows a clear accepted or rejected result based only on the server's response. |
| FR-19 | Attendees can view their attendance history and record details. |
| FR-20 | Organizers and administrators can list, search and filter attendance records and attempts, and view record details with a map. |
| FR-21 | Organizers can record attendance manually or revoke/restore it, always with a reason; the method stays MANUAL_OVERRIDE or the original GPS_VERIFIED. |
| FR-22 | Dashboard and reports show totals, GPS vs manual, accepted vs rejected, duplicates, attendance percentage, by event and by date. |
| FR-23 | Attendance and attempt data can be exported to CSV with correct headers, Asia/Manila times, escaping and formula-injection protection, respecting permissions. |
| FR-24 | Important actions (logins, account changes, event changes, geofence changes, overrides, exports, settings) are written to an audit log that administrators can search. |
| FR-25 | Administrators can manage system settings (default QR validity, default accuracy limit, location age, clock skew, mock-location policy, retention period). |
| FR-26 | The API exposes `/api/health` (status, version, commit SHA, database) and `/api/docs` (OpenAPI 3). |

## 3.4 Non-functional requirements

| ID | Category | Requirement | How it is met |
|---|---|---|---|
| NFR-01 | Security | Passwords hashed with Argon2id; JWT access tokens expire in 15 min; refresh tokens rotated and stored hashed. | `auth.service.ts` |
| NFR-02 | Security | Server-side RBAC and ownership checks on every protected endpoint. | `middleware/auth.ts`, `event-access.service.ts`; authorization tests |
| NFR-03 | Security | Helmet headers, CORS restricted to configured origins, login and check-in rate limits, request size limit. | `app.ts`; CORS, 429 and 413 tests |
| NFR-04 | Security | No stack traces or secrets in responses; secrets only in environment files. | `error-handler.ts`; failure tests; `.env.example` |
| NFR-05 | Integrity | One attendance record per attendee per event, also under concurrent requests. | DB unique constraint; concurrency test |
| NFR-06 | Integrity | Historical data cannot be deleted accidentally. | `ON DELETE RESTRICT`, soft deletes, deactivation instead of deletion |
| NFR-07 | Performance | Check-in verification completes in well under one second on the reference deployment. | Measured mean 22 ms round trip (Ch. 6) |
| NFR-08 | Usability | Responsive web console (360 px to desktop); large touch targets in the app; clear error messages; keyboard access, labels, focus outlines. | Tailwind layouts, Material 3 |
| NFR-09 | Privacy | RA 10173 compliance: consent, purpose notice, one-shot location, restricted access, retention purge, no coordinates in exports. | Ch. 4.10 |
| NFR-10 | Maintainability | TypeScript, layered modules, OpenAPI kept identical to the served spec, ≥ 60% backend coverage. | Route-drift test; coverage threshold in CI |
| NFR-11 | Portability | One-command deployment with Docker Compose; only the proxy publishes a port. | `compose.yaml` |
| NFR-12 | Time | Store UTC; display Asia/Manila in all interfaces and exports. | `timestamptz`; format utilities |

## 3.5 User stories and acceptance criteria

| ID | User story | Acceptance criteria |
|---|---|---|
| US-01 | As an attendee, I want to register in the app so that I can check in to events. | Registration requires consent; duplicate emails are refused; I land on the Events list. |
| US-02 | As an organizer, I want to create an event with an attendance window so that check-in is only possible at the right time. | Invalid schedules are rejected with field messages; the event starts as DRAFT. |
| US-03 | As an organizer, I want to draw the venue on a map so that only people inside can check in. | Polygon with ≥ 3 points saves; invalid shapes are refused; the saved boundary reappears when I reopen the event. |
| US-04 | As an organizer, I want a QR code that changes automatically so that shared screenshots stop working. | A new code appears before the old one expires; the countdown follows server time; an expired code is rejected with QR_EXPIRED. |
| US-05 | As an attendee, I want to scan and check in quickly so that I don't queue. | From the event screen: scan → location → result in a few seconds; success is shown only after the server confirms. |
| US-06 | As an attendee outside the venue, I want to know why I was rejected so that I can fix it. | The result screen shows "Your current location is outside the event venue" and a tip. |
| US-07 | As an organizer, I want to see check-ins live and every rejected attempt so that I can handle problems at the door. | Live list updates within seconds; attempts tab shows reasons. |
| US-08 | As an organizer, I want to record attendance for someone whose phone failed so that they are not penalised. | Manual entry requires a reason, is labelled Manual override, and appears in the audit log. |
| US-09 | As an administrator, I want to export attendance so that offices can use it. | CSV opens correctly in a spreadsheet with Manila times; formula-like names are neutralised; organizers can only export their events. |
| US-10 | As an administrator, I want an audit trail so that changes can be reviewed. | Account, event, override and export actions are listed with actor and time and can be filtered. |

## 3.6 Permissions matrix

| Capability | Admin | Organizer | Attendee |
|---|---|---|---|
| Register (self) | — | — | ✔ |
| Log in / out, own profile, change password | ✔ | ✔ | ✔ |
| Manage users and roles | ✔ | ✖ | ✖ |
| Manage system settings, run retention | ✔ | read only | ✖ |
| View audit logs | ✔ | ✖ | ✖ |
| Create events | ✔ (for any organizer) | ✔ (own) | ✖ |
| Edit / publish / cancel / delete events | ✔ all | ✔ own | ✖ |
| View events | all | own | published, not ended |
| Configure geofence | ✔ all | ✔ own | view only (published events) |
| Generate / revoke QR codes | ✔ all | ✔ own | ✖ |
| Check in | ✖ | ✖ | ✔ |
| View attendance records and attempts | all | own events | own records only |
| Manual add / override attendance | ✔ all | ✔ own events | ✖ |
| Reports and CSV export | system-wide | own events | ✖ |

## 3.7 Requirements traceability matrix

| Req. | Implementation | Endpoint(s) | Screen(s) | Automated test(s) |
|---|---|---|---|---|
| FR-01 | `modules/auth` | POST /auth/register | Mobile Registration | `auth.test.ts` register tests |
| FR-02 | `modules/auth`, `middleware/auth.ts` | /auth/login, /refresh, /logout, /me | Web Login, Mobile Login | `auth.test.ts`; web `pages.test.tsx` Login; Flutter `screens_test.dart` Login, `api_client_test.dart` refresh |
| FR-03 | `modules/users` | /users, /users/{id} | Web Users | `users.test.ts`; E2E admin test |
| FR-04 | `modules/events` | POST/PATCH /events | Web Create/Edit Event | `events.test.ts`; web create/edit tests; E2E |
| FR-05 | `event-status.service.ts`, events routes | PATCH /events/{id}/status | Web Event Details | `events.test.ts` status; `utils.test.ts` lifecycle |
| FR-06 | events routes | GET /events | Web Events | `events.test.ts` list; web Events test |
| FR-07 | events routes | DELETE /events/{id} | Web Event Details | `events.test.ts` delete |
| FR-08 | `features/map/maps.tsx`, `GeofencePage` | PUT/DELETE /events/{id}/geofence | Web Geofence Configuration | web Geofence tests; E2E draws on the real map |
| FR-09 | `geofence.logic.ts` | PUT /events/{id}/geofence | — | `geofence.logic.test.ts`; `geofence-qr.test.ts` |
| FR-10 | events status route | PATCH /events/{id}/status | Event Details publish dialog | `events.test.ts` GEOFENCE_REQUIRED; E2E preview |
| FR-11 | `qr-tokens.routes.ts`, `LiveQrPage` | POST /events/{id}/qr-tokens, GET …/current | Web Live QR | `geofence-qr.test.ts`; web Live QR tests; E2E |
| FR-12 | qr-tokens routes | POST …/qr-tokens/revoke | Web Live QR | `geofence-qr.test.ts` revoke |
| FR-13 | events routes, Flutter home/details | GET /events, /events/{id}, …/geofence | Mobile Home, Event Details | `events.test.ts` attendee scope; Flutter listing/details tests |
| FR-14 | `scanner_screen.dart`, `qr_parser.dart` | — | Mobile QR Scanner | Flutter camera-permission and QR tests; `qr_parser_test.dart` |
| FR-15 | `verification_screen.dart`, `location_service.dart` | — | Mobile GPS Verification | Flutter location permission / GPS error tests |
| FR-16 | `check-in.service.ts` | POST /attendance/check-in | Mobile Verification → Result | `check-in.test.ts` (34 tests); evaluation harness (49 cases) |
| FR-17 | `check-in.service.ts` | GET /attendance/attempts | Web Attendance (attempts tab) | `check-in.test.ts`; `attendance-reports.test.ts` |
| FR-18 | `result_screen.dart` | — | Mobile Attendance Result | Flutter success / rejection / network tests |
| FR-19 | attendance routes, `history_screen.dart` | GET /attendance/me, /attendance/{id} | Mobile History | `attendance-reports.test.ts`; Flutter history test |
| FR-20 | attendance routes | GET /attendance, /attendance/{id} | Web Attendance, Attendance Details | `attendance-reports.test.ts`; web attendance tests; E2E |
| FR-21 | attendance routes | POST /attendance/manual, PATCH …/manual-override | Web Attendance, Attendance Details | `attendance-reports.test.ts` override/manual; web manual test |
| FR-22 | `reports.routes.ts` | GET /reports/attendance-summary, /event-attendance | Web Dashboard, Reports | `attendance-reports.test.ts`; web dashboard test |
| FR-23 | `utils/csv.ts`, reports routes | GET /reports/attendance-export | Web Attendance, Reports | `utils.test.ts` CSV; export tests (API, web, E2E download) |
| FR-24 | `audit.service.ts`, audit routes | GET /audit-logs | Web Audit Logs | `attendance-reports.test.ts` audit; E2E admin |
| FR-25 | settings routes, `retention.service.ts` | GET/PATCH /settings, POST /settings/retention/run | Web System Settings | `attendance-reports.test.ts` settings/retention |
| FR-26 | `app.ts`, `docs/openapi.yaml` | /api/health, /api/docs | — | `openapi-and-failures.test.ts`; E2E docs/health; deploy script SHA check |

The full, continuously updated checklist (including deployment and documentation items and their status) is in
[`REQUIREMENTS_CHECKLIST.md`](../../REQUIREMENTS_CHECKLIST.md).
