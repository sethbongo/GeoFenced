import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma.js';
import { parseQrPayload } from '../../src/modules/qr-tokens/qr.logic.js';
import { sha256 } from '../../src/utils/crypto.js';
import { api, auth, checkInBody, createEvent, resetDb, userWithToken, VENUE_A } from '../helpers/factories.js';

const H = 3600_000;

describe('Geofences', () => {
  let org: Awaited<ReturnType<typeof userWithToken>>;
  let other: Awaited<ReturnType<typeof userWithToken>>;
  let attendee: Awaited<ReturnType<typeof userWithToken>>;

  beforeEach(async () => {
    await resetDb();
    [org, other, attendee] = await Promise.all([userWithToken('ORGANIZER'), userWithToken('ORGANIZER'), userWithToken('ATTENDEE')]);
  });

  it('creates, reads back and updates a geofence', async () => {
    const e = await createEvent(org.user.id, { status: 'DRAFT', geofence: null });
    expect((await api().get(`/api/v1/events/${e.id}/geofence`).set(auth(org.token))).status).toBe(404);
    const open = { type: 'Polygon', coordinates: [VENUE_A.coordinates[0].slice(0, 4)] };
    const created = await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(org.token)).send({ boundary: open });
    expect(created.status).toBe(201);
    expect(created.body.data.gpsAccuracyLimit).toBe(30);
    expect(created.body.data.boundary.coordinates[0]).toHaveLength(5);
    const updated = await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(org.token)).send({ boundary: VENUE_A, gpsAccuracyLimit: 50 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.gpsAccuracyLimit).toBe(50);
    const read = await api().get(`/api/v1/events/${e.id}/geofence`).set(auth(org.token));
    expect(read.body.data.boundary).toEqual(VENUE_A);
    expect(await prisma.auditLog.count({ where: { action: { in: ['GEOFENCE_CREATED', 'GEOFENCE_UPDATED'] } } })).toBe(2);
  });

  it('rejects invalid geofences', async () => {
    const e = await createEvent(org.user.id, { status: 'DRAFT', geofence: null });
    const twoPoints = await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(org.token)).send({ boundary: { type: 'Polygon', coordinates: [[[1, 1], [1.001, 1], [1, 1]]] } });
    expect(twoPoints.status).toBe(422);
    expect(twoPoints.body.error.code).toBe('INVALID_GEOFENCE');
    const badLimit = await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(org.token)).send({ boundary: VENUE_A, gpsAccuracyLimit: 1 });
    expect(badLimit.status).toBe(422);
    expect(await prisma.geofence.count()).toBe(0);
  });

  it('enforces ownership and role on geofence changes', async () => {
    const e = await createEvent(org.user.id, { status: 'DRAFT', geofence: null });
    expect((await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(other.token)).send({ boundary: VENUE_A })).status).toBe(403);
    expect((await api().put(`/api/v1/events/${e.id}/geofence`).set(auth(attendee.token)).send({ boundary: VENUE_A })).status).toBe(403);
  });

  it('lets attendees view the venue boundary of visible events only', async () => {
    const draft = await createEvent(org.user.id, { status: 'DRAFT' });
    const active = await createEvent(org.user.id, { status: 'ACTIVE' });
    expect((await api().get(`/api/v1/events/${draft.id}/geofence`).set(auth(attendee.token))).status).toBe(404);
    expect((await api().get(`/api/v1/events/${active.id}/geofence`).set(auth(attendee.token))).status).toBe(200);
    expect((await api().get(`/api/v1/events/${active.id}/geofence`).set(auth(other.token))).status).toBe(403);
  });

  it('removes a geofence only while the event is a draft', async () => {
    const draft = await createEvent(org.user.id, { status: 'DRAFT' });
    expect((await api().delete(`/api/v1/events/${draft.id}/geofence`).set(auth(org.token))).status).toBe(204);
    expect((await api().delete(`/api/v1/events/${draft.id}/geofence`).set(auth(org.token))).status).toBe(404);
    const active = await createEvent(org.user.id, { status: 'ACTIVE' });
    expect((await api().delete(`/api/v1/events/${active.id}/geofence`).set(auth(org.token))).status).toBe(409);
    const done = await createEvent(org.user.id, { status: 'COMPLETED' });
    expect((await api().put(`/api/v1/events/${done.id}/geofence`).set(auth(org.token)).send({ boundary: VENUE_A })).status).toBe(409);
  });
});

