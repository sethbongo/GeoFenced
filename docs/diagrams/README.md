# GeoAttend diagrams

All diagrams are Mermaid source (rendered by GitHub, VS Code and most Markdown viewers). They describe the system as built.

## 1. System architecture

```mermaid
flowchart LR
  subgraph Clients
    W["React web console<br/>(admins, organizers)"]
    M["Flutter mobile app<br/>(attendees)"]
  end
  subgraph Host["Docker Compose host"]
    P["Caddy reverse proxy<br/>(only published port)"]
    WEB["web: Caddy static files<br/>(Vite build)"]
    API["api: Node.js 24 + Express 5<br/>Prisma 7, Turf.js, Argon2, JWT"]
    DB[("db: PostgreSQL 17<br/>named volume geoattend_pgdata")]
  end
  OSM["OpenStreetMap tiles<br/>Nominatim search"]
  W -- "HTTPS / HTTP (same origin)" --> P
  M -- "REST /api/v1 (Bearer JWT)" --> P
  P -- "/api/*" --> API
  P -- "everything else" --> WEB
  API -- "SQL (internal network only)" --> DB
  W -. "map tiles, place search" .-> OSM
  M -. "map tiles" .-> OSM
```

## 2. Use cases

```mermaid
flowchart LR
  Admin(["System administrator"])
  Org(["Event organizer"])
  Att(["Attendee / student"])
  subgraph GeoAttend
    UC1([Log in / log out])
    UC2([Manage user accounts and roles])
    UC3([Manage system settings and retention])
    UC4([View audit logs])
    UC5([Create, edit, publish, cancel events])
    UC6([Draw venue geofence on map])
    UC7([Display live time-bound QR])
    UC8([Monitor attendance and attempts])
    UC9([Manual attendance override with reason])
    UC10([Reports and CSV export])
    UC11([Register account with privacy consent])
    UC12([Browse events and venue map])
    UC13([Scan QR and submit GPS check-in])
    UC14([View attendance history])
    UC15([Server verifies QR + GPS + geofence])
  end
  Admin --- UC1 & UC2 & UC3 & UC4 & UC5 & UC8 & UC10
  Org --- UC1 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10
  Att --- UC1 & UC11 & UC12 & UC13 & UC14
  UC13 -. includes .-> UC15
```

## 3. Entity-relationship diagram

```mermaid
erDiagram
  users ||--o{ refresh_tokens : "has sessions"
  users ||--o{ events : organizes
  users ||--o{ attendance_records : attends
  users ||--o{ attendance_attempts : submits
  users ||--o{ audit_logs : performs
  users ||--o{ qr_tokens : issues
  events ||--o| geofences : "has boundary"
  events ||--o{ qr_tokens : "has tokens"
  events ||--o{ attendance_records : records
  events ||--o{ attendance_attempts : "receives attempts"
  qr_tokens ||--o{ attendance_records : "used by"
  qr_tokens ||--o{ attendance_attempts : "used by"

  users {
    uuid id PK
    varchar full_name
    varchar email UK
    varchar student_number UK "nullable"
    text password_hash "Argon2id"
    enum role "ADMIN|ORGANIZER|ATTENDEE"
    enum account_status "ACTIVE|INACTIVE"
    timestamptz privacy_consent_at
    timestamptz last_login_at
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    char64 token_hash UK "SHA-256"
    timestamptz expires_at
    timestamptz revoked_at
  }
  events {
    uuid id PK
    varchar title
    text description
    varchar category
    timestamptz start_time
    timestamptz end_time
    timestamptz attendance_start
    timestamptz attendance_end
    varchar venue_name
    varchar venue_address
    int expected_attendees
    int qr_ttl_seconds "10-300, default 30"
    uuid organizer_id FK
    enum status "DRAFT..CANCELLED"
    timestamptz deleted_at "soft delete"
  }
  geofences {
    uuid id PK
    uuid event_id FK,UK
    varchar boundary_type "POLYGON"
    jsonb geojson_coordinates "[lng,lat]"
    int gps_accuracy_limit "m, default 30"
    float area_square_meters
  }
  qr_tokens {
    uuid id PK
    uuid event_id FK
    char64 token_hash UK "SHA-256"
    timestamptz expires_at
    timestamptz revoked_at
  }
  attendance_records {
    uuid id PK
    uuid event_id FK
    uuid attendee_id FK
    timestamptz check_in_time
    enum verification_method "GPS_VERIFIED|MANUAL_OVERRIDE"
    enum verification_status "PRESENT|REVOKED"
    uuid qr_token_id FK
    float latitude_at_checkin
    float longitude_at_checkin
    float gps_accuracy
    enum geofence_result "INSIDE|OUTSIDE|NOT_CHECKED"
    enum source "MOBILE_APP|WEB_MANUAL"
    varchar override_reason
    uuid overridden_by_id FK
  }
  attendance_attempts {
    uuid id PK
    uuid event_id FK "nullable"
    uuid attendee_id FK
    uuid qr_token_id FK
    timestamptz attempted_at
    float latitude
    float longitude
    float gps_accuracy
    enum verification_result "ACCEPTED|REJECTED"
    enum rejection_reason
    int response_time_ms
  }
  audit_logs {
    uuid id PK
    uuid user_id FK
    varchar action
    varchar entity_type
    varchar entity_id
    varchar description
    jsonb metadata
  }
  system_settings {
    int id PK "always 1"
    int default_qr_ttl_seconds
    int default_gps_accuracy_limit
    int max_location_age_seconds
    int max_clock_skew_seconds
    bool reject_mock_locations
    int attendance_retention_days
  }
```

