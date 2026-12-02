import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Main attendance workflow (ITSD 85 §19):
 *  1. organizer logs in  2. creates an event  3. defines the geofence  4. publishes
 *  5. a valid QR token is generated  6. attendee logs in  7. submits QR + location
 *  8. backend verifies location  9. attendance saved  10. organizer sees the record
 * plus outside-geofence, expired-QR and duplicate rejections.
 *
 * The attendee part uses the REST API exactly as the Flutter app does (Flutter cannot run inside a browser).
 */

const ORGANIZER = { email: 'organizer@geoattend.local', password: process.env.E2E_DEMO_PASSWORD ?? 'Password123!' };
const ADMIN = { email: 'admin@geoattend.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin123!' };
const ATTENDEE_1 = { email: 'student1@geoattend.local', password: ORGANIZER.password };
const ATTENDEE_2 = { email: 'student2@geoattend.local', password: ORGANIZER.password };
const VENUE = { latitude: 8.4852, longitude: 124.6564 };

const SHOTS = process.env.SCREENSHOTS === '1';
const shotDir = path.resolve(process.cwd(), '../docs/02-user-manual/screenshots');
if (SHOTS) mkdirSync(shotDir, { recursive: true });
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: false });
}

/** Manila wall-clock parts for "minutes from now". */
function manila(offsetMinutes: number) {
  const d = new Date(Date.now() + offsetMinutes * 60_000 + 8 * 3600_000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
}

async function apiLogin(request: APIRequestContext, creds: { email: string; password: string }) {
  const res = await request.post('/api/v1/auth/login', { data: creds, headers: { 'X-Client-Type': 'mobile' } });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()).data.accessToken as string;
}

async function checkIn(request: APIRequestContext, token: string, body: Record<string, unknown>) {
  return request.post('/api/v1/attendance/check-in', {
    headers: { Authorization: `Bearer ${token}` },
    data: { accuracy: 9, locationTimestamp: new Date().toISOString(), isMocked: false, ...body },
  });
}

async function uiLogin(page: Page, creds: { email: string; password: string }) {
  await page.goto('/login');
  await shot(page, '01-login');
  await page.getByLabel('Email address').fill(creds.email);
  await page.getByLabel('Password').fill(creds.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /Good day/ })).toBeVisible();
}