describe('QR tokens', () => {
  let org: Awaited<ReturnType<typeof userWithToken>>;
  let attendee: Awaited<ReturnType<typeof userWithToken>>;

  beforeEach(async () => {
    await resetDb();
    [org, attendee] = await Promise.all([userWithToken('ORGANIZER'), userWithToken('ATTENDEE')]);
  });

  it('issues a time-bound token, storing only its hash', async () => {
    const e = await createEvent(org.user.id);
    const res = await api().post(`/api/v1/events/${e.id}/qr-tokens`).set(auth(org.token));
    expect(res.status).toBe(201);
    const parsed = parseQrPayload(res.body.data.qrData);
    expect(parsed?.eventId).toBe(e.id);
    const ttl = new Date(res.body.data.expiresAt).getTime() - new Date(res.body.data.issuedAt).getTime();
    expect(ttl).toBeGreaterThan(29_000);
    expect(ttl).toBeLessThanOrEqual(30_000);
    const stored = await prisma.qrToken.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(stored.tokenHash).toBe(sha256(parsed!.token));
    expect(JSON.stringify(stored)).not.toContain(parsed!.token);

    const ok = await api().post('/api/v1/attendance/check-in').set(auth(attendee.token)).send(checkInBody(res.body.data.qrData));
    expect(ok.status).toBe(201);
  });

  it('never issues tokens that outlive the attendance window', async () => {
    const e = await createEvent(org.user.id, { attendanceEnd: new Date(Date.now() + 10_000) });
    const res = await api().post(`/api/v1/events/${e.id}/qr-tokens`).set(auth(org.token));
    expect(new Date(res.body.data.expiresAt).getTime()).toBeLessThanOrEqual(e.attendanceEnd.getTime());
  });

  it('refuses to issue tokens when attendance is not open', async () => {
    const closed = await createEvent(org.user.id, { attendanceStart: new Date(Date.now() - 2 * H), attendanceEnd: new Date(Date.now() - H) });
    expect((await api().post(`/api/v1/events/${closed.id}/qr-tokens`).set(auth(org.token))).body.error.code).toBe('ATTENDANCE_WINDOW_CLOSED');
    const draft = await createEvent(org.user.id, { status: 'DRAFT' });
    expect((await api().post(`/api/v1/events/${draft.id}/qr-tokens`).set(auth(org.token))).body.error.code).toBe('EVENT_NOT_ACCEPTING');
    const noFence = await createEvent(org.user.id, { geofence: null });
    expect((await api().post(`/api/v1/events/${noFence.id}/qr-tokens`).set(auth(org.token))).body.error.code).toBe('GEOFENCE_REQUIRED');
  });

  it('reports the current token and revokes active tokens', async () => {
    const e = await createEvent(org.user.id);
    const none = await api().get(`/api/v1/events/${e.id}/qr-tokens/current`).set(auth(org.token));
    expect(none.body.data).toMatchObject({ active: false, acceptingAttendance: true, ttlSeconds: 30 });
    const issued = await api().post(`/api/v1/events/${e.id}/qr-tokens`).set(auth(org.token));
    const current = await api().get(`/api/v1/events/${e.id}/qr-tokens/current`).set(auth(org.token));
    expect(current.body.data.active).toBe(true);
    expect(current.body.data.token.id).toBe(issued.body.data.id);
    expect(current.body.data.token.qrData).toBeUndefined();

    const revoked = await api().post(`/api/v1/events/${e.id}/qr-tokens/revoke`).set(auth(org.token));
    expect(revoked.body.data.revoked).toBe(1);
    const rejected = await api().post('/api/v1/attendance/check-in').set(auth(attendee.token)).send(checkInBody(issued.body.data.qrData));
    expect(rejected.body.error.code).toBe('QR_REVOKED');
  });

  it('forbids attendees and other organizers from generating QR codes', async () => {
    const e = await createEvent(org.user.id);
    const other = await userWithToken('ORGANIZER');
    expect((await api().post(`/api/v1/events/${e.id}/qr-tokens`).set(auth(attendee.token))).status).toBe(403);
    expect((await api().post(`/api/v1/events/${e.id}/qr-tokens`).set(auth(other.token))).status).toBe(403);
    expect((await api().get(`/api/v1/events/${e.id}/qr-tokens/current`).set(auth(attendee.token))).status).toBe(403);
  });
});
