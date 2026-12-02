# UAT facilitator script

Prepare: the deployed system is running; an organizer has created an event at the test location, drawn its boundary,
published it and opened the live QR display on a laptop or projector. Attendee participants have an Android phone with the
GeoAttend APK installed (debug build pointing at the server's LAN address), Wi-Fi and location turned on.

Do not help unless the participant is stuck for more than two minutes; note where they hesitated.

## Attendee tasks (mobile app)

| # | Task | Success criterion | Notes / time |
|---|---|---|---|
| A1 | Create an account with your email and a password. Read the privacy notice. | Reaches the Events list | |
| A2 | Find today's event and open its details. Where is the venue? | Opens details, points to the map | |
| A3 | Check in by scanning the QR code on the screen. | "Attendance successful" shown | |
| A4 | Try to check in again to the same event. What happens? | Understands "Already checked in" | |
| A5 | Walk outside the boundary (or use the second, distant event) and try to check in. | Understands the outside-venue message | |
| A6 | Find your attendance record and its details. | Opens History and the record sheet | |
| A7 | Turn off location and try a check-in; then turn it back on and retry. | Uses the on-screen guidance | |
| A8 | Log out. | Back at sign-in | |

## Organizer tasks (web console)

| # | Task | Success criterion | Notes / time |
|---|---|---|---|
| O1 | Sign in to the console. | Dashboard visible | |
| O2 | Create an event for later today with a 30-second QR code. | Event saved as draft | |
| O3 | Draw the venue boundary around this room and save it. | Boundary saved | |
| O4 | Publish the event (check the boundary preview). | Status Published/Active | |
| O5 | Show the live QR code and watch a participant check in. | Name appears under Live check-ins | |
| O6 | Find the rejected attempts and the reason for each. | Opens Check-in attempts tab | |
| O7 | Record attendance manually for someone whose phone failed. | Record shows "Manual override" | |
| O8 | Export the attendance list as CSV and open it. | CSV opens with correct times | |

After the tasks, hand out the SUS questionnaire and then the ISO/IEC 25010 questionnaire.
Write down notable comments verbatim (without names) for the feedback summary.