test.describe.serial('GeoAttend attendance workflow', () => {
  let eventId = '';
  let firstQr = '';

  test('organizer creates an event, draws the geofence, publishes and shows a live QR; attendee check-ins are verified', async ({ page, context, request }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(VENUE);

    // 1. Organizer logs in
    await uiLogin(page, ORGANIZER);
    await shot(page, '02-dashboard');

    // 2. Create event (attendance window open now; QR validity 10 s so expiry can be tested)
    await page.getByRole('link', { name: 'Events' }).first().click();
    await expect(page.getByRole('heading', { name: 'Events' })).toBeVisible();
    await shot(page, '03-events');
    await page.getByRole('link', { name: 'Create event' }).first().click();
    const start = manila(-10);
    const end = manila(100);
    const close = manila(60);
    const title = `E2E Seminar ${Date.now()}`;
    await page.getByLabel(/^Title/).fill(title);
    await page.getByLabel(/^Description/).fill('Created by the Playwright end-to-end test.');
    await page.getByLabel(/^Category/).selectOption('Seminar');
    await page.getByLabel(/^Event date/).fill(start.date);
    await page.getByLabel(/^Starts/).fill(start.time);
    await page.getByLabel(/^Ends/).fill(end.date === start.date ? end.time : '23:59');
    await page.getByLabel(/^Opens on/).fill(start.date);
    await page.getByLabel(/^at/).first().fill(start.time);
    await page.getByLabel(/^Closes on/).fill(close.date);
    await page.getByLabel(/^at/).nth(1).fill(close.date === start.date ? close.time : '23:58');
    await page.getByLabel(/^Venue name/).fill('E2E Test Hall');
    await page.getByLabel(/^Venue address/).fill('Demo Campus');
    await page.getByLabel('QR code validity (seconds)').fill('10');
    await page.getByLabel('Expected attendees').fill('3');
    await shot(page, '04-create-event');
    await page.getByRole('button', { name: 'Create event' }).click();

    // 3. Define the geofence on the Leaflet map
    await expect(page.getByRole('heading', { name: 'Venue boundary' })).toBeVisible();
    eventId = page.url().split('/events/')[1].split('/')[0];
    await page.getByRole('button', { name: 'My location' }).click();
    await page.waitForTimeout(1500);
    const map = page.locator('.leaflet-container');
    const box = (await map.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.locator('.leaflet-pm-icon-rectangle').click();
    await page.mouse.click(cx - 150, cy - 110);
    await page.mouse.click(cx + 150, cy + 110);
    await expect(page.getByText('5 corner points drawn.').or(page.getByText('4 corner points drawn.'))).toBeVisible();
    await page.getByLabel('GPS accuracy limit (meters)').fill('30');
    await shot(page, '05-geofence');
    await page.getByRole('button', { name: 'Save boundary' }).click();
    await expect(page.getByText('Venue boundary saved')).toBeVisible();

    // 4. Publish (with boundary preview)
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByRole('img', { name: 'Boundary preview before publishing' })).toBeVisible();
    await shot(page, '06-publish');
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText(/Event is now (published|active)/)).toBeVisible();
    await shot(page, '07-event-details');

    // 5. Live QR display issues a valid token (captured from the API response)
    const firstToken = page.waitForResponse((r) => r.url().includes(`/events/${eventId}/qr-tokens`) && r.request().method() === 'POST' && r.status() === 201);
    await page.getByRole('link', { name: 'Show live QR' }).click();
    firstQr = (await (await firstToken).json()).data.qrData;
    expect(firstQr).toMatch(new RegExp(`^GEOATTEND:1:${eventId}:[A-Za-z0-9_-]{43}$`));
    await expect(page.getByRole('img', { name: 'Attendance QR code' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Time left on this QR code' })).toBeVisible();
    await shot(page, '08-live-qr');

    // 6–9. Attendee logs in and checks in from inside the venue
    const attendee1 = await apiLogin(request, ATTENDEE_1);
    const ok = await checkIn(request, attendee1, { qrData: firstQr, eventId, ...VENUE });
    expect(ok.status(), await ok.text()).toBe(201);
    const okBody = (await ok.json()).data;
    expect(okBody.result).toBe('ACCEPTED');
    expect(okBody.attendance).toMatchObject({ eventId, verificationMethod: 'GPS_VERIFIED', geofenceResult: 'INSIDE', status: 'PRESENT' });

    // Outside-geofence rejection (about 1 km away)
    const attendee2 = await apiLogin(request, ATTENDEE_2);
    const outside = await checkIn(request, attendee2, { qrData: firstQr, eventId, latitude: VENUE.latitude + 0.01, longitude: VENUE.longitude });
    expect(outside.status()).toBe(422);
    expect((await outside.json()).error.code).toBe('OUTSIDE_GEOFENCE');

    // Duplicate prevention
    const dup = await checkIn(request, attendee1, { qrData: firstQr, eventId, ...VENUE });
    expect(dup.status()).toBe(409);
    expect((await dup.json()).error.code).toBe('DUPLICATE_ATTENDANCE');

    // Live check-in list updates
    await expect(page.getByText('Ana Reyes')).toBeVisible({ timeout: 15_000 });
    await shot(page, '09-live-qr-checkins');

    // Expired QR rejection: wait until the first 10-second token has expired
    await page.waitForTimeout(11_000);
    const expired = await checkIn(request, attendee2, { qrData: firstQr, eventId, ...VENUE });
    expect(expired.status()).toBe(400);
    expect((await expired.json()).error.code).toBe('QR_EXPIRED');

    // 10. Organizer sees the updated attendance record and the rejected attempts
    await page.goto(`/attendance?eventId=${eventId}`);
    const row = page.getByRole('row', { name: /Ana Reyes/ });
    await expect(row).toBeVisible();
    await expect(row.getByText('GPS verified')).toBeVisible();
    await shot(page, '10-attendance');
    await page.getByRole('tab', { name: 'Check-in attempts' }).click();
    await expect(page.getByRole('cell', { name: 'Outside the venue' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'QR code expired' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Already recorded (duplicate)' })).toBeVisible();
    await shot(page, '11-attempts');

    await page.getByRole('tab', { name: 'Attendance records' }).click();
    await page.getByRole('link', { name: 'Ana Reyes' }).click();
    await expect(page.getByText('Attendance ID')).toBeVisible();
    await expect(page.getByRole('img', { name: /check-in location/ })).toBeVisible();
    await shot(page, '12-attendance-details');

    // CSV export
    await page.goto(`/attendance?eventId=${eventId}`);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^geoattend-attendance-\d{4}-\d{2}-\d{2}\.csv$/);

    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Reports and analytics' })).toBeVisible();
    await expect(page.getByText('Check-ins by date')).toBeVisible();
    await shot(page, '13-reports');
  });

  test('role-based access: attendees and organizers are refused where they do not belong', async ({ page, request }) => {
    const attendee = await apiLogin(request, ATTENDEE_1);
    const qr = await request.post(`/api/v1/events/${eventId}/qr-tokens`, { headers: { Authorization: `Bearer ${attendee}` } });
    expect(qr.status()).toBe(403);
    const organizer = await apiLogin(request, ORGANIZER);
    expect((await request.get('/api/v1/users', { headers: { Authorization: `Bearer ${organizer}` } })).status()).toBe(403);
    expect((await request.get('/api/v1/audit-logs', { headers: { Authorization: `Bearer ${organizer}` } })).status()).toBe(403);
    expect((await request.get('/api/v1/users')).status()).toBe(401);

    // Attendees cannot use the web console.
    await page.goto('/login');
    await page.getByLabel('Email address').fill(ATTENDEE_1.email);
    await page.getByLabel('Password').fill(ATTENDEE_1.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('mobile app');
  });

  test('administrator manages users, reviews audit logs and settings; session survives reload', async ({ page }) => {
    await uiLogin(page, ADMIN);
    await page.reload();
    await expect(page.getByRole('heading', { name: /Good day/ })).toBeVisible();

    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
    await page.getByLabel('Role').selectOption('ORGANIZER');
    await expect(page.getByText('organizer@geoattend.local', { exact: true })).toBeVisible();
    await shot(page, '14-users');

    await page.getByRole('link', { name: 'Audit logs' }).click();
    await expect(page.getByRole('cell', { name: /Event published/ }).first()).toBeVisible();
    await shot(page, '15-audit-logs');

    await page.getByRole('link', { name: 'System settings' }).click();
    await expect(page.getByLabel('Default QR code validity (seconds)')).toHaveValue('30');
    await shot(page, '16-settings');
  });

  test('API documentation and health are served', async ({ page, request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok', database: 'up' });
    await page.goto('/api/docs/');
    await expect(page.getByText('GeoAttend REST API').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('/api/v1/attendance/check-in').first()).toBeVisible();
    await shot(page, '17-api-docs');
  });
});
