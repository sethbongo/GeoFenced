# GeoAttend User Manual

GeoAttend records event attendance only when an attendee scans the event's current QR code **and** their phone's location
is inside the venue boundary drawn by the organizer.

- **Administrators and organizers** use the web console in a browser (for example `http://<server>:8080`).
- **Attendees** use the GeoAttend Android app.
- All dates and times are shown in Philippine time (Asia/Manila).

Screenshots use sample data.

---

## Part A — Attendees (mobile app)

### A1. Install and open the app

1. Install the GeoAttend APK provided by your organizer (allow installation from your browser or file manager if Android
   asks).
2. Open **GeoAttend**. The splash screen appears while the app restores your session.

| Splash | Sign in | Create account |
|---|---|---|
| ![Splash](screenshots/mobile/01-splash.png) | ![Login](screenshots/mobile/02-login.png) | ![Register](screenshots/mobile/03-register.png) |

### A2. Create an account

1. On **Sign in**, tap **New here? Create an account**.
2. Enter your full name, email address, optional student number and a password (at least 8 characters with a letter and
   a number). Enter the password again.
3. Tap **Read the privacy notice**. It explains that your location is read only when you check in, to confirm you are
   inside the venue.
4. Tick the agreement box and tap **Create account**. You are signed in and see the Events list.

### A3. Sign in and out

- Enter your email and password and tap **Sign in**.
- To sign out: **Profile → Log out → Log out**.

### A4. Find an event

The **Events** tab lists events you can attend. **Check-in open now** shows events whose attendance window is open;
**Upcoming** shows the rest. A green **Attended** badge marks events where your attendance is recorded. Pull down to refresh.

| Events | Event details |
|---|---|
| ![Events](screenshots/mobile/04-home-events.png) | ![Event details](screenshots/mobile/05-event-details.png) |

Tap an event to see its date, time, check-in window, venue address, the **venue boundary map** and description.

### A5. Check in

1. Go to the venue. Turn on **Location** and connect to the internet.
2. Open the event and tap **Scan QR to check in** (also available directly on the event card).
3. Allow camera access when asked. Point the camera at the QR code on the organizer's screen. The code changes every few
   seconds; scan the one currently shown.
4. Allow location access when asked (choose *While using the app*). The app takes one location reading, then sends it with
   the QR code to the server.
5. Wait for the result. Do not press Back while "Checking with the server" is shown.

| QR scanner | Location turned off |
|---|---|
| ![Scanner](screenshots/mobile/06-qr-scanner.png) | ![GPS off](screenshots/mobile/07-gps-verification-disabled.png) |

### A6. Read the result

- **Attendance successful** shows the event, your name, the date and time, and "GPS verified inside the venue". Only the
  server can produce this screen.
- **Attendance rejected** explains why and what to do. Tap **Scan again** after fixing the problem.

| Accepted | Rejected (outside the venue) |
|---|---|
| ![Success](screenshots/mobile/08-result-success.png) | ![Outside](screenshots/mobile/08b-result-outside.png) |

### A7. View your attendance history

Tap **History**. Each record shows the event, check-in time and venue; tap it to see the verification method, location
check result, GPS accuracy, status and any organizer note.

| History | Profile | Settings |
|---|---|---|
| ![History](screenshots/mobile/09-history.png) | ![Profile](screenshots/mobile/10-profile.png) | ![Settings](screenshots/mobile/11-settings.png) |

### A8. Profile and settings

- **Profile → Edit profile** changes your name and student number.
- **Settings** (gear icon) shows whether camera and location are allowed and whether GPS is on, with buttons to open the
  phone settings, the server address, the privacy notice and app information.

### A9. Attendee troubleshooting

