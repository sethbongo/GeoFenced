# Chapter 4 — System Design

Diagram sources (Mermaid) are in [`docs/diagrams/README.md`](../diagrams/README.md); the figures referenced below are
rendered from them.

## 4.1 System architecture

GeoAttend follows a client–server architecture with two independent clients and one API:

```
React web console ─┐
                   ├─► Caddy reverse proxy ─► Express REST API (/api/v1) ─► PostgreSQL
Flutter mobile app ┘          └─► static web files
```

- The **API is the only component that touches PostgreSQL**. The database runs on an internal Docker network with no
  published port.
- Both clients use the **same endpoints, authentication and business rules**. The web console and API share an origin
  (Caddy routes `/api/*` to the API), so the browser's refresh cookie works without cross-site exceptions.
- **All verification logic runs on the server.** The mobile app only collects measurements (QR text, latitude,
  longitude, accuracy, timestamp, mock flag).

See *Figure 1 — System architecture* (diagram 1).

## 4.2 Use case diagram

*Figure 2* (diagram 2) shows the three actors and 15 use cases. "Scan QR and submit GPS check-in" always includes
"Server verifies QR + GPS + geofence".

## 4.3 Database ERD

*Figure 3* (diagram 3) shows the nine tables. Design choices:

- UUID primary keys (not guessable, safe to expose in URLs).
- All timestamps are `timestamptz` in UTC.
- Enumerations (`Role`, `EventStatus`, `VerificationMethod`, `RejectionReason`, …) are PostgreSQL enums, so invalid values
  cannot be stored.
- `attendance_records` holds only accepted (or later overridden) attendance, with `UNIQUE(event_id, attendee_id)`.
  `attendance_attempts` holds every submission, so rejected and duplicate attempts are measurable without polluting
  attendance.
- Foreign keys from history tables use `ON DELETE RESTRICT`; events are soft-deleted (`deleted_at`) and users are
  deactivated, never removed.
- Indexes support the common queries: events by organizer and by status/start time, attempts by event/time and by
  result/reason, audit logs by time and by entity.

## 4.4 Data dictionary

### users

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | uuid | PK | Identifier |
| full_name | varchar(120) | not null | Display name |
| email | varchar(254) | unique, not null | Login, stored lower-case |
| student_number | varchar(40) | unique, nullable | Optional student ID |
| password_hash | text | not null | Argon2id hash (m = 19 MiB, t = 2, p = 1) |
| role | enum Role | not null, default ATTENDEE | ADMIN, ORGANIZER, ATTENDEE |
| account_status | enum | not null, default ACTIVE | ACTIVE, INACTIVE |
| privacy_consent_at | timestamptz | nullable | When the privacy notice was accepted |
| last_login_at, created_at, updated_at | timestamptz | | Audit timestamps |

### events

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | uuid | PK | |
| title | varchar(150) | not null | |
| description | text | not null | |
| category | varchar(60) | not null | One of the fixed categories |
| start_time, end_time | timestamptz | not null | Event schedule ("event date" is the Manila date of start_time) |
| attendance_start, attendance_end | timestamptz | not null | Check-in window, within [start − 2 h, end + 2 h] |
| venue_name, venue_address | varchar | not null | |
| poster_url | varchar(500) | nullable | Optional http(s) image link |
| expected_attendees | int | nullable | Denominator for attendance percentage |
| qr_ttl_seconds | int | not null, default 30 | 10–300 |
| organizer_id | uuid | FK users, RESTRICT | Owner |
| status | enum EventStatus | not null, default DRAFT | |
| deleted_at | timestamptz | nullable | Soft delete |

### geofences

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | uuid | PK | |
| event_id | uuid | FK events, unique | One boundary per event |
| boundary_type | varchar(20) | default POLYGON | |
| geojson_coordinates | jsonb | not null | GeoJSON Polygon, closed ring of [lng, lat] |
| gps_accuracy_limit | int | default 30 | Meters |
| area_square_meters | float | not null | Computed by Turf.js |
| updated_by_id | uuid | FK users | Last editor |

### qr_tokens

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | uuid | PK | |
| event_id | uuid | FK events | |
| token_hash | char(64) | unique | SHA-256 of the raw token (raw token never stored) |
| expires_at | timestamptz | not null | ≤ attendance_end |
| revoked_at | timestamptz | nullable | |
| created_by_id | uuid | FK users | |

### attendance_records

