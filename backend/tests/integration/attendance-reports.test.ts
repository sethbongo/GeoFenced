import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma.js';
import { api, auth, checkInBody, createEvent, createQrToken, createUser, OUTSIDE_A, resetDb, tokenFor, userWithToken } from '../helpers/factories.js';

describe('Attendance management, reports, audit logs and settings', () => {
  let org: Awaited<ReturnType<typeof userWithToken>>;
  let other: Awaited<ReturnType<typeof userWithToken>>;
  let admin: Awaited<ReturnType<typeof userWithToken>>;
  let eventId: string;
  let attendees: Awaited<ReturnType<typeof userWithToken>>[];

  beforeEach(async () => {
    await resetDb();
    [org, other, admin] = await Promise.all([userWithToken('ORGANIZER'), userWithToken('ORGANIZER'), userWithToken('ADMIN')]);
    attendees = await Promise.all([
      userWithToken('ATTENDEE', { fullName: 'Ana Reyes' }),
      userWithToken('ATTENDEE', { fullName: '=CMD() Injector' }),
      userWithToken('ATTENDEE', { fullName: 'Carlo Santos' }),
    ]);
    const event = await createEvent(org.user.id, { title: 'Hackathon, "Day 1"', expectedAttendees: 4 });
    eventId = event.id;
    const qr = await createQrToken(eventId);
    await api().post('/api/v1/attendance/check-in').set(auth(attendees[0].token)).send(checkInBody(qr.qrData));
    await api().post('/api/v1/attendance/check-in').set(auth(attendees[1].token)).send(checkInBody(qr.qrData));
    await api().post('/api/v1/attendance/check-in').set(auth(attendees[1].token)).send(checkInBody(qr.qrData)); // duplicate
    await api().post('/api/v1/attendance/check-in').set(auth(attendees[2].token)).send(checkInBody(qr.qrData, OUTSIDE_A)); // rejected
  });

  describe('attendance records', () => {
    it('lists records for the organizer with search and filters', async () => {
      const all = await api().get(`/api/v1/attendance?eventId=${eventId}`).set(auth(org.token));
      expect(all.status).toBe(200);
      expect(all.body.meta.total).toBe(2);
      expect(all.body.data[0]).toHaveProperty('attendanceDate');
      const search = await api().get('/api/v1/attendance?search=ana').set(auth(org.token));
      expect(search.body.data).toHaveLength(1);
      expect(search.body.data[0].attendee.fullName).toBe('Ana Reyes');
      const byMethod = await api().get('/api/v1/attendance?method=MANUAL_OVERRIDE').set(auth(org.token));
      expect(byMethod.body.data).toHaveLength(0);
      const sorted = await api().get('/api/v1/attendance?sortBy=attendeeName&sortOrder=asc&status=PRESENT').set(auth(admin.token));
      expect(sorted.body.data[0].attendee.fullName).toBe('=CMD() Injector');
      const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
      expect((await api().get(`/api/v1/attendance?from=${today}&to=${today}&sortBy=eventTitle`).set(auth(org.token))).body.meta.total).toBe(2);
    });

    it('scopes records to the organizer’s own events', async () => {
      expect((await api().get('/api/v1/attendance').set(auth(other.token))).body.meta.total).toBe(0);
      expect((await api().get(`/api/v1/attendance?eventId=${eventId}`).set(auth(other.token))).status).toBe(403);
      expect((await api().get('/api/v1/attendance').set(auth(attendees[0].token))).status).toBe(403);
    });

    it('returns personal history for attendees', async () => {
      const mine = await api().get('/api/v1/attendance/me').set(auth(attendees[0].token));
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.data[0].event.id).toBe(eventId);
      expect((await api().get('/api/v1/attendance/me').set(auth(attendees[2].token))).body.data).toHaveLength(0);
      expect((await api().get('/api/v1/attendance/me').set(auth(org.token))).status).toBe(403);
    });

    it('returns record details with access control', async () => {
      const rec = await prisma.attendanceRecord.findFirstOrThrow({ where: { attendeeId: attendees[0].user.id } });
      const asOrg = await api().get(`/api/v1/attendance/${rec.id}`).set(auth(org.token));
      expect(asOrg.status).toBe(200);
      expect(asOrg.body.data.attempts).toHaveLength(1);
      expect(asOrg.body.data.event.geofence.boundary.type).toBe('Polygon');
      const asOwner = await api().get(`/api/v1/attendance/${rec.id}`).set(auth(attendees[0].token));
      expect(asOwner.status).toBe(200);
      expect(asOwner.body.data.attempts).toBeUndefined();
      expect((await api().get(`/api/v1/attendance/${rec.id}`).set(auth(attendees[1].token))).status).toBe(404);
      expect((await api().get(`/api/v1/attendance/${rec.id}`).set(auth(other.token))).status).toBe(403);
      expect((await api().get('/api/v1/attendance/00000000-0000-4000-8000-000000000000').set(auth(org.token))).status).toBe(404);
    });

    it('lists accepted and rejected attempts', async () => {
      const res = await api().get(`/api/v1/attendance/attempts?eventId=${eventId}`).set(auth(org.token));
      expect(res.body.meta.total).toBe(4);
      const rejected = await api().get('/api/v1/attendance/attempts?result=REJECTED&reason=OUTSIDE_GEOFENCE').set(auth(org.token));
      expect(rejected.body.data).toHaveLength(1);
      expect((await api().get('/api/v1/attendance/attempts?search=carlo').set(auth(admin.token))).body.data).toHaveLength(1);
      expect((await api().get('/api/v1/attendance/attempts').set(auth(other.token))).body.meta.total).toBe(0);
    });

    it('manual override requires a reason, records the actor, and never becomes GPS verification', async () => {
      const rec = await prisma.attendanceRecord.findFirstOrThrow({ where: { attendeeId: attendees[0].user.id } });
      const noReason = await api().patch(`/api/v1/attendance/${rec.id}/manual-override`).set(auth(org.token)).send({ status: 'REVOKED' });
      expect(noReason.status).toBe(422);
      const revoked = await api().patch(`/api/v1/attendance/${rec.id}/manual-override`).set(auth(org.token)).send({ status: 'REVOKED', reason: 'Left after check-in' });
      expect(revoked.status).toBe(200);
      expect(revoked.body.data).toMatchObject({ status: 'REVOKED', verificationMethod: 'GPS_VERIFIED', overrideReason: 'Left after check-in', overriddenById: org.user.id });
      expect((await api().patch(`/api/v1/attendance/${rec.id}/manual-override`).set(auth(org.token)).send({ status: 'REVOKED', reason: 'Again please' })).status).toBe(409);
      expect((await api().patch(`/api/v1/attendance/${rec.id}/manual-override`).set(auth(other.token)).send({ status: 'PRESENT', reason: 'Not mine' })).status).toBe(403);
      expect((await api().patch(`/api/v1/attendance/${rec.id}/manual-override`).set(auth(attendees[0].token)).send({ status: 'PRESENT', reason: 'Let me in' })).status).toBe(403);
      expect(await prisma.auditLog.count({ where: { action: 'ATTENDANCE_OVERRIDDEN' } })).toBe(1);
    });

    it('records manual attendance as MANUAL_OVERRIDE for an attendee who failed GPS', async () => {
      const carlo = attendees[2].user;
      const res = await api()
        .post('/api/v1/attendance/manual')
        .set(auth(org.token))
        .send({ eventId, attendeeIdentifier: carlo.studentNumber, reason: 'Phone GPS hardware failure, verified in person' });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ verificationMethod: 'MANUAL_OVERRIDE', geofenceResult: 'NOT_CHECKED', source: 'WEB_MANUAL', overriddenById: org.user.id });
      const dup = await api().post('/api/v1/attendance/manual').set(auth(org.token)).send({ eventId, attendeeId: carlo.id, reason: 'Duplicate entry' });
      expect(dup.status).toBe(409);
      const unknown = await api().post('/api/v1/attendance/manual').set(auth(org.token)).send({ eventId, attendeeIdentifier: 'nobody@x.test', reason: 'Unknown person' });
      expect(unknown.status).toBe(422);
      const notAttendee = await api().post('/api/v1/attendance/manual').set(auth(org.token)).send({ eventId, attendeeId: other.user.id, reason: 'Organizer cannot attend' });
      expect(notAttendee.status).toBe(422);
      const draft = await createEvent(org.user.id, { status: 'DRAFT' });
      expect((await api().post('/api/v1/attendance/manual').set(auth(org.token)).send({ eventId: draft.id, attendeeId: carlo.id, reason: 'Draft event' })).status).toBe(409);
    });
  });

  describe('reports', () => {
    it('computes the attendance summary', async () => {
      const res = await api().get(`/api/v1/reports/attendance-summary?eventId=${eventId}`).set(auth(org.token));
      expect(res.status).toBe(200);
      expect(res.body.data.totals).toMatchObject({
        events: 1, acceptedAttendance: 2, gpsVerified: 2, manualOverride: 0, rejectedAttempts: 2, duplicateAttempts: 1,
        acceptedAttempts: 2, totalAttempts: 4, expectedAttendees: 4, attendancePercentage: 50, acceptanceRate: 50,
      });
      expect(res.body.data.rejectionReasons).toEqual(expect.arrayContaining([{ reason: 'OUTSIDE_GEOFENCE', count: 1 }, { reason: 'DUPLICATE_ATTENDANCE', count: 1 }]));
      expect(res.body.data.byDate[0]).toMatchObject({ accepted: 2, rejected: 2 });
      expect(res.body.data.byEvent[0]).toMatchObject({ accepted: 2, attendancePercentage: 50 });
      const otherSummary = await api().get('/api/v1/reports/attendance-summary').set(auth(other.token));
      expect(otherSummary.body.data.totals.acceptedAttendance).toBe(0);
      expect((await api().get(`/api/v1/reports/attendance-summary?eventId=${eventId}`).set(auth(other.token))).status).toBe(403);
    });

    it('returns the event attendance report without coordinates', async () => {
      const res = await api().get(`/api/v1/reports/event-attendance?eventId=${eventId}`).set(auth(org.token));
      expect(res.body.data.attendees).toHaveLength(2);
      expect(res.body.data.attendees[0].latitude).toBeUndefined();
      expect(res.body.data.summary.acceptedAttendance).toBe(2);
      expect((await api().get('/api/v1/reports/event-attendance').set(auth(org.token))).status).toBe(400);
    });

    it('exports a safe CSV', async () => {
      const res = await api().get(`/api/v1/reports/attendance-export?eventId=${eventId}`).set(auth(org.token)).buffer(true).parse((r, cb) => {
        let data = '';
        r.on('data', (c: Buffer) => (data += c.toString('utf8')));
        r.on('end', () => cb(null, data));
      });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="geoattend-attendance-/);
      const text = res.body as string;
      expect(text.charCodeAt(0)).toBe(0xfeff);
      const lines = text.slice(1).trim().split('\r\n');
      expect(lines[0]).toContain('Check-in Time (Asia/Manila)');
      expect(lines).toHaveLength(3);
      expect(text).toContain(`'=CMD() Injector`);
      expect(text).toContain('"Hackathon, ""Day 1"""');
      expect(text).not.toMatch(/124\.657/);
      expect(await prisma.auditLog.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(1);
    });

    it('exports attempts and respects permissions', async () => {
      const res = await api().get('/api/v1/reports/attendance-export?type=attempts').set(auth(admin.token));
      expect(res.status).toBe(200);
      expect(res.text.trim().split('\r\n')).toHaveLength(5);
      expect((await api().get('/api/v1/reports/attendance-export').set(auth(attendees[0].token))).status).toBe(403);
      expect((await api().get(`/api/v1/reports/attendance-export?eventId=${eventId}`).set(auth(other.token))).status).toBe(403);
      const filtered = await api().get('/api/v1/reports/attendance-export?status=REVOKED&method=GPS_VERIFIED&from=2000-01-01&to=2100-01-01').set(auth(org.token));
      expect(filtered.text.trim().split('\r\n')).toHaveLength(1);
    });
  });

  describe('audit logs', () => {
    it('lists and filters audit logs for administrators only', async () => {
      const res = await api().get('/api/v1/audit-logs?pageSize=5').set(auth(admin.token));
      expect(res.status).toBe(200);
      expect(res.body.meta.total).toBeGreaterThan(0);
      const logins = await api().get('/api/v1/audit-logs?action=LOGIN&entityType=USER').set(auth(admin.token));
      expect(logins.body.data.every((l: { action: string }) => l.action === 'LOGIN')).toBe(true);
      const byUser = await api().get(`/api/v1/audit-logs?userId=${org.user.id}&search=login&from=2000-01-01&to=2100-01-01`).set(auth(admin.token));
      expect(byUser.body.data.length).toBeGreaterThan(0);
      const actions = await api().get('/api/v1/audit-logs/actions').set(auth(admin.token));
      expect(actions.body.data).toContain('LOGIN');
      expect((await api().get('/api/v1/audit-logs').set(auth(org.token))).status).toBe(403);
    });
  });

  describe('system settings', () => {
    it('reads and updates settings with validation and auditing', async () => {
      const read = await api().get('/api/v1/settings').set(auth(org.token));
      expect(read.body.data).toMatchObject({ defaultQrTtlSeconds: 30, defaultGpsAccuracyLimit: 30, rejectMockLocations: true });
      expect((await api().patch('/api/v1/settings').set(auth(org.token)).send({ defaultQrTtlSeconds: 60 })).status).toBe(403);
      expect((await api().patch('/api/v1/settings').set(auth(admin.token)).send({ defaultQrTtlSeconds: 5 })).status).toBe(422);
      const updated = await api().patch('/api/v1/settings').set(auth(admin.token)).send({ defaultQrTtlSeconds: 45, defaultGpsAccuracyLimit: 25 });
      expect(updated.body.data).toMatchObject({ defaultQrTtlSeconds: 45, defaultGpsAccuracyLimit: 25 });
      expect(await prisma.auditLog.count({ where: { action: 'SETTINGS_UPDATED' } })).toBe(1);
      expect((await api().get('/api/v1/settings').set(auth(attendees[0].token))).status).toBe(403);
    });

    it('applies the retention policy to old coordinates only', async () => {
      await prisma.attendanceAttempt.updateMany({ data: { attemptedAt: new Date(Date.now() - 4000 * 86400_000) } });
      const res = await api().post('/api/v1/settings/retention/run').set(auth(admin.token));
      expect(res.status).toBe(200);
      expect(res.body.data.attempts).toBeGreaterThan(0);
      expect(res.body.data.records).toBe(0);
      expect(await prisma.attendanceAttempt.count({ where: { latitude: { not: null } } })).toBe(0);
      expect(await prisma.attendanceRecord.count({ where: { latitude: { not: null } } })).toBe(2);
    });
  });
});

