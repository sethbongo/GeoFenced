import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma.js';
import {
  api, auth, checkInBody, createEvent, createQrToken, createUser, INSIDE_A, INSIDE_B, OUTSIDE_A, resetDb, tokenFor, userWithToken, VENUE_B,
} from '../helpers/factories.js';

const URL = '/api/v1/attendance/check-in';

describe('POST /api/v1/attendance/check-in', () => {
  let organizerId: string;
  let attendeeToken: string;
  let attendeeId: string;

  beforeEach(async () => {
    await resetDb();
    const org = await createUser({ role: 'ORGANIZER' });
    organizerId = org.id;
    const a = await userWithToken('ATTENDEE');
    attendeeToken = a.token;
    attendeeId = a.user.id;
  });

  async function lastAttempt() {
    return prisma.attendanceAttempt.findFirstOrThrow({ orderBy: { attemptedAt: 'desc' } });
  }

  describe('QR token validation', () => {
    it('accepts a valid token from inside the geofence and records attendance', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { eventId: event.id }));
      expect(res.status).toBe(201);
      expect(res.body.data.result).toBe('ACCEPTED');
      expect(res.body.data.attendance).toMatchObject({ eventId: event.id, attendeeId, verificationMethod: 'GPS_VERIFIED', status: 'PRESENT', geofenceResult: 'INSIDE' });
      const record = await prisma.attendanceRecord.findFirstOrThrow({ where: { eventId: event.id } });
      expect(record.qrTokenId).toBe(qr.id);
      expect(record.gpsAccuracy).toBe(8);
      expect(record.source).toBe('MOBILE_APP');
      const attempt = await lastAttempt();
      expect(attempt.result).toBe('ACCEPTED');
      expect(attempt.responseTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('rejects an expired token', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id, { expiresAt: new Date(Date.now() - 1000) });
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('QR_EXPIRED');
      expect((await lastAttempt()).rejectionReason).toBe('QR_EXPIRED');
      expect(await prisma.attendanceRecord.count()).toBe(0);
    });

    it('rejects an unknown token with a well-formed payload', async () => {
      const event = await createEvent(organizerId);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(`GEOATTEND:1:${event.id}:${'A'.repeat(43)}`));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_QR');
    });

    it('rejects malformed QR data and missing QR data', async () => {
      for (const qrData of ['hello world', undefined, 'GEOATTEND:1:x:y']) {
        const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qrData as string));
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_QR');
      }
      expect(await prisma.attendanceAttempt.count({ where: { rejectionReason: 'INVALID_QR' } })).toBe(3);
    });

    it('rejects a revoked token', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id, { revokedAt: new Date() });
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('QR_REVOKED');
    });

    it('rejects a token whose payload event id was tampered with', async () => {
      const eventA = await createEvent(organizerId);
      const eventB = await createEvent(organizerId, { geofence: VENUE_B });
      const qr = await createQrToken(eventA.id);
      const tampered = qr.qrData.replace(eventA.id, eventB.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(tampered, INSIDE_B));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_QR');
    });

    it('rejects a token belonging to another event than the one selected', async () => {
      const eventA = await createEvent(organizerId);
      const eventB = await createEvent(organizerId, { geofence: VENUE_B });
      const qrB = await createQrToken(eventB.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qrB.qrData, INSIDE_A, { eventId: eventA.id }));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('QR_EVENT_MISMATCH');
      expect(await prisma.attendanceRecord.count()).toBe(0);
    });

    it('lets multiple attendees use the same valid token', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const others = await Promise.all([1, 2, 3].map(() => userWithToken('ATTENDEE')));
      for (const t of [attendeeToken, ...others.map((o) => o.token)]) {
        const res = await api().post(URL).set(auth(t)).send(checkInBody(qr.qrData));
        expect(res.status).toBe(201);
      }
      expect(await prisma.attendanceRecord.count({ where: { eventId: event.id } })).toBe(4);
      const token = await prisma.qrToken.findUniqueOrThrow({ where: { id: qr.id } });
      expect(token.revokedAt).toBeNull();
    });

    it('rejects the same attendee scanning twice', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      expect((await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData))).status).toBe(201);
      const second = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('DUPLICATE_ATTENDANCE');
      expect(await prisma.attendanceRecord.count()).toBe(1);
      expect(await prisma.attendanceAttempt.count({ where: { rejectionReason: 'DUPLICATE_ATTENDANCE' } })).toBe(1);
    });

    it('records only one attendance for simultaneous duplicate requests', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const results = await Promise.all(
        Array.from({ length: 6 }, () => api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData))),
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(5);
      expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'DUPLICATE_ATTENDANCE')).toBe(true);
      expect(await prisma.attendanceRecord.count({ where: { eventId: event.id, attendeeId } })).toBe(1);
    });
  });

  describe('event state', () => {
    it.each(['DRAFT', 'CANCELLED', 'COMPLETED'] as const)('rejects check-in for a %s event', async (status) => {
      const event = await createEvent(organizerId, { status });
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EVENT_NOT_ACCEPTING');
    });

    it('rejects check-in before the attendance window opens', async () => {
      const event = await createEvent(organizerId, {
        status: 'PUBLISHED',
        startTime: new Date(Date.now() + 3600_000),
        endTime: new Date(Date.now() + 7200_000),
        attendanceStart: new Date(Date.now() + 3000_000),
        attendanceEnd: new Date(Date.now() + 5000_000),
      });
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ATTENDANCE_WINDOW_CLOSED');
    });

    it('rejects check-in after the attendance window closed while the event is still running', async () => {
      const event = await createEvent(organizerId, { attendanceStart: new Date(Date.now() - 3000_000), attendanceEnd: new Date(Date.now() - 60_000) });
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ATTENDANCE_WINDOW_CLOSED');
    });

    it('rejects check-in when no geofence exists', async () => {
      const event = await createEvent(organizerId, { geofence: null });
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('GEOFENCE_NOT_CONFIGURED');
    });
  });

  describe('GPS and geofence validation', () => {
    it('rejects coordinates outside the geofence and stores the OUTSIDE result', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, OUTSIDE_A));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('OUTSIDE_GEOFENCE');
      expect(res.body.error.message).toMatch(/outside the event venue/);
      const attempt = await lastAttempt();
      expect(attempt.geofenceResult).toBe('OUTSIDE');
      expect(attempt.latitude).toBe(OUTSIDE_A.latitude);
    });

    it('accepts coordinates exactly on the boundary (boundary counts as inside)', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, { latitude: 8.484, longitude: 124.657 }));
      expect(res.status).toBe(201);
    });

    it('evaluates the check-in against the geofence of the token’s event', async () => {
      const eventB = await createEvent(organizerId, { geofence: VENUE_B });
      const qr = await createQrToken(eventB.id);
      const insideA = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A));
      expect(insideA.body.error.code).toBe('OUTSIDE_GEOFENCE');
      const insideB = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_B));
      expect(insideB.status).toBe(201);
    });

    it.each([
      ['latitude out of range', { latitude: 91 }],
      ['longitude out of range', { longitude: -181 }],
      ['latitude as string', { latitude: '8.485' }],
      ['missing longitude', { longitude: undefined }],
      ['negative accuracy', { accuracy: -1 }],
      ['missing accuracy', { accuracy: undefined }],
      ['missing timestamp', { locationTimestamp: undefined }],
      ['unparseable timestamp', { locationTimestamp: 'yesterday-ish' }],
    ])('rejects invalid location: %s', async (_n, override) => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, override));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_LOCATION');
    });

    it('rejects insufficient GPS accuracy using the event limit', async () => {
      const event = await createEvent(organizerId, { gpsAccuracyLimit: 30 });
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { accuracy: 45.5 }));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('LOW_GPS_ACCURACY');
      const ok = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { accuracy: 30 }));
      expect(ok.status).toBe(201);
    });

    it('rejects stale and future-dated location readings', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const stale = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { locationTimestamp: new Date(Date.now() - 10 * 60_000).toISOString() }));
      expect(stale.status).toBe(422);
      expect(stale.body.error.code).toBe('STALE_LOCATION');
      const future = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { locationTimestamp: Date.now() + 5 * 60_000 }));
      expect(future.body.error.code).toBe('STALE_LOCATION');
      const epoch = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { locationTimestamp: Date.now() - 5000 }));
      expect(epoch.status).toBe(201);
    });

    it('rejects mock locations by default and flags them when the policy allows', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { isMocked: true }));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('MOCK_LOCATION_DETECTED');

      await prisma.systemSetting.update({ where: { id: 1 }, data: { rejectMockLocations: false } });
      const allowed = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData, INSIDE_A, { isMocked: true }));
      expect(allowed.status).toBe(201);
      expect(allowed.body.data.attendance.mockLocation).toBe(true);
    });

    it('never trusts a client-supplied verification result', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      const res = await api()
        .post(URL)
        .set(auth(attendeeToken))
        .send(checkInBody(qr.qrData, OUTSIDE_A, { result: 'ACCEPTED', insideGeofence: true, verificationStatus: 'GPS_VERIFIED' }));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('OUTSIDE_GEOFENCE');
    });
  });

  describe('authorization', () => {
    it('requires authentication', async () => {
      const res = await api().post(URL).send({});
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('only attendees can check in', async () => {
      const org = await createUser({ role: 'ORGANIZER' });
      const res = await api().post(URL).set(auth(await tokenFor(org.email))).send({});
      expect(res.status).toBe(403);
    });

    it('rejects inactive accounts even with a valid access token', async () => {
      const event = await createEvent(organizerId);
      const qr = await createQrToken(event.id);
      await prisma.user.update({ where: { id: attendeeId }, data: { status: 'INACTIVE' } });
      const res = await api().post(URL).set(auth(attendeeToken)).send(checkInBody(qr.qrData));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    });
  });
});