| Column | Type | Description |
|---|---|---|
| id | uuid PK | Attendance ID |
| event_id, attendee_id | uuid FK (RESTRICT), unique together | One record per attendee per event |
| check_in_time | timestamptz | Server time of acceptance (attendance date = Manila date of this value) |
| verification_method | enum | GPS_VERIFIED or MANUAL_OVERRIDE |
| verification_status | enum | PRESENT or REVOKED |
| qr_token_id | uuid FK | Token used (null for manual) |
| latitude_at_checkin, longitude_at_checkin, gps_accuracy | float | Measurements (coordinates purged after retention period) |
| location_timestamp | timestamptz | Time the phone took the reading |
| geofence_result | enum | INSIDE, OUTSIDE, NOT_CHECKED |
| mock_location | bool | Risk flag reported by the platform |
| source | enum | MOBILE_APP or WEB_MANUAL |
| override_reason, overridden_by_id, overridden_at | | Who changed it, when and why |

### attendance_attempts

Every submission: event (nullable for unparseable QR), attendee, token, measurements, `verification_result`
(ACCEPTED/REJECTED), `rejection_reason` (13 values), `geofence_result`, `response_time_ms` (server processing time).

### audit_logs, refresh_tokens, system_settings

`audit_logs`: actor, action (e.g. `EVENT_PUBLISHED`), entity type and id, description, JSON metadata, time.
`refresh_tokens`: SHA-256 of each refresh token, expiry, revocation time. `system_settings`: single row of verification
parameters and the retention period.

## 4.5 API architecture

- Versioned base path `/api/v1`, plural lower-case resources (`/events`, `/attendance`, `/audit-logs`, `/qr-tokens`).
- JSON in and out (CSV for exports). Success: `{ "data": … }` plus `meta` for paginated lists
  (`page`, `pageSize`, `total`, `totalPages`).
- Errors always use `{ "error": { "code", "message", "details"? } }` with 400 (bad query/JSON), 401, 403, 404, 409
  (conflicts, duplicates), 413, 422 (body validation and location rejections), 429 and 500.
- Every list endpoint supports pagination; most support search, filters and sorting.
- 41 operations, all documented in OpenAPI 3.0.3, served at `/api/docs`, and exported to `docs/03-api/openapi.yaml`.
  A test fails if a route is missing from the spec, if the spec lists a route Express does not serve, or if the two
  copies differ.
- Layering: `routes → services/logic → Prisma`. Pure, unit-tested logic lives in `geofence.logic.ts`, `qr.logic.ts`,
  `event-status.service.ts`, `utils/csv.ts` and `utils/time.ts`.

## 4.6 Authentication design

*Figure 5* (diagram 5). Login verifies the Argon2id hash (a dummy hash is verified for unknown emails so response time does
not reveal which accounts exist). The server returns a 15-minute HS256 JWT (`sub`, `role`, issuer and audience
checked) and a 384-bit refresh token. Web clients receive the refresh token only as an `HttpOnly; SameSite=Strict`
cookie scoped to `/api/v1/auth`; the mobile app sends `X-Client-Type: mobile` and receives it in the body, then stores it
in Android Keystore-backed secure storage. Refresh rotates the token; presenting an already-rotated token revokes every
session of that user (theft detection). Each authenticated request reloads the user, so deactivation and role changes
apply immediately. Password changes, role/status changes and deactivation revoke all sessions.

## 4.7 Geofence verification design

1. **Storage.** One GeoJSON Polygon per event, `[longitude, latitude]` order, closed ring, single outer ring.
2. **Validation on save.** Type, ring structure, coordinate ranges, ≥ 3 distinct points, ≤ 500 vertices, no
   self-intersection (`@turf/kinks`), area 10 m²–25 km² (`@turf/area`). Open rings are closed automatically.
3. **Accuracy limit.** Per event (default 30 m, configurable 5–200 m). Readings with a larger accuracy radius are rejected
   (`LOW_GPS_ACCURACY`), because the true position could be well outside the venue.
4. **Freshness.** The reading must be at most `maxLocationAgeSeconds` old (default 120 s) and at most
   `maxClockSkewSeconds` (60 s) in the future (`STALE_LOCATION`).
5. **Mock locations.** If the platform reports a mock location, the check-in is rejected (`MOCK_LOCATION_DETECTED`) unless
   the administrator disables that policy, in which case it is accepted but flagged.