Key constraints: `UNIQUE(attendance_records.event_id, attendee_id)` (one record per attendee per event, enforced under
concurrency); `UNIQUE(qr_tokens.token_hash)`; `UNIQUE(geofences.event_id)`; foreign keys from attendance to events/users
use `ON DELETE RESTRICT` so history cannot be deleted accidentally.

## 4. Check-in sequence

```mermaid
sequenceDiagram
  actor A as Attendee
  participant App as Flutter app
  participant GPS as Device GPS (Geolocator)
  participant API as Express API
  participant DB as PostgreSQL
  actor O as Organizer screen
  O->>API: POST /events/{id}/qr-tokens (every ~28 s)
  API->>DB: INSERT qr_tokens(token_hash = SHA-256(token), expires_at)
  API-->>O: qrData GEOATTEND:1:{eventId}:{token}
  A->>App: Open event, tap "Scan QR"
  App->>App: Camera permission, scan, validate format
  App->>GPS: One-shot reading (permission + services checked)
  GPS-->>App: lat, lng, accuracy, timestamp, isMocked
  App->>API: POST /attendance/check-in (Bearer JWT, measurements only)
  API->>DB: SELECT token by hash (+ event, geofence)
  API->>API: token/event/revoked/expired, status & window,<br/>duplicate, location validity, accuracy, freshness, mock,<br/>Turf point-in-polygon
  alt every check passes
    API->>DB: BEGIN, INSERT attendance_records, INSERT attempt(ACCEPTED), COMMIT
    API-->>App: 201 ACCEPTED (event, attendee, time, method)
    App-->>A: "Attendance successful"
  else any check fails (or unique violation)
    API->>DB: INSERT attempt(REJECTED, reason)
    API-->>App: 4xx {error: {code: REASON, message}}
    App-->>A: Reason and what to do next
  end
```

## 5. Authentication and token refresh

```mermaid
sequenceDiagram
  participant C as Client (web or mobile)
  participant API
  participant DB
  C->>API: POST /auth/login {email, password}
  API->>DB: find user, argon2.verify
  API->>DB: INSERT refresh_tokens(token_hash)
  API-->>C: accessToken (JWT, 15 min) + refresh token<br/>(web: httpOnly SameSite=Strict cookie, mobile: body → secure storage)
  C->>API: request with Authorization: Bearer
  API->>DB: reload user (inactive → 403)
  Note over C,API: access token expires
  C->>API: POST /auth/refresh (cookie or body)
  API->>DB: revoke old token, insert new (rotation)
  API-->>C: new tokens
  Note over API: reuse of a revoked refresh token revokes all sessions of the user
```

## 6. Event status lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PUBLISHED: publish (requires geofence, window not over)
  DRAFT --> CANCELLED: cancel (reason)
  PUBLISHED --> DRAFT: unpublish (no attendance yet)
  PUBLISHED --> ACTIVE: schedule start or "Start now"
  PUBLISHED --> CANCELLED: cancel (reason)
  ACTIVE --> COMPLETED: schedule end or "Mark completed"
  ACTIVE --> CANCELLED: cancel (reason)
  COMPLETED --> [*]
  CANCELLED --> [*]
```

## 7. Deployment and CI/CD

```mermaid
flowchart TB
  Dev["Feature branch"] -->|pull request| GH["GitHub"]
  GH -->|PR checks on ubuntu-latest| CI["backend · frontend · mobile · e2e jobs"]
  CI -->|required checks pass + review| Main["merge to main"]
  Main -->|push event| Runner["self-hosted Linux runner<br/>labels: self-hosted, linux, geoattend-prod"]
  Runner --> Deploy["scripts/deploy.sh<br/>build → up -d → migrate deploy → health + SHA check"]
  Deploy --> Stack["Docker Compose stack"]
  Stack --> Health["GET /api/health<br/>commitSha == github.sha"]
  CI -->|artifact| APK["geoattend-debug-apk"]
```
