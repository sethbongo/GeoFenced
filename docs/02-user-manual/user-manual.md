# Chapter 1 — Introduction

## 1.1 What GeoAttend does

GeoAttend is an event attendance system for schools and organizations. It records attendance only when an attendee scans
the event's **current QR code** on the organizer's screen **and** the attendee's phone reports a location **inside the venue
boundary** (geofence) drawn by the organizer. The QR code changes automatically every few seconds, so a photo of the code
shared in a group chat stops working almost immediately. Every check is made by the GeoAttend server; the phone only sends
its measurements.

## 1.2 Who this manual is for

<!-- caption: User roles and the client each role uses -->

| Role | Who they are | What they use |
|---|---|---|
| Attendee | Students and other participants who attend events | GeoAttend Android app |
| Event organizer | Faculty, staff and organization officers who run events | Web console in a browser |
| System administrator | Staff who manage accounts, settings and all events | Web console in a browser |

Chapter 2 explains how to get started. Chapter 3 is for attendees, Chapter 4 for organizers and Chapter 5 for
administrators. Chapter 6 lists common problems and their solutions, and Chapter 7 explains how to get help.

## 1.3 Conventions used in this manual

- **Bold text** names a button, menu, tab or field exactly as it appears on screen.
- An arrow (→) separates steps in a menu path, for example **Profile → Log out**.
- All dates and times in GeoAttend are shown in Philippine time (Asia/Manila).
- All screenshots use sample data only; no real personal information is shown.

# Chapter 2 — Getting Started

## 2.1 System address

- **Web console** (organizers and administrators): open the address given by your system administrator in a browser,
  for example `http://<server>:8080`. On the team's deployment the console is served from the same address as the API.
- **Interactive API documentation**: the same address followed by `/api/docs`.
- **Mobile app** (attendees): the GeoAttend Android application (APK) distributed by your organizer.

## 2.2 Supported browsers and devices

- **Web console:** a current version of Google Chrome, Microsoft Edge or Mozilla Firefox on a desktop or laptop. The
  console also works on a phone or tablet browser (from 360 pixels wide); on small screens the menu becomes a drawer
  opened with the menu button.
- **Mobile app:** an Android phone with a camera, GPS (Location) and an internet connection (Wi-Fi or mobile data).
- Map tiles and place search come from OpenStreetMap, so the device needs internet access to show maps.

## 2.3 Creating an account

- **Attendees** create their own account in the mobile app (Section 3.2).
- **Organizer and administrator accounts** cannot be self-registered. A system administrator creates them in the web
  console (Section 5.1) and gives the new user a temporary password.

## 2.4 Logging in and out

**Web console**

1. Open the console address in your browser.
2. Enter your email address and password.
3. Click **Sign in**. The dashboard opens.
4. Your session stays active when you reload the page. When you are finished, click **Log out** at the top right.

![Sign-in page of the web console](screenshots/01-login.png)

Attendee accounts cannot sign in to the web console; the console explains that attendees must use the mobile app.

**Mobile app**

1. Open **GeoAttend** and enter your email address and password.
2. Tap **Sign in**. The Events list opens.
3. To sign out, tap **Profile → Log out**, then confirm with **Log out**.

Organizer and administrator accounts cannot sign in to the mobile app; they use the web console.

## 2.5 Resetting a password

GeoAttend does not send password-reset emails. Use one of the following:

- **You know your current password (web console users):** click your name at the top right to open **My account**, enter
  your current password and a new one (at least 8 characters with a letter and a number), and save. Changing your password
  signs you out on every device.
- **You forgot your password (any user):** ask a system administrator. The administrator opens **Users**, clicks **Edit**
  on your account, types a new password in **Reset password** and saves (Section 5.1). Sign in with the new password and,
  if you use the web console, change it in **My account**.

# Chapter 3 — Attendee Guide (Mobile App)

## 3.1 Install and open the app

1. Install the GeoAttend APK provided by your organizer. If Android asks, allow installation from your browser or file
   manager.
2. Open **GeoAttend**. The splash screen appears while the app restores your session; then the **Sign in** screen
   appears.

| Splash | Sign in | Create account |
|---|---|---|
| ![Splash](screenshots/mobile/01-splash.png) | ![Sign in](screenshots/mobile/02-login.png) | ![Create account](screenshots/mobile/03-register.png) |

## 3.2 Create an account

1. On **Sign in**, tap **New here? Create an account**.
2. Enter your full name, email address, optional student number and a password (at least 8 characters with a letter and
   a number). Enter the password again.
3. Tap **Read the privacy notice**. It explains that your location is read only when you check in, to confirm that you are
   inside the venue.
