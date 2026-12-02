# Chapter 8 — Summary, Conclusions and Recommendations

## 8.1 Summary of accomplishments

- A REST API (41 operations, OpenAPI 3) implementing authentication, role-based authorization, events with a status
  lifecycle, polygon geofences, time-bound hashed QR tokens, server-side check-in verification, attendance management,
  manual overrides, reports, CSV export, audit logs, settings and a data-retention job.
- A React web console with 13 working screens for administrators and organizers, including map-based geofence drawing and
  a live, self-refreshing QR display.
- A Flutter Android app with 11 screens covering registration, events, QR scanning, GPS verification, results, history,
  profile and settings, with complete permission and error handling.
- A normalised PostgreSQL schema (9 tables) managed by Prisma migrations, with constraints that make duplicate attendance
  and accidental deletion of history impossible.
- 223 automated tests (157 backend, 24 web, 38 mobile, 4 end-to-end), 97.9% backend line coverage, an OpenAPI drift test,
  and an evaluation harness with 49 documented cases.
- Docker Compose deployment behind Caddy with a deploy script that verifies health and the deployed commit, a tested
  backup/restore procedure, and a GitHub Actions pipeline with a self-hosted deployment job.

## 8.2 Objectives versus results

| Objective | Result | Status |
|---|---|---|
| 1. Web application to manage events and attendees | 13 screens, all backed by the API; tested by RTL and Playwright | Met |
| 2. Configure venue boundaries on an interactive map | Leaflet + Geoman polygon/rectangle drawing, search, edit, delete, preview; server validation | Met |
| 3. Automatically expiring QR codes | 30 s default (10–300 s), auto-refresh with server-clock countdown, hashed storage, revocation | Met |
| 4. Flutter app to scan QR codes and get GPS location | mobile_scanner + Geolocator with full permission handling; APK builds | Met (field test with real phones pending) |
| 5. Server-side geofence verification | Turf.js point-in-polygon with accuracy, freshness and mock checks; 34/34 evaluation cases correct | Met |
| 6. Prevent expired QR, duplicates and outside check-ins | Rejections verified by tests and evaluation (0% false acceptance) | Met |
| 7. Monitoring, searchable records and downloadable reports | Live check-ins, attempts with reasons, filters, charts, CSV | Met |
| 8. Docker deployment and CI/CD with GitHub Actions | Compose stack deployed locally with SHA verification; workflow written | Partly met — pipeline not yet executed on GitHub; public HTTPS not provisioned |

## 8.3 Conclusions

1. Combining a short-lived QR code with a server-side polygon check addresses the two main ways attendance is faked
   today: sharing a code and signing for someone else. A screenshot stops working within seconds, and a code scanned away
   from the venue is rejected with a stored reason.
2. Making the server the only decision-maker, together with database constraints and transactions, gave verifiable
   behaviour: in 49 controlled cases the system produced the expected outcome every time, including the boundary,
   stale-reading, swapped-coordinate and concurrent-duplicate cases.
3. Verification is fast (about 10 ms of server processing), so the attendee's wait is dominated by obtaining a GPS fix.
4. The main remaining risks are outside the software: spoofed GPS on compromised devices and poor indoor accuracy. The
   system mitigates and documents them but cannot remove them.
5. Testing from the start, including end-to-end tests against the production containers, found defects (a settings race,
   a production-only map crash, an inaccessible QR element) that would otherwise have reached users.

## 8.4 Recommendations for future improvements

1. **Conduct the user acceptance test** (≥ 5 users, SUS and ISO/IEC 25010) and a **field accuracy study** at real
   venues with several phone models to choose accuracy limits per venue type.
2. **Provision public HTTPS** (school server or Cloudflare Tunnel), push the repository, register the self-hosted runner,
   enable branch protection, and run the pipeline end to end; create the v1.0 release.
3. **Stronger anti-spoofing:** Google Play Integrity attestation, Wi-Fi/BLE beacon proximity for indoor venues, or
   rotating QR codes that encode a per-device challenge.
4. **iOS build** of the Flutter app and offline queuing of check-ins with server-side time limits.
5. **Event registration lists** so attendance percentage uses registered attendees, plus email notifications.
6. **Co-organizers** per event and finer-grained permissions.
7. **Multi-polygon venues** (MultiPolygon GeoJSON) and indoor floor plans.
8. **Operational hardening:** off-site encrypted backups on a schedule, metrics and alerting, and a staging environment.
