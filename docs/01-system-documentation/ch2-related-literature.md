# Chapter 2 — Review of Related Literature and Systems

Only sources that the team located and verified are cited; bracketed numbers refer to the [reference list](references.md).

## 2.1 Related studies

**QR code attendance.** Masalha and Hirzallah [1] proposed a student attendance system in which the instructor's server
module generates an encrypted QR code displayed at the start of a lecture, and students scan it with a mobile module that
also sends identity and location information to the server. They report that it reduced the time spent on attendance
by about 90 percent compared with manual roll calls. Their design already recognises the two weaknesses GeoAttend
targets: a QR code alone can be forwarded, so the server must add other evidence of presence.

**Geofencing attendance.** Che Fauzi et al. [2] built TECH-CLASS, a geofencing-driven attendance system for a Malaysian
university campus using Android, Google's Geofencing API and Firebase. Students inside a classroom geofence are detected
and their attendance is marked automatically. The authors report functional testing and a System Usability Scale
evaluation with 50 students, and they name indoor positioning precision as a limitation. Their geofence decision is made
on the device through a platform API; GeoAttend instead makes the decision on the server, so a modified client cannot
simply report "inside".

**Smartphone GPS accuracy.** Zandbergen and Barbeau [3] compared position fixes from high-sensitivity GPS-enabled phones
with surveyed coordinates in static outdoor, static indoor and dynamic outdoor tests. Fix availability was close to
100 percent even indoors, but horizontal errors were larger indoors than outdoors, and the accuracy figure the phone
reports correlated poorly with the observed error. This finding directly informs two GeoAttend design decisions:
an accuracy threshold is necessary but not sufficient, and the threshold should be validated at the real venue
(§4.7, §7.10).

## 2.2 Similar attendance systems

| System type | Typical mechanism | Strengths | Weaknesses |
|---|---|---|---|
| Paper sign-in sheet | Signature on a printed list | No technology needed | Proxy signing, slow, manual encoding, illegible entries |
| Static QR code | One printed or projected code per event, often linking to a form | Fast, cheap | Code can be photographed and shared; no presence check; duplicates |
| Online form with location field | Form records browser location | Easy to deploy | Location supplied and judged by the client; often optional; no expiry |
| RFID / ID card tap | Card reader at the entrance | Fast, hardware-verified card | Cards can be lent; reader hardware cost; queues at entrances |
| Biometric terminal | Fingerprint or face at a kiosk | Strong identity | Expensive, privacy-sensitive, queues |
| Device-side geofence app (e.g. [2]) | Phone decides it is inside a geofence | Hands-free | Decision made on a device that can be modified |
| **GeoAttend** | Time-bound QR + one-shot GPS reading, verified by the server against a drawn polygon | No extra hardware; screenshots expire; server decides; duplicates impossible by constraint; full audit trail | GPS spoofing on compromised phones remains possible; indoor GPS accuracy |

## 2.3 QR code verification

QR codes are standardised in ISO/IEC 18004 [8]. A QR code is only a carrier: its security depends on what it encodes and
how the server validates it. Static codes encode a constant value and therefore act as a shared password. GeoAttend
encodes a versioned payload `GEOATTEND:1:<event-id>:<token>` in which the token is 32 bytes from a cryptographically
secure generator, valid for 30 seconds by default, and stored on the server only as a SHA-256 hash. A photographed code
becomes useless once it expires, and a database leak does not reveal usable tokens.

## 2.4 Geofencing and GPS attendance

A geofence is a polygon; deciding whether a GPS point lies inside it is the classical point-in-polygon problem, usually
solved with ray casting or winding-number tests [15]. Geographic positions are exchanged as GeoJSON [9], which fixes the
coordinate order as longitude, latitude — a frequent source of bugs because GPS APIs report latitude first. Positioning
error must also be considered: a phone that reports 10 m accuracy may actually be further off [3], so systems combine an
accuracy threshold, freshness checks and venue-specific tuning. Base maps for drawing geofences commonly come from
OpenStreetMap, a volunteered geographic dataset [14].

## 2.5 Related technologies

| Technology | Role in GeoAttend |
|---|---|
| React 19, Vite, TypeScript, Tailwind CSS 4 | Web console |
| TanStack Query, React Router, React Hook Form, Zod | Data fetching, routing, forms and validation |
| Leaflet, Leaflet-Geoman, OpenStreetMap, Nominatim | Interactive map, polygon drawing, place search |
| qrcode.react, Recharts | QR rendering, report charts |
| Flutter 3.50, Dart 3.14, Riverpod 3, Dio | Mobile application, state management, HTTP |
| Geolocator, mobile_scanner, permission_handler, flutter_secure_storage, flutter_map | GPS, QR scanning, permissions, secure token storage, venue map |
| Node.js 24, Express 5, TypeScript | REST API |
| Prisma 7 with the PostgreSQL driver adapter, PostgreSQL 17 | ORM, migrations, database |
| Turf.js | Point-in-polygon, area and self-intersection checks |
| Argon2id [11], JWT [10] | Password hashing, access tokens |
| Helmet, express-rate-limit, Pino | Security headers, rate limiting, structured logging |
| OpenAPI 3 [16], Swagger UI | API documentation at `/api/docs` |
| Docker Compose, Caddy, GitHub Actions | Deployment, reverse proxy, CI/CD |

## 2.6 Comparison of existing systems

| Criterion | Paper sheet | Static QR | Device geofence [2] | QR + location [1] | GeoAttend |
|---|---|---|---|---|---|
| Prevents sharing a code with absent people | No | No | Not applicable | Partly | Yes (expires in seconds) |
| Verifies physical presence | No | No | Yes (device decides) | Partly | Yes (server decides, polygon) |
| Arbitrary venue shapes | — | — | Usually circular | Not specified | Yes (drawn polygon) |
| GPS accuracy and freshness checks | — | — | Platform dependent | Not specified | Yes (configurable) |
| Mock-location risk signal | — | — | Platform dependent | Not specified | Yes |
| Duplicate prevention under concurrency | No | Usually no | Varies | Not specified | Yes (unique constraint) |
| Rejected attempts logged with reasons | No | No | Varies | Not specified | Yes |
| Audit log of manual changes | No | No | Varies | Not specified | Yes |
| Reports and CSV export | Manual | Form export | Yes | Yes | Yes (formula-injection safe) |
| Automated tests and CI/CD | — | — | Not reported | Not reported | Yes |

## 2.7 Research gap addressed by GeoAttend

Existing approaches either verify the code but not the location (static and dynamic QR systems), or verify the location
on a device the attendee controls (device-side geofencing). Few student systems document how they treat GPS error,
stale readings, boundary points, coordinate order or concurrent duplicate submissions, and few report measured
verification accuracy. GeoAttend combines short-lived hashed QR tokens with a server-side polygon geofence and explicit,
tested rules for accuracy, freshness, mock locations, boundary points and duplicates, and it reports the measured
behaviour of those rules (Chapter 6).