4. Tick the agreement box and tap **Create account**. You are signed in and the Events list appears.

## 3.3 Find an event

1. Open the **Events** tab. **Check-in open now** lists events whose attendance window is open; **Upcoming** lists the
   rest.
2. A green **Attended** badge marks events where your attendance is already recorded.
3. Pull the list down to refresh it.
4. Tap an event to see its date, time, check-in window, venue address, the **venue boundary map** and the description.

| Events | Event details |
|---|---|
| ![Events](screenshots/mobile/04-home-events.png) | ![Event details](screenshots/mobile/05-event-details.png) |

## 3.4 Check in to an event

1. Go to the venue. Turn on **Location** and connect to the internet.
2. Open the event and tap **Scan QR to check in** (the button is also on the event card).
3. Allow camera access when asked. Point the camera at the QR code on the organizer's screen. The code changes every few
   seconds; scan the one currently shown.
4. Allow location access when asked (choose **While using the app**). The app takes one location reading and sends it
   with the QR code to the server.
5. Wait for the result. Do not press Back while **Checking with the server** is shown.

| QR scanner | Camera access denied | Location turned off |
|---|---|---|
| ![QR scanner](screenshots/mobile/06-qr-scanner.png) | ![Camera denied](screenshots/mobile/06b-camera-denied.png) | ![Location off](screenshots/mobile/07-gps-verification-disabled.png) |

If camera access is denied or Location is off, the app explains the problem and offers a button that opens the right
phone setting.

## 3.5 Read the check-in result

1. **Attendance successful** shows the event, your name, the date and time, and "GPS verified inside the venue". Only the
   server can produce this screen.
2. **Attendance rejected** explains why and what to do. Fix the problem, then tap **Scan again**.

| Accepted | Rejected (outside the venue) |
|---|---|
| ![Accepted](screenshots/mobile/08-result-success.png) | ![Rejected](screenshots/mobile/08b-result-outside.png) |

The result is produced by the GeoAttend server from your measurements; it is not a decision made by your phone. If you
believe a rejection is wrong, tell the organizer, who can review your attempt and record attendance manually.

## 3.6 View your attendance history

1. Tap **History**. Each record shows the event, check-in time and venue.
2. Tap a record to see the verification method, location check result, GPS accuracy, status and any organizer note.

## 3.7 Profile and settings

1. Tap **Profile → Edit profile** to change your name and student number.
2. Tap the gear icon to open **Settings**. It shows whether camera and location are allowed and whether GPS is on, with
   buttons to open the phone settings, the server address, the privacy notice and app information.

| History | Profile | Settings |
|---|---|---|
| ![History](screenshots/mobile/09-history.png) | ![Profile](screenshots/mobile/10-profile.png) | ![Settings](screenshots/mobile/11-settings.png) |

# Chapter 4 — Event Organizer Guide (Web Console)

## 4.1 Dashboard

After you sign in (Section 2.4) the dashboard shows accepted attendance, GPS-verified attendance versus manual overrides,
rejected check-ins and duplicates, the attendance rate, events happening now (with **Show QR**), upcoming published events
and the latest check-in attempts.

![Organizer dashboard](screenshots/02-dashboard.png)

## 4.2 Create an event

1. Click **Events → Create event** (or **Create event** on the dashboard).
2. Fill in the title, description and category, and optionally a poster image URL.
3. Under **Schedule**, set the event date, start time and end time. Under **Attendance window**, set when check-in opens
   and closes (at most 2 hours before the start and 2 hours after the end).
4. Under **Venue**, enter the venue name and address.
5. Under **Check-in settings**, set the QR code validity (default 30 seconds) and the expected number of attendees (used
   for the attendance rate).
6. Click **Create event**. The event is saved as a **Draft** and the venue boundary page opens.

| Events list | Create event |
|---|---|
| ![Events list](screenshots/03-events.png) | ![Create event](screenshots/04-create-event.png) |

To find an event later, use the search box, the status, category and date filters and the sort menu on the **Events** page;
use **Previous** and **Next** to move between pages.

## 4.3 Draw the venue boundary (geofence)

1. Search for the place (for example the building name) and choose a result, or click **My location** if you are at the
   venue.
2. Choose the **polygon** tool (pentagon icon) and click each corner of the venue; click the first corner again to finish.
   Alternatively, choose the **rectangle** tool and click two opposite corners.
3. To adjust the shape, use the edit tool (pencil) to drag corners, the move tool to shift the shape, or the eraser to
   delete it and draw again.
