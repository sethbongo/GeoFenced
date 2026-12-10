# Chapter 1 — Introduction

## 1.1 Background

Universities run many events that require proof of attendance: seminars, orientations, organization meetings, sports
festivals and community service activities. Attendance often counts toward grades, scholarships, clearance or
organizational standing, so the record must be accurate and defensible.

Most institutions still take attendance with paper sign-in sheets, manual roll calls or a static QR code that students
scan with their phones. These methods are slow for large audiences and easy to abuse. A sign-in sheet can be signed on
behalf of an absent friend, and a static QR code can be photographed and shared in a group chat so that people far from
the venue can "attend". Organizers then spend hours encoding sheets into spreadsheets, and reports are only as reliable as
the honesty of the people who filled them in.

Smartphones carry two technologies that, combined, close most of these gaps. A **time-bound QR code** shown on the
organizer's screen proves that the attendee could see that screen within the last few seconds. The phone's
**GPS receiver** reports where the attendee is, and comparing that position with a **geofence** (a boundary drawn
around the venue) shows whether the attendee is physically inside it. When both checks are made by a trusted server,
attendance can be recorded automatically and with far more confidence than a signature.

## 1.2 Statement of the problem

Current event attendance practices at the institution have the following problems:

1. Attendees can record attendance without being at the venue, for example by scanning a shared screenshot of a QR code.
2. The same person can be recorded more than once, and there is no reliable way to detect it.
3. Manual checking and encoding take a long time, delaying the start of events and the release of reports.
4. Attendance records contain errors and are difficult to audit after the fact.
5. Preparing summaries per event, per date or per student requires repetitive spreadsheet work.
6. There is no dependable evidence that an attendee was physically inside the venue.

## 1.3 General objective

To develop a web-based and mobile-based event attendance management system that uses time-bound QR codes and GPS-based
geofencing to verify the physical presence of attendees before recording their attendance.

## 1.4 Specific objectives

1. Develop a web application that allows administrators and organizers to manage events and attendees.
2. Allow organizers to configure event venue boundaries through an interactive map.
3. Generate automatically expiring QR codes for event attendance.
4. Develop a Flutter mobile application that allows attendees to scan QR codes and obtain their current GPS location.
5. Implement server-side geofence verification before accepting attendance.
6. Prevent expired QR codes, duplicate attendance and check-ins outside the designated venue.
7. Provide real-time attendance monitoring, searchable attendance records and downloadable reports.
8. Deploy the system through Docker and automate testing and deployment using GitHub Actions.

## 1.5 Scope and limitations

**Scope.**

- Three roles: system administrator, event organizer, attendee/student.
- React web console (12 functional screens plus an account page) for administrators and organizers.
- Flutter Android application (11 screens) for attendees.
- Node.js/Express REST API with PostgreSQL as the only data store, accessed solely by the API.
- Event management with a status lifecycle (DRAFT, PUBLISHED, ACTIVE, COMPLETED, CANCELLED) and attendance windows.
- Venue geofences drawn as polygons on OpenStreetMap through Leaflet and Leaflet-Geoman.
- QR tokens valid for 30 seconds by default (configurable 10–300 s), stored only as SHA-256 hashes.
- Server-side verification of QR validity, event state, GPS accuracy, reading freshness, mock-location flag and
  point-in-polygon membership using Turf.js.
- Attendance and attempt records, manual overrides with mandatory reasons, audit logs, reports and CSV export.
- Docker Compose deployment behind Caddy, CI/CD with GitHub Actions and a self-hosted deployment runner.

**Limitations.**

- Ordinary smartphone GPS can be spoofed on rooted or modified devices. GeoAttend uses the platform's mock-location flag
  as a risk signal and rejects flagged readings by default, but it cannot detect every spoofing technique (§7.10).
- GPS accuracy degrades indoors and near tall buildings. Accuracy limits must be tuned for each venue.
- Only a single outer polygon per venue is supported (no holes or multi-building venues in one event).
- The mobile application targets Android. iOS was not built or tested.
- The project deployment target for this submission is localhost / a LAN host. Public HTTPS is supported by the
  configuration (Caddy automatic HTTPS or Cloudflare Tunnel) but was not provisioned.
- There is no pre-registration of attendees per event; the attendance percentage is computed against the organizer's
  "expected attendees" number.

## 1.6 Significance of the study

- **Students and attendees** get a quick, contact-free check-in and a personal history of the events they attended.
- **Event organizers** save the time spent on sign-in sheets and encoding, and get a live view of check-ins plus reasons
  for every rejected attempt.
- **Administrators and offices** that rely on attendance (student affairs, departments, scholarship offices) obtain
  records that are auditable, consistent and exportable.
- **The institution** reduces proxy attendance and improves the integrity of attendance-based requirements while
  complying with the Data Privacy Act of 2012 [12].
- **Future developers and researchers** get an open, documented reference implementation that combines dynamic QR codes
  with server-side geofencing, with measured verification results.

## 1.7 Definition of terms

| Term | Definition |
|---|---|
| Attendance window | The period during which check-ins are accepted, set per event. |
| Attendance attempt | Any check-in request received by the server, accepted or rejected, stored with its outcome and reason. |
| Boundary rule | GeoAttend treats a point exactly on a geofence edge or vertex as inside. |
| Check-in | An attendee's request to record attendance, consisting of QR data and a GPS measurement. |
| Geofence | A virtual boundary (polygon) around the event venue. |
| GeoJSON | A JSON format for geographic data (RFC 7946); positions are written as [longitude, latitude]. |
| GPS accuracy | The radius (in meters) within which the device estimates its true position lies. |
| JWT | JSON Web Token, the signed access token used to authenticate API requests. |
| Manual override | Attendance recorded or changed by an organizer or administrator, always with a reason and an audit entry. |
| Mock location | A location supplied by an app instead of the GPS receiver; Android flags such readings. |
| QR token | A random 256-bit secret embedded in the attendance QR code, valid for a short period. |
| Refresh token | A long-lived secret used to obtain new access tokens; rotated on every use. |
| Stale reading | A GPS reading older than the allowed age (120 seconds by default). |
| Time-bound QR code | A QR code whose embedded token expires after a short period and is replaced automatically. |
| Turf.js | An open-source geospatial analysis library used for point-in-polygon tests, area and self-intersection checks. |
