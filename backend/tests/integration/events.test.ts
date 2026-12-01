import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma.js';
import { syncEventStatuses } from '../../src/services/event-status.service.js';
import { api, auth, createEvent, createUser, resetDb, userWithToken, VENUE_A } from '../helpers/factories.js';

const H = 3600_000;
function eventBody(overrides: Record<string, unknown> = {}) {
  const start = Date.now() + 24 * H;
  return {
    title: 'Research Colloquium 2026',
    description: 'Annual research colloquium of the College of Information Technology.',
    category: 'Seminar',
    startTime: new Date(start).toISOString(),
    endTime: new Date(start + 3 * H).toISOString(),
    attendanceStart: new Date(start - 0.5 * H).toISOString(),
    attendanceEnd: new Date(start + 1 * H).toISOString(),
    venueName: 'CITC Auditorium',
    venueAddress: 'Main Campus',
    expectedAttendees: 120,
    ...overrides,
  };
}

describe('Events', () => {
  let org: { token: string; user: { id: string } };
  let otherOrg: { token: string; user: { id: string } };
  let admin: { token: string; user: { id: string } };
  let attendee: { token: string; user: { id: string } };

  beforeEach(async () => {
    await resetDb();
    [org, otherOrg, admin, attendee] = await Promise.all([
      userWithToken('ORGANIZER'),
      userWithToken('ORGANIZER'),
      userWithToken('ADMIN'),
      userWithToken('ATTENDEE'),
    ]);
  });

  describe('create', () => {
    it('lets an organizer create a draft event owned by them', async () => {
      const res = await api().post('/api/v1/events').set(auth(org.token)).send(eventBody());
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: 'DRAFT', organizerId: org.user.id, qrTtlSeconds: 30, hasGeofence: false });
      expect(await prisma.auditLog.count({ where: { action: 'EVENT_CREATED' } })).toBe(1);
    });

    it('validates schedule rules', async () => {
      const res = await api()
        .post('/api/v1/events')
        .set(auth(org.token))
        .send(eventBody({ endTime: new Date(Date.now()).toISOString(), attendanceStart: new Date(Date.now() + 100 * H).toISOString() }));
      expect(res.status).toBe(422);
      const fields = res.body.error.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['endTime', 'attendanceEnd']));
    });

    it('validates required fields, category and QR TTL bounds', async () => {
      const res = await api().post('/api/v1/events').set(auth(org.token)).send(eventBody({ title: '', category: 'Party', qrTtlSeconds: 5 }));
      expect(res.status).toBe(422);
      const fields = res.body.error.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['title', 'category', 'qrTtlSeconds']));
    });

    it('allows an admin to assign an organizer, but not an organizer', async () => {
      const assigned = await api().post('/api/v1/events').set(auth(admin.token)).send(eventBody({ organizerId: org.user.id }));
      expect(assigned.body.data.organizerId).toBe(org.user.id);
      const denied = await api().post('/api/v1/events').set(auth(org.token)).send(eventBody({ organizerId: otherOrg.user.id }));
      expect(denied.status).toBe(403);
      const badTarget = await api().post('/api/v1/events').set(auth(admin.token)).send(eventBody({ organizerId: attendee.user.id }));
      expect(badTarget.status).toBe(422);
    });

    it('forbids attendees from creating events', async () => {
      expect((await api().post('/api/v1/events').set(auth(attendee.token)).send(eventBody())).status).toBe(403);
    });
  });

  describe('list and read', () => {
    it('scopes lists by role', async () => {
      await createEvent(org.user.id, { status: 'DRAFT', title: 'Org Draft' });
      await createEvent(org.user.id, { status: 'PUBLISHED', title: 'Org Published', startTime: new Date(Date.now() + 2 * H), endTime: new Date(Date.now() + 4 * H), attendanceStart: new Date(Date.now() + 2 * H), attendanceEnd: new Date(Date.now() + 3 * H) });
      await createEvent(otherOrg.user.id, { status: 'ACTIVE', title: 'Other Active' });
      await createEvent(otherOrg.user.id, { status: 'CANCELLED', title: 'Other Cancelled' });

      const mine = await api().get('/api/v1/events').set(auth(org.token));
      expect(mine.body.data.map((e: { title: string }) => e.title).sort()).toEqual(['Org Draft', 'Org Published']);
      const all = await api().get('/api/v1/events').set(auth(admin.token));
      expect(all.body.meta.total).toBe(4);
      const visible = await api().get('/api/v1/events').set(auth(attendee.token));
      expect(visible.body.data.map((e: { title: string }) => e.title).sort()).toEqual(['Org Published', 'Other Active']);
      expect(visible.body.data[0]).toHaveProperty('myAttendance');
    });

    it('supports search, status/category filters, date range, sorting and pagination', async () => {
      await createEvent(org.user.id, { title: 'Alpha Workshop', status: 'DRAFT' });
      await createEvent(org.user.id, { title: 'Beta Seminar', status: 'ACTIVE' });
      await createEvent(org.user.id, { title: 'Gamma Forum', status: 'ACTIVE' });
      const search = await api().get('/api/v1/events?search=beta').set(auth(org.token));
      expect(search.body.data).toHaveLength(1);
      const status = await api().get('/api/v1/events?status=ACTIVE&sortBy=title&sortOrder=asc').set(auth(org.token));
      expect(status.body.data.map((e: { title: string }) => e.title)).toEqual(['Beta Seminar', 'Gamma Forum']);
      const paged = await api().get('/api/v1/events?page=2&pageSize=2&sortBy=title&sortOrder=asc').set(auth(org.token));
      expect(paged.body.data.map((e: { title: string }) => e.title)).toEqual(['Gamma Forum']);
      const today = new Date(Date.now() + 8 * H).toISOString().slice(0, 10);
      const ranged = await api().get(`/api/v1/events?from=2000-01-01&to=2000-01-02&category=Seminar`).set(auth(org.token));
      expect(ranged.body.data).toHaveLength(0);
      expect((await api().get(`/api/v1/events?from=${today}`).set(auth(org.token))).status).toBe(200);
      expect((await api().get('/api/v1/events/categories').set(auth(org.token))).body.data).toContain('Seminar');
    });

    it('enforces ownership and visibility on GET /events/:id', async () => {
      const draft = await createEvent(org.user.id, { status: 'DRAFT' });
      const active = await createEvent(org.user.id, { status: 'ACTIVE' });
      expect((await api().get(`/api/v1/events/${draft.id}`).set(auth(org.token))).status).toBe(200);
      expect((await api().get(`/api/v1/events/${draft.id}`).set(auth(otherOrg.token))).status).toBe(403);
      expect((await api().get(`/api/v1/events/${draft.id}`).set(auth(attendee.token))).status).toBe(404);
      const seen = await api().get(`/api/v1/events/${active.id}`).set(auth(attendee.token));
      expect(seen.status).toBe(200);
      expect(seen.body.data.myAttendance).toBeNull();
      expect(seen.body.data.attendanceCount).toBeUndefined();
      expect((await api().get('/api/v1/events/00000000-0000-4000-8000-000000000000').set(auth(admin.token))).status).toBe(404);
    });
  });

  describe('update', () => {
    it('updates own event and validates merged schedule', async () => {
      const e = await createEvent(org.user.id, { status: 'DRAFT' });
      const res = await api().patch(`/api/v1/events/${e.id}`).set(auth(org.token)).send({ title: 'Renamed Event', qrTtlSeconds: 45 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ title: 'Renamed Event', qrTtlSeconds: 45 });
      const bad = await api().patch(`/api/v1/events/${e.id}`).set(auth(org.token)).send({ endTime: new Date(e.startTime.getTime() - H).toISOString() });
      expect(bad.status).toBe(422);
    });

    it('blocks editing other organizers’ events and locked events', async () => {
      const e = await createEvent(org.user.id, { status: 'DRAFT' });
      expect((await api().patch(`/api/v1/events/${e.id}`).set(auth(otherOrg.token)).send({ title: 'Hijacked' })).status).toBe(403);
      expect((await api().patch(`/api/v1/events/${e.id}`).set(auth(admin.token)).send({ title: 'Admin Edit' })).status).toBe(200);
      const done = await createEvent(org.user.id, { status: 'COMPLETED' });
      expect((await api().patch(`/api/v1/events/${done.id}`).set(auth(org.token)).send({ title: 'Too Late' })).status).toBe(409);
    });
  });

  describe('status management', () => {
    it('requires a geofence to publish', async () => {
      const e = await createEvent(org.user.id, { status: 'DRAFT', geofence: null });
      const res = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'PUBLISHED' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('GEOFENCE_REQUIRED');
    });

    it('publishes, then cancels with a reason, and revokes QR tokens', async () => {
      const e = await createEvent(org.user.id, {
        status: 'DRAFT',
        startTime: new Date(Date.now() + 2 * H), endTime: new Date(Date.now() + 4 * H),
        attendanceStart: new Date(Date.now() + 2 * H), attendanceEnd: new Date(Date.now() + 3 * H),
      });
      const pub = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'PUBLISHED' });
      expect(pub.status).toBe(200);
      expect(pub.body.data.status).toBe('PUBLISHED');
      const noReason = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'CANCELLED' });
      expect(noReason.status).toBe(422);
      const cancelled = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'CANCELLED', reason: 'Typhoon signal no. 2' });
      expect(cancelled.body.data.status).toBe('CANCELLED');
      const again = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'PUBLISHED' });
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('INVALID_STATUS_TRANSITION');
      expect(await prisma.auditLog.count({ where: { action: { in: ['EVENT_PUBLISHED', 'EVENT_CANCELLED'] } } })).toBe(2);
    });

    it('refuses to publish when the attendance window is already over', async () => {
      const e = await createEvent(org.user.id, { status: 'DRAFT', attendanceStart: new Date(Date.now() - 2 * H), attendanceEnd: new Date(Date.now() - H) });
      const res = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'PUBLISHED' });
      expect(res.body.error.code).toBe('SCHEDULE_IN_PAST');
    });

    it('prevents returning to draft once attendance exists', async () => {
      const e = await createEvent(org.user.id, { status: 'PUBLISHED', startTime: new Date(Date.now() + 2 * H), endTime: new Date(Date.now() + 4 * H), attendanceStart: new Date(Date.now() + 2 * H), attendanceEnd: new Date(Date.now() + 3 * H) });
      const att = await createUser();
      await prisma.attendanceRecord.create({ data: { eventId: e.id, attendeeId: att.id, verificationMethod: 'MANUAL_OVERRIDE', geofenceResult: 'NOT_CHECKED', source: 'WEB_MANUAL' } });
      const res = await api().patch(`/api/v1/events/${e.id}/status`).set(auth(org.token)).send({ status: 'DRAFT' });
      expect(res.body.error.code).toBe('HAS_ATTENDANCE');
    });

    it('applies schedule-driven transitions automatically', async () => {
      const toActivate = await createEvent(org.user.id, { status: 'PUBLISHED' });
      const toComplete = await createEvent(org.user.id, { status: 'ACTIVE', startTime: new Date(Date.now() - 5 * H), endTime: new Date(Date.now() - 2 * H), attendanceStart: new Date(Date.now() - 5 * H), attendanceEnd: new Date(Date.now() - 4 * H) });
      const read = await api().get(`/api/v1/events/${toActivate.id}`).set(auth(org.token));
      expect(read.body.data.status).toBe('ACTIVE');
      expect(read.body.data.storedStatus).toBe('PUBLISHED');
      expect(await syncEventStatuses()).toBe(2);
      expect((await prisma.event.findUniqueOrThrow({ where: { id: toActivate.id } })).status).toBe('ACTIVE');
      expect((await prisma.event.findUniqueOrThrow({ where: { id: toComplete.id } })).status).toBe('COMPLETED');
    });
  });

  describe('delete', () => {
    it('soft-deletes draft events only and protects history', async () => {
      const draft = await createEvent(org.user.id, { status: 'DRAFT' });
      expect((await api().delete(`/api/v1/events/${draft.id}`).set(auth(otherOrg.token))).status).toBe(403);
      expect((await api().delete(`/api/v1/events/${draft.id}`).set(auth(org.token))).status).toBe(204);
      expect((await prisma.event.findUniqueOrThrow({ where: { id: draft.id } })).deletedAt).not.toBeNull();
      expect((await api().get(`/api/v1/events/${draft.id}`).set(auth(org.token))).status).toBe(404);

      const active = await createEvent(org.user.id, { status: 'ACTIVE' });
      expect((await api().delete(`/api/v1/events/${active.id}`).set(auth(org.token))).body.error.code).toBe('EVENT_NOT_DELETABLE');

      const cancelled = await createEvent(org.user.id, { status: 'CANCELLED' });
      const att = await createUser();
      await prisma.attendanceRecord.create({ data: { eventId: cancelled.id, attendeeId: att.id, verificationMethod: 'MANUAL_OVERRIDE', geofenceResult: 'NOT_CHECKED', source: 'WEB_MANUAL' } });
      expect((await api().delete(`/api/v1/events/${cancelled.id}`).set(auth(org.token))).body.error.code).toBe('HAS_ATTENDANCE');
    });

    it('protects attendance history at the database level (ON DELETE RESTRICT)', async () => {
      const e = await createEvent(org.user.id, { geofence: VENUE_A });
      const att = await createUser();
      await prisma.attendanceRecord.create({ data: { eventId: e.id, attendeeId: att.id, verificationMethod: 'MANUAL_OVERRIDE', geofenceResult: 'NOT_CHECKED', source: 'WEB_MANUAL' } });
      await expect(prisma.user.delete({ where: { id: att.id } })).rejects.toThrow();
    });
  });
});