4. Set the **GPS accuracy limit** (default 30 m; increase it for indoor venues after testing there).
5. Click **Save boundary**. Invalid shapes (fewer than three points, crossing lines, too large) are refused with a message.

![Geofence configuration page with a drawn venue boundary](screenshots/05-geofence.png)

## 4.4 Publish and manage the event

1. Open the event and click **Publish**.
2. Check the boundary preview in the dialog and confirm with **Publish**. Attendees can now see the event in the app.
3. Use the other actions on the event page as needed: **Edit**, **Edit boundary**, **Start now**, **Unpublish** (before any
   attendance), **Mark completed**, **Cancel event** (a reason is required) and **Delete event** (drafts or cancelled
   events without attendance).

Events become Active and Completed automatically according to their schedule.

| Publish with boundary preview | Event details |
|---|---|
| ![Publish dialog](screenshots/06-publish.png) | ![Event details](screenshots/07-event-details.png) |

## 4.5 Show the live QR code

1. During the attendance window, click **Show live QR** on the event (or **Show QR** on the dashboard).
2. Project the page or click **Full screen**. A new code replaces the old one automatically before it expires; the bar and
   the seconds counter show the time left.
3. Watch **Live check-ins**, which lists attendees within a few seconds of acceptance.
4. If a photo of the code is being shared outside the venue, click **Revoke current codes**; a fresh code appears.
5. When the attendance window closes, the display stops and explains why.

| Live QR display | Live QR with check-ins |
|---|---|
| ![Live QR](screenshots/08-live-qr.png) | ![Live QR with check-ins](screenshots/09-live-qr-checkins.png) |

## 4.6 Monitor attendance

1. Open **Attendance → Attendance records** to list accepted attendance with the verification method (GPS verified or
   Manual override), location check, GPS accuracy and status.
2. Filter by event, attendee (name, email or student number), status, verification method and date range.
3. Open the **Check-in attempts** tab to see every submission with its result and rejection reason.

| Attendance records | Check-in attempts |
|---|---|
| ![Attendance records](screenshots/10-attendance.png) | ![Check-in attempts](screenshots/11-attempts.png) |

4. Click an attendee to open **Attendance details**: all recorded fields, a map with the venue boundary and the check-in
   point with its accuracy circle, and every attempt by that attendee for the event.

![Attendance details with the check-in point on the venue map](screenshots/12-attendance-details.png)

## 4.7 Correct attendance (manual override)

1. To add a missing attendee, click **Record manually** on the **Attendance** page, choose the event, enter the attendee's
   email or student number and a reason, and save. The record is labelled *Manual override* (never GPS verified).
2. To revoke or restore a record, open **Attendance details**, click **Revoke attendance** or **Restore attendance**, enter a
   reason and confirm.
   The verification method does not change; your name, the time and the reason are recorded and written to the audit
   log.

## 4.8 Reports and CSV export

1. Open **Reports**. It shows totals, the attendance rate, accepted versus rejected attempts, duplicates, check-ins by date
   (with a table view), GPS-verified versus manually corrected attendance, rejection reasons and attendance by event.
2. Filter by event and dates.
3. Click **Export attendance** or **Export attempts** to download a CSV file (Philippine times, special characters
   preserved, no precise coordinates). The **Export CSV** button on the **Attendance** page applies its current filters.

![Reports and analytics page](screenshots/13-reports.png)

## 4.9 My account

Click your name at the top right to change your display name or password. Changing the password signs you out everywhere.

# Chapter 5 — System Administrator Guide (Web Console)

Administrators can do everything organizers can (Chapter 4) for **all** events, plus the tasks in this chapter.

## 5.1 Manage users

1. Open **Users**. Search, and filter by role and status.
2. To create an account, click **Add user**, enter the name, email, role (organizer, administrator or attendee) and a
   temporary password, and save.
3. To change an account, click **Edit**. You can change the name, email, role and status, or type a new password in
   **Reset password**. Role, status and password changes sign the user out.
4. To block an account, click **Deactivate**. The user can no longer sign in, but their history is kept. To reactivate,
   edit the account and set the status to Active.
5. You cannot deactivate or demote your own account.

![User management page](screenshots/14-users.png)

## 5.2 Assign events to organizers

On **Create event** or **Edit event**, choose the organizer in **Assigned organizer** and save.

## 5.3 Review audit logs

1. Open **Audit logs**. It lists sign-ins, failed sign-ins, account changes, event and geofence changes, QR revocations,
   overrides, exports and settings changes, with who did each action and when.
2. Filter by action, record type, dates and text.

![Audit logs page](screenshots/15-audit-logs.png)

## 5.4 Configure system settings

