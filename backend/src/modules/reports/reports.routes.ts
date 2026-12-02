import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser, type AuthUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { getManageableEvent, manageableEventFilter } from '../../services/event-access.service.js';
import { computeEffectiveStatus } from '../../services/event-status.service.js';
import { toCsv } from '../../utils/csv.js';
import { formatManila, manilaDateKey, manilaDayStart } from '../../utils/time.js';
import { parseQuery } from '../../utils/validation.js';
import type { Prisma } from '../../generated/prisma/client.js';

const DAY = 86400_000;

const summaryQuery = z.object({
  eventId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

const eventQuery = z.object({ eventId: z.uuid() });

const exportQuery = summaryQuery.extend({
  type: z.enum(['attendance', 'attempts']).default('attendance'),
  status: z.enum(['PRESENT', 'REVOKED']).optional(),
  method: z.enum(['GPS_VERIFIED', 'MANUAL_OVERRIDE']).optional(),
});

function range(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return { ...(from ? { gte: manilaDayStart(from) } : {}), ...(to ? { lt: new Date(manilaDayStart(to).getTime() + DAY) } : {}) };
}

const pct = (num: number, den: number | null) => (den && den > 0 ? Math.round((num / den) * 1000) / 10 : null);

async function scopedEvents(user: AuthUser, eventId?: string) {
  if (eventId) await getManageableEvent(user, eventId);
  return prisma.event.findMany({
    where: { deletedAt: null, ...manageableEventFilter(user), ...(eventId ? { id: eventId } : {}) },
    select: { id: true, title: true, startTime: true, endTime: true, attendanceStart: true, attendanceEnd: true, status: true, expectedAttendees: true, venueName: true },
    orderBy: { startTime: 'desc' },
  });
}

export async function buildSummary(user: AuthUser, q: z.infer<typeof summaryQuery>) {
  const events = await scopedEvents(user, q.eventId);
  const ids = events.map((e) => e.id);
  const checkInRange = range(q.from, q.to);
  const recordWhere: Prisma.AttendanceRecordWhereInput = { eventId: { in: ids }, ...(checkInRange ? { checkInTime: checkInRange } : {}) };
  const attemptWhere: Prisma.AttendanceAttemptWhereInput = { eventId: { in: ids }, ...(checkInRange ? { attemptedAt: checkInRange } : {}) };

  const [recordGroups, attemptGroups, reasonGroups, registeredAttendees, recordTimes, rejectedTimes, uniqueAttendees] = await Promise.all([
    prisma.attendanceRecord.groupBy({ by: ['eventId', 'status', 'verificationMethod'], where: recordWhere, _count: { _all: true } }),
    prisma.attendanceAttempt.groupBy({ by: ['eventId', 'result'], where: attemptWhere, _count: { _all: true } }),
    prisma.attendanceAttempt.groupBy({ by: ['rejectionReason'], where: { ...attemptWhere, result: 'REJECTED' }, _count: { _all: true } }),
    prisma.user.count({ where: { role: 'ATTENDEE', status: 'ACTIVE' } }),
    prisma.attendanceRecord.findMany({ where: { ...recordWhere, status: 'PRESENT' }, select: { checkInTime: true } }),
    prisma.attendanceAttempt.findMany({ where: { ...attemptWhere, result: 'REJECTED' }, select: { attemptedAt: true } }),
    prisma.attendanceRecord.groupBy({ by: ['attendeeId'], where: { ...recordWhere, status: 'PRESENT' } }),
  ]);
  const duplicateGroups = await prisma.attendanceAttempt.groupBy({
    by: ['eventId'],
    where: { ...attemptWhere, rejectionReason: 'DUPLICATE_ATTENDANCE' },
    _count: { _all: true },
  });

  const byEvent = events.map((e) => {
    const recs = recordGroups.filter((g) => g.eventId === e.id);
    const present = recs.filter((g) => g.status === 'PRESENT');
    const accepted = present.reduce((s, g) => s + g._count._all, 0);
    const gpsVerified = present.filter((g) => g.verificationMethod === 'GPS_VERIFIED').reduce((s, g) => s + g._count._all, 0);
    const revoked = recs.filter((g) => g.status === 'REVOKED').reduce((s, g) => s + g._count._all, 0);
    const rejected = attemptGroups.find((g) => g.eventId === e.id && g.result === 'REJECTED')?._count._all ?? 0;
    const duplicates = duplicateGroups.find((g) => g.eventId === e.id)?._count._all ?? 0;
    return {
      eventId: e.id,
      title: e.title,
      venueName: e.venueName,
      startTime: e.startTime,
      status: computeEffectiveStatus(e),
      expectedAttendees: e.expectedAttendees,
      accepted,
      gpsVerified,
      manualOverride: accepted - gpsVerified,
      revoked,
      rejectedAttempts: rejected,
      duplicateAttempts: duplicates,
      attendancePercentage: pct(accepted, e.expectedAttendees),
    };
  });

  const sum = (k: keyof (typeof byEvent)[number]) => byEvent.reduce((s, e) => s + (Number(e[k]) || 0), 0);
  const expectedEvents = byEvent.filter((e) => e.expectedAttendees);
  const expectedTotal = expectedEvents.reduce((s, e) => s + (e.expectedAttendees ?? 0), 0);
  const acceptedForExpected = expectedEvents.reduce((s, e) => s + e.accepted, 0);
  const acceptedAttempts = attemptGroups.filter((g) => g.result === 'ACCEPTED').reduce((s, g) => s + g._count._all, 0);
  const rejectedAttempts = sum('rejectedAttempts');

  const dateMap = new Map<string, { date: string; accepted: number; rejected: number }>();
  const bump = (d: Date, key: 'accepted' | 'rejected') => {
    const k = manilaDateKey(d);
    const row = dateMap.get(k) ?? { date: k, accepted: 0, rejected: 0 };
    row[key] += 1;
    dateMap.set(k, row);
  };
  recordTimes.forEach((r) => bump(r.checkInTime, 'accepted'));
  rejectedTimes.forEach((r) => bump(r.attemptedAt, 'rejected'));

  return {
    filters: q,
    totals: {
      events: events.length,
      acceptedAttendance: sum('accepted'),
      gpsVerified: sum('gpsVerified'),
      manualOverride: sum('manualOverride'),
      revoked: sum('revoked'),
      uniqueAttendees: uniqueAttendees.length,
      acceptedAttempts,
      rejectedAttempts,
      duplicateAttempts: sum('duplicateAttempts'),
      totalAttempts: acceptedAttempts + rejectedAttempts,
      registeredAttendees,
      expectedAttendees: expectedTotal || null,
      attendancePercentage: pct(acceptedForExpected, expectedTotal),
      acceptanceRate: pct(acceptedAttempts, acceptedAttempts + rejectedAttempts),
    },
    rejectionReasons: reasonGroups
      .map((g) => ({ reason: g.rejectionReason, count: g._count._all }))
      .sort((a, b) => b.count - a.count),
    byEvent,
    byDate: [...dateMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export const reportsRouter = Router();
reportsRouter.use(authenticate, authorize('ADMIN', 'ORGANIZER'));

reportsRouter.get('/attendance-summary', async (req, res) => {
  const q = parseQuery(summaryQuery, req.query);
  res.json({ data: await buildSummary(currentUser(req), q) });
});

reportsRouter.get('/event-attendance', async (req, res) => {
  const user = currentUser(req);
  const { eventId } = parseQuery(eventQuery, req.query);
  const event = await getManageableEvent(user, eventId);
  const [summary, records] = await Promise.all([
    buildSummary(user, { eventId }),
    prisma.attendanceRecord.findMany({
      where: { eventId },
      orderBy: { checkInTime: 'asc' },
      select: {
        id: true, checkInTime: true, verificationMethod: true, status: true, geofenceResult: true, gpsAccuracy: true, source: true, overrideReason: true,
        attendee: { select: { id: true, fullName: true, studentNumber: true } },
      },
    }),
  ]);
  res.json({
    data: {
      event: { ...event, status: computeEffectiveStatus(event) },
      summary: summary.totals,
      rejectionReasons: summary.rejectionReasons,
      byDate: summary.byDate,
      attendees: records.map((r) => ({ ...r, attendanceDate: manilaDateKey(r.checkInTime) })),
    },
  });
});

/** CSV export. Precise coordinates are excluded to limit personal data exposure (RA 10173 data minimisation). */
reportsRouter.get('/attendance-export', async (req, res) => {
  const user = currentUser(req);
  const q = parseQuery(exportQuery, req.query);
  const events = await scopedEvents(user, q.eventId);
  const ids = events.map((e) => e.id);
  const r = range(q.from, q.to);
  let csv: string;
  let rowCount: number;

  if (q.type === 'attempts') {
    const attempts = await prisma.attendanceAttempt.findMany({
      where: { eventId: { in: ids }, ...(r ? { attemptedAt: r } : {}) },
      orderBy: { attemptedAt: 'asc' },
      include: { event: { select: { title: true } }, attendee: { select: { fullName: true, studentNumber: true } } },
    });
    rowCount = attempts.length;
    csv = toCsv(
      ['Event', 'Attendee Name', 'Student Number', 'Attempted At (Asia/Manila)', 'Result', 'Rejection Reason', 'Geofence Result', 'GPS Accuracy (m)', 'Mock Location Reported', 'Response Time (ms)'],
      attempts.map((a) => [
        a.event?.title ?? '', a.attendee.fullName, a.attendee.studentNumber ?? '', formatManila(a.attemptedAt), a.result, a.rejectionReason ?? '',
        a.geofenceResult, a.gpsAccuracy !== null ? a.gpsAccuracy.toFixed(1) : '', a.mockLocation ? 'Yes' : 'No', a.responseTimeMs ?? '',
      ]),
    );
  } else {
    const records = await prisma.attendanceRecord.findMany({
      where: {
        eventId: { in: ids },
        ...(r ? { checkInTime: r } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.method ? { verificationMethod: q.method } : {}),
      },
      orderBy: [{ event: { startTime: 'asc' } }, { checkInTime: 'asc' }],
      include: {
        event: { select: { title: true, startTime: true, venueName: true } },
        attendee: { select: { fullName: true, studentNumber: true } },
        overriddenBy: { select: { fullName: true } },
      },
    });
    rowCount = records.length;
    csv = toCsv(
      ['Attendance ID', 'Event', 'Event Start (Asia/Manila)', 'Venue', 'Attendee Name', 'Student Number', 'Attendance Date', 'Check-in Time (Asia/Manila)', 'Verification Method', 'Status', 'Geofence Result', 'GPS Accuracy (m)', 'Source', 'Override Reason', 'Overridden By', 'Overridden At (Asia/Manila)'],
      records.map((rec) => [
        rec.id, rec.event.title, formatManila(rec.event.startTime), rec.event.venueName, rec.attendee.fullName, rec.attendee.studentNumber ?? '',
        manilaDateKey(rec.checkInTime), formatManila(rec.checkInTime), rec.verificationMethod, rec.status, rec.geofenceResult,
        rec.gpsAccuracy !== null ? rec.gpsAccuracy.toFixed(1) : '', rec.source, rec.overrideReason ?? '', rec.overriddenBy?.fullName ?? '', formatManila(rec.overriddenAt),
      ]),
    );
  }

  await audit({
    userId: user.id,
    action: 'REPORT_EXPORTED',
    entityType: q.eventId ? 'EVENT' : 'REPORT',
    entityId: q.eventId ?? null,
    description: `Exported ${rowCount} ${q.type} row(s) as CSV`,
    metadata: { ...q },
  });
  const stamp = manilaDateKey(new Date());
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="geoattend-${q.type}-${stamp}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv);
});