6. **Point-in-polygon.** `@turf/boolean-point-in-polygon` with `ignoreBoundary: false`. **Boundary rule:** a point exactly
   on an edge or vertex counts as inside. The GPS reading is converted to GeoJSON order in exactly one function
   (`isPointInGeofence`), and a test fails if latitude and longitude are swapped.
7. **Point rule.** The decision uses the reported point, not the accuracy circle; a point 10 m outside with a 20 m
   accuracy radius is rejected (documented and tested as evaluation case G22).

## 4.8 QR code verification design

- **Generation.** `crypto.randomBytes(32)` → base64url (43 characters). Only `SHA-256(token)` is stored (unique index).
- **Payload.** `GEOATTEND:1:<event UUID>:<token>`: no personal data, credentials or permanent tokens.
- **Lifetime.** `qr_ttl_seconds` (default 30) and never past `attendance_end`. Tokens are issued only while the event is
  PUBLISHED/ACTIVE, the window is open and a geofence exists.
- **Display.** The live page fetches a new token two seconds before expiry, computes the countdown from the server clock
  (`serverTime` in the response) and stops when the server refuses to issue more.
- **Multi-use.** A valid token can be used by any number of attendees until it expires; uniqueness is enforced on the
  attendance record, not on the token.
- **Rejections.** Unknown token or tampered event ID → `INVALID_QR`; token for a different event than the one selected →
  `QR_EVENT_MISMATCH`; `QR_REVOKED`; `QR_EXPIRED`.

## 4.9 Attendance workflow

*Figure 4* (diagram 4). The server checks, in order: QR format → token lookup → token/event association → selected event
→ revocation → expiry → event status → attendance window → geofence configured → existing record → location validity →
accuracy → freshness → mock flag → point in polygon. On success it inserts the record and the accepted attempt in one
transaction. A concurrent duplicate fails the unique constraint (Prisma error P2002), which is converted into a
`DUPLICATE_ATTENDANCE` rejection. Every rejection is stored as an attempt with its reason.

## 4.10 Privacy design (RA 10173)

| Principle | Implementation |
|---|---|
| Consent and transparency | Registration requires accepting the privacy notice; consent time stored; notice available in Settings |
| Purpose limitation | Location used only to verify presence inside the venue |
| Proportionality | One reading per check-in; no background location permission requested; only foreground permission in the manifest |
| Access control | Coordinates visible only to the event's organizer and administrators; attendees see only their own records |
| Minimisation in reports | CSV exports and the event report exclude coordinates |
| Retention | Coordinates older than the retention period (default 1,095 days) are erased daily; outcomes kept |
| Security | Encryption in transit when deployed with HTTPS; hashed passwords and tokens; audit logging |

## 4.11 Deployment architecture

*Figure 7* (diagram 7). Docker Compose services: `db` (PostgreSQL 17, named volume `geoattend_pgdata`, internal network),
`api` (Node.js image, runs `prisma migrate deploy` on start), `web` (Caddy serving the Vite build with security headers
and CSP), `proxy` (Caddy, the only published port, optional automatic HTTPS) and an optional `tunnel` (Cloudflare Tunnel)
profile.

## 4.12 UI wireframes

Final screens are shown in the User Manual. The layout grid used:

```
Web console (≥ 1024 px)                     Mobile app
┌──────────┬───────────────────────────┐    ┌───────────────────┐
│ GeoAttend│ top bar: name · log out   │    │ App bar (navy)    │
│          ├───────────────────────────┤    ├───────────────────┤
│ Dashboard│ Page title + actions      │    │ Check-in open now │
│ Events   │ ┌─────┬─────┬─────┬─────┐ │    │ ┌───────────────┐ │
│ Attend.  │ │stat │stat │stat │stat │ │    │ │ Event card    │ │
│ Reports  │ └─────┴─────┴─────┴─────┘ │    │ │ [Scan QR]     │ │
│ Users*   │ ┌───────────────┬───────┐ │    │ └───────────────┘ │
│ Audit*   │ │ main panel    │ side  │ │    │ Upcoming          │
│ Settings*│ │ (table / map) │ panel │ │    │ ┌───────────────┐ │
│          │ └───────────────┴───────┘ │    │ │ Event card    │ │
└──────────┴───────────────────────────┘    ├───────────────────┤
 * administrators only; below 1024 px the    │ Events·History·Me │
   sidebar becomes a drawer                  └───────────────────┘
```

## 4.13 Sequence diagrams

- Check-in: diagram 4.
- Authentication and refresh: diagram 5.
- Event status lifecycle (state diagram): diagram 6.
- CI/CD and deployment: diagram 7.