1. Open **System settings**.
2. Set the default QR validity, default GPS accuracy limit, maximum location age, allowed phone clock difference, whether
   to reject mock locations, and how long precise coordinates are kept.
3. Click **Save settings**. To erase coordinates older than the retention period immediately, click **Run retention now** (it also
   runs automatically every day).

![System settings page](screenshots/16-settings.png)

## 5.5 API documentation and health check

1. Open `/api/docs` on the system address to see the interactive API reference.
2. Open `/api/health` to see the status, version, deployed commit and database state.

![Interactive API documentation at /api/docs](screenshots/17-api-docs.png)

# Chapter 6 — Troubleshooting and FAQ

## 6.1 Mobile app messages

<!-- caption: Mobile app messages and what to do -->

| Message | What to do |
|---|---|
| Camera access is turned off | Tap **Open app settings**, allow Camera, then return to the app. |
| Location services are turned off | Tap **Turn on location**, enable Location, then tap **Retry location**. |
| Location permission is permanently denied | Tap **Open app settings** → Permissions → Location → *Allow only while using the app*. |
| GPS location is unavailable | Step outside or near a window, wait a few seconds, then tap **Retry location**. |
| GPS accuracy is insufficient | Move away from walls and metal roofs, wait for the fix to improve, then scan again. |
| This QR code has expired | Scan the newest code on the organizer's screen. |
| This QR code belongs to a different event | Open the event that the organizer is displaying. |
| Your current location is outside the event venue | Move inside the area outlined on the event map and scan again. |
| A simulated (mock) location was detected | Turn off fake-GPS or developer mock-location apps. |
| Your attendance has already been recorded | Nothing to do; you are already checked in. |
| Network connection failed | Check Wi-Fi or mobile data and tap **Try again** while the QR code is still valid. |
| The mobile app is for attendees | Organizer and administrator accounts use the web console. |

## 6.2 Web console problems

<!-- caption: Web console problems and solutions -->

| Problem | Solution |
|---|---|
| "Configure the venue geofence before publishing" | Open the event → **Draw boundary**, save it, then publish. |
| "The attendance window is not open, so no QR code can be generated" | Check the window on the event page and edit the schedule if needed. |
| Attendees are rejected for low GPS accuracy indoors | Raise the event's GPS accuracy limit (**Edit boundary**) after checking typical accuracy at the venue. |
| Many "QR code expired" rejections | Keep the live page open and visible; consider 45–60 seconds validity for large rooms with slow phones. |
| An attendee's phone cannot check in | Use **Record manually** with a reason after verifying the person. |
| "The web console is for administrators and organizers" | Attendee accounts must use the mobile app; ask an administrator to change the role if appropriate. |
| Map tiles do not load | Check internet access; the boundary can still be drawn and saved. |
| Session expired | Sign in again (sessions end after at most 7 days of inactivity). |

## 6.3 Frequently asked questions

**Does GeoAttend track my location all the time?** No. The app reads your location once, when you start a check-in, and
does not request background location permission.

**Who can see my check-in location?** Only the organizer of the event and system administrators. Exported CSV files and
event reports do not include coordinates, and precise coordinates are erased after the retention period set by the
administrator.

**Can I check in with a screenshot of the QR code?** Only within the few seconds before the code expires, and only if your
phone is also inside the venue boundary.

**I was inside the venue but was rejected. What should I do?** Read the reason on the result screen and follow its tip
(for example, wait for better GPS accuracy). If it still fails, ask the organizer, who can see your attempt and record
your attendance manually.

**Can I check in twice?** No. The server keeps one attendance record per attendee per event; a second scan is reported as
already recorded.

# Chapter 7 — Contact and Support

For help with GeoAttend, contact the development team (Team KerwinNoja, BSIT 4C, College of Information Sciences and
Computing, Central Mindanao University):

<!-- caption: Support contacts -->

| Name | Email |
|---|---|
| Seth Laurence B. Bongo | s.bongo.sethlaurence@cmu.edu.ph |
| Rod Andro C. Cutillar | s.cutillar.rodandro@cmu.edu.ph |
| Jummel Renz Gulmatico | s.gulmatico.jummelrenz@cmu.edu.ph |

When reporting a problem, include:

1. Your role (attendee, organizer or administrator) and the device or browser you used.
2. The event name and the date and time of the problem.
3. The exact message shown on screen, or a screenshot that does not show other people's personal information.

Account problems such as forgotten passwords or wrong roles are handled by your system administrator (Section 2.5).
Requests to access, correct or delete your personal data under the Data Privacy Act of 2012 (RA 10173) can be sent to the
team or to the system administrator.