describe('System endpoints', () => {
  it('GET /api/health reports status, version, commit SHA and database', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', version: '1.0.0', commitSha: 'test-sha', database: 'up' });
  });

  it('serves OpenAPI documentation', async () => {
    const json = await api().get('/api/docs/openapi.json');
    expect(json.status).toBe(200);
    expect(json.body.openapi).toMatch(/^3\./);
    const ui = await api().get('/api/docs/').redirects(1);
    expect(ui.status).toBe(200);
    expect(ui.text).toContain('swagger');
  });

  it('returns the error envelope for unknown routes and sets security headers', async () => {
    const res = await api().get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('restricts CORS to configured origins', async () => {
    const allowed = await api().options('/api/v1/auth/login').set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const denied = await api().options('/api/v1/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('expired access tokens are rejected', async () => {
    await resetDb();
    const u = await createUser();
    const jwt = await import('jsonwebtoken');
    const expired = jwt.default.sign({ sub: u.id, role: u.role, typ: 'access' }, process.env.JWT_ACCESS_SECRET!, { expiresIn: -10, issuer: 'geoattend-api', audience: 'geoattend-clients' });
    const res = await api().get('/api/v1/auth/me').set(auth(expired));
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
    expect(await tokenFor(u.email)).toBeTypeOf('string');
  });
});