| Message | What to do |
|---|---|
| Camera access is turned off | Tap **Open app settings**, allow Camera, return to the app. |
| Location services are turned off | Tap **Turn on location**, enable Location, then **Retry location**. |
| Location permission is permanently denied | Tap **Open app settings** → Permissions → Location → *Allow only while using the app*. |
| GPS location is unavailable | Step outside or near a window, wait a few seconds, tap **Retry location**. |
| GPS accuracy is insufficient | Move away from walls and metal roofs; wait for the fix to improve; scan again. |
| This QR code has expired | Scan the newest code on the organizer's screen. |
| This QR code belongs to a different event | Open the event that the organizer is displaying. |
| Your current location is outside the event venue | Move inside the area outlined on the event map and scan again. |
| A simulated (mock) location was detected | Turn off fake-GPS or developer mock-location apps. |
| Your attendance has already been recorded | Nothing to do — you are checked in. |
| Network connection failed | Check Wi-Fi/data and tap **Try again** while the QR code is still valid. |
| The mobile app is for attendees | Organizer and admin accounts use the web console. |

---

## Part B — Event organizers (web console)

### B1. Sign in

Open the console address, enter your organizer email and password and click **Sign in**. Your session stays active when
you reload the page; click **Log out** at the top right when finished.

![Login](screenshots/01-login.png)

### B2. Dashboard

Shows accepted attendance, GPS-verified vs manual overrides, rejected check-ins and duplicates, the attendance rate,
events happening now (with **Show QR**), upcoming published events and the latest check-in attempts.

![Dashboard](screenshots/02-dashboard.png)

### B3. Create an event

1. **Events → Create event** (or **Create event** on the dashboard).
2. Fill in the title, description and category; optional poster image URL.
3. **Schedule**: event date, start and end time; **Attendance window**: when check-in opens and closes (at most 2 hours
   before the start and 2 hours after the end).
4. **Venue**: name and address.
5. **Check-in settings**: QR code validity (default 30 seconds) and expected attendees (used for the attendance rate).
6. Click **Create event**. The event is saved as a **Draft** and the venue boundary page opens.

| Events list | Create event |
|---|---|
| ![Events](screenshots/03-events.png) | ![Create](screenshots/04-create-event.png) |

Use the search box, status, category, date filters and sort menu to find events; use **Previous/Next** to page.

### B4. Draw the venue boundary (geofence)

1. Search for the place (e.g. the building name) and choose a result, or click **My location** if you are at the venue.
2. Choose the **polygon** tool (pentagon icon) and click each corner of the venue; click the first corner again to finish.
   Or choose the **rectangle** tool and click two opposite corners.
3. Adjust: use the edit tool (pencil) to drag corners, the move tool to shift the shape, the eraser to delete it and draw
   again.
4. Set the **GPS accuracy limit** (default 30 m; increase it for indoor venues after testing there).
5. Click **Save boundary**. Invalid shapes (fewer than three points, crossing lines, too large) are refused with a message.

![Geofence](screenshots/05-geofence.png)

### B5. Publish the event

On the event page click **Publish**. The dialog shows the boundary preview; confirm with **Publish**. Attendees can now see
the event. Other actions on the event page: **Edit**, **Edit boundary**, **Start now**, **Unpublish** (before any
attendance), **Mark completed**, **Cancel event** (a reason is required), **Delete event** (drafts/cancelled events without
attendance). Events become Active and Completed automatically according to their schedule.

| Publish with preview | Event details |
|---|---|
| ![Publish](screenshots/06-publish.png) | ![Details](screenshots/07-event-details.png) |

### B6. Show the live QR code

1. During the attendance window, click **Show live QR** on the event (or **Show QR** on the dashboard).
2. Project the page or click **Full screen**. A new code replaces the old one automatically before it expires; the bar and
   seconds show the time left.
3. **Live check-ins** lists attendees within a few seconds of acceptance.
4. If a photo of the code is being shared outside the venue, click **Revoke current codes** — a fresh code appears.
5. When the window closes, the display stops and explains why.

