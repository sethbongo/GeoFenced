# Final defense demonstration script

Target: the deployed system (localhost/LAN for this submission; use the public HTTPS URL if provisioned). Record a full
run-through beforehand as the backup video in case the network fails.

## Preparation (30 minutes before)

- [ ] `./scripts/deploy.sh` succeeds; `/api/health` shows the latest commit.
- [ ] Seed demo accounts exist (`docker compose exec api node dist/scripts/seed.js`).
- [ ] Two Android phones with the APK (server address set to the laptop's LAN IP), location and Wi-Fi on.
- [ ] One phone stays in the room; plan a spot more than the venue size away for the outside-geofence demo
      (or create a second event whose boundary is elsewhere).
- [ ] Browser tabs: console (admin), console (organizer, private window), `/api/docs`, `/api/health`, GitHub repository.

## Sequence (about 20 minutes)

| # | Show | Talking point |
|---|---|---|
| 1 | Admin login → dashboard | Roles; system-wide figures |
| 2 | Organizer login (other window) | Organizer sees only own events |
| 3 | Create event (QR validity 30 s, window open now) | Validation, Manila times |
| 4 | Draw boundary around the room, set accuracy limit, save | GeoJSON [lng, lat], server validation |
| 5 | Publish with preview | Publishing requires a boundary |
| 6 | Show live QR full screen | Random 256-bit token, only hash stored |
| 7 | Wait for the countdown → new code | Expiry and automatic refresh, server clock |
| 8 | Phone 1: log in in the app | Same API and auth |
| 9 | Phone 1: scan | Scanning ≠ attendance |
| 10 | Phone 1: result "Attendance successful" | Server decided; record + attempt in one transaction |
| 11 | Phone 2 outside the boundary: scan | `OUTSIDE_GEOFENCE`, attempt logged |
| 12 | Phone 2: scan a photo of an old code | `QR_EXPIRED` |
| 13 | Phone 1: scan again | `DUPLICATE_ATTENDANCE` (unique constraint) |
| 14 | Organizer: live list, Attendance, Attempts tab, details map | Monitoring and reasons |
| 15 | Export CSV and open it | Manila times, formula-injection protection |
| 16 | `/api/docs` | OpenAPI 3, 41 operations |
| 17 | Organizer opens `/users` → no access; attendee login on web refused | Server-side RBAC |
| 18 | CI/CD: feature branch → PR → checks → merge → deploy job → `/api/health` SHA equals GitHub commit | See `docs/operations/github-setup.md` §6 |

## If something fails

- No internet for map tiles: the boundary still works; explain tiles are external.
- GPS too inaccurate indoors: raise the event's accuracy limit and explain why (Chapter 7.10).
- Network to the server fails: play the backup recording.