| Live QR | With check-ins |
|---|---|
| ![Live QR](screenshots/08-live-qr.png) | ![Check-ins](screenshots/09-live-qr-checkins.png) |

### B7. Monitor attendance

**Attendance → Attendance records** lists accepted attendance with verification method (GPS verified / Manual override),
location check, GPS accuracy and status. Filter by event, attendee (name, email, student number), status, verification
method and date range. **Check-in attempts** lists every submission with its result and rejection reason.

| Records | Attempts |
|---|---|
| ![Records](screenshots/10-attendance.png) | ![Attempts](screenshots/11-attempts.png) |

Click an attendee to open **Attendance details**: all recorded fields, a map with the venue boundary and the check-in
point with its accuracy circle, and every attempt by that attendee for the event.

![Details](screenshots/12-attendance-details.png)

### B8. Correct attendance (manual override)

- **Record manually** (Attendance page): choose the event, enter the attendee's email or student number and a reason. The
  record is labelled *Manual override* (never GPS verified).
- **Revoke / Restore** (Attendance details): enter a reason and confirm. The verification method is unchanged; your name,
  time and reason are recorded and written to the audit log.

### B9. Reports and CSV export

**Reports** shows totals, attendance rate, accepted vs rejected attempts, duplicates, check-ins by date (with a table
view), GPS-verified vs manually corrected attendance, rejection reasons, and attendance by event. Filter by event and
dates. **Export attendance** or **Export attempts** downloads a CSV (Philippine times, special characters preserved, no
precise coordinates). The Attendance page's **Export CSV** applies its current filters.

![Reports](screenshots/13-reports.png)

### B10. My account

Click your name (top right) to change your display name or password. Changing the password signs you out everywhere.

---

## Part C — System administrators

Administrators can do everything organizers can, for **all** events, plus:

### C1. Manage users

**Users**: search and filter by role and status. **Add user** creates organizer, administrator or attendee accounts with a
temporary password. **Edit** changes name, email, role, status or resets the password (role, status and password changes
sign the user out). **Deactivate** blocks sign-in while keeping the history; reactivate by editing the status. You cannot
deactivate or demote yourself.

![Users](screenshots/14-users.png)

### C2. Assign events to organizers

On **Create/Edit event**, choose the **Assigned organizer**.

### C3. Audit logs

**Audit logs** lists sign-ins, failed sign-ins, account changes, event and geofence changes, QR revocations, overrides,
exports and settings changes, with who and when. Filter by action, record type, dates and text.

![Audit logs](screenshots/15-audit-logs.png)

### C4. System settings

**System settings**: default QR validity, default GPS accuracy limit, maximum location age, allowed phone clock difference,
whether to reject mock locations, and how long precise coordinates are kept. **Run retention now** erases coordinates
older than the retention period immediately (it also runs daily).

![Settings](screenshots/16-settings.png)

### C5. API documentation and health

`/api/docs` shows the interactive API reference; `/api/health` shows status, version, deployed commit and database state.

![API docs](screenshots/17-api-docs.png)

---

## Part D — Troubleshooting (console)

| Problem | Solution |
|---|---|
| "Configure the venue geofence before publishing" | Open the event → **Draw boundary**, save, then publish. |
| "The attendance window is not open, so no QR code can be generated" | Check the window on the event page; edit the schedule if needed. |
| Attendees are rejected for low GPS accuracy indoors | Raise the event's GPS accuracy limit (Edit boundary) after checking typical accuracy at the venue. |
| Many "QR code expired" rejections | Make sure the live page is open and visible; consider 45–60 s validity for large rooms with slow phones. |
| An attendee's phone cannot check in | Use **Record manually** with a reason after verifying the person. |
| "The web console is for administrators and organizers" | Attendee accounts must use the mobile app; ask an admin to change the role if appropriate. |
| Map tiles do not load | Check internet access; the boundary can still be drawn and saved. |
| Session expired | Sign in again (sessions last 7 days of inactivity at most). |
