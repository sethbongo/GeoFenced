import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser, type AuthUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { getManageableEvent, manageableEventFilter } from '../../services/event-access.service.js';
import { computeEffectiveStatus } from '../../services/event-status.service.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/errors.js';
import { pageArgs, pageMeta, paginationSchema } from '../../utils/pagination.js';
import { manilaDateKey, manilaDayStart } from '../../utils/time.js';
import { cleanString, parseBody, parseId, parseQuery } from '../../utils/validation.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { checkIn } from './check-in.service.js';

const DAY = 86400_000;

const recordInclude = {
  event: { select: { id: true, title: true, venueName: true, startTime: true, endTime: true, organizerId: true, status: true } },
  attendee: { select: { id: true, fullName: true, email: true, studentNumber: true } },
  overriddenBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AttendanceRecordInclude;

type RecordWithRelations = Prisma.AttendanceRecordGetPayload<{ include: typeof recordInclude }>;

export function serializeRecord(r: RecordWithRelations) {
  return { ...r, attendanceDate: manilaDateKey(r.checkInTime) };
}

const listQuery = z.object({
  ...paginationSchema,
  eventId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['PRESENT', 'REVOKED']).optional(),
  method: z.enum(['GPS_VERIFIED', 'MANUAL_OVERRIDE']).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sortBy: z.enum(['checkInTime', 'attendeeName', 'eventTitle']).default('checkInTime'),
});

const attemptsQuery = z.object({
  ...paginationSchema,
  eventId: z.uuid().optional(),
  result: z.enum(['ACCEPTED', 'REJECTED']).optional(),
  reason: z
    .enum([
      'INVALID_QR', 'QR_EXPIRED', 'QR_REVOKED', 'QR_EVENT_MISMATCH', 'EVENT_NOT_ACCEPTING', 'ATTENDANCE_WINDOW_CLOSED',
      'GEOFENCE_NOT_CONFIGURED', 'INVALID_LOCATION', 'LOW_GPS_ACCURACY', 'STALE_LOCATION', 'MOCK_LOCATION_DETECTED',
      'OUTSIDE_GEOFENCE', 'DUPLICATE_ATTENDANCE',
    ])
    .optional(),
  search: z.string().trim().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

const meQuery = z.object({ ...paginationSchema });

const checkInSchema = z.object({
  qrData: z.string().max(500).optional(),
  eventId: z.string().max(64).optional().nullable(),
  latitude: z.unknown().optional(),
  longitude: z.unknown().optional(),
  accuracy: z.unknown().optional(),
  locationTimestamp: z.unknown().optional(),
  isMocked: z.boolean().optional(),
});

const overrideSchema = z.object({
  status: z.enum(['PRESENT', 'REVOKED']),
  reason: cleanString(500, 5),
});

const manualSchema = z
  .object({
    eventId: z.uuid(),
    attendeeId: z.uuid().optional(),
    attendeeIdentifier: cleanString(254).optional(),
    reason: cleanString(500, 5),
  })
  .refine((v) => v.attendeeId || v.attendeeIdentifier, { message: 'Provide the attendee ID, email or student number.', path: ['attendeeIdentifier'] });

function dateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: manilaDayStart(from) } : {}),
    ...(to ? { lt: new Date(manilaDayStart(to).getTime() + DAY) } : {}),
  };
}

function attendeeSearch(search?: string): Prisma.UserWhereInput | undefined {
  if (!search) return undefined;
  return {
    OR: [
      { fullName: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { studentNumber: { contains: search, mode: 'insensitive' } },
    ],
  };
}

async function assertEventScope(user: AuthUser, eventId?: string) {
  if (eventId) await getManageableEvent(user, eventId);
}

const checkInLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.CHECKIN_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'TOO_MANY_REQUESTS', message: 'Too many check-in attempts. Please wait a minute and try again.' } });
  },
});

export const attendanceRouter = Router();
attendanceRouter.use(authenticate);

attendanceRouter.post('/check-in', authorize('ATTENDEE'), checkInLimiter, async (req, res) => {
  const startedAt = performance.now();
  const input = parseBody(checkInSchema, req.body);
  const result = await checkIn(currentUser(req), input, startedAt);
  res.status(201).json({ data: result });
});

attendanceRouter.get('/me', authorize('ATTENDEE'), async (req, res) => {
  const user = currentUser(req);
  const q = parseQuery(meQuery, req.query);
  const where = { attendeeId: user.id };
  const [total, records] = await prisma.$transaction([
    prisma.attendanceRecord.count({ where }),
    prisma.attendanceRecord.findMany({
      where,
      include: recordInclude,
      orderBy: { checkInTime: q.sortOrder },
      ...pageArgs(q.page, q.pageSize),
    }),
  ]);
  res.json({ data: records.map(serializeRecord), meta: pageMeta(q.page, q.pageSize, total) });
});

attendanceRouter.get('/attempts', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const q = parseQuery(attemptsQuery, req.query);
  await assertEventScope(user, q.eventId);
  const where: Prisma.AttendanceAttemptWhereInput = {
    ...(q.eventId ? { eventId: q.eventId } : user.role === 'ADMIN' ? {} : { event: manageableEventFilter(user) }),
    ...(q.result ? { result: q.result } : {}),
    ...(q.reason ? { rejectionReason: q.reason } : {}),
    ...(q.search ? { attendee: attendeeSearch(q.search) } : {}),
    ...(dateRange(q.from, q.to) ? { attemptedAt: dateRange(q.from, q.to) } : {}),
  };
  const [total, attempts] = await prisma.$transaction([
    prisma.attendanceAttempt.count({ where }),
    prisma.attendanceAttempt.findMany({
      where,
      include: {
        event: { select: { id: true, title: true } },
        attendee: { select: { id: true, fullName: true, email: true, studentNumber: true } },
      },
      orderBy: { attemptedAt: q.sortOrder },
      ...pageArgs(q.page, q.pageSize),
    }),
  ]);
  res.json({ data: attempts, meta: pageMeta(q.page, q.pageSize, total) });
});

attendanceRouter.get('/', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const q = parseQuery(listQuery, req.query);
  await assertEventScope(user, q.eventId);
  const where: Prisma.AttendanceRecordWhereInput = {
    ...(q.eventId ? { eventId: q.eventId } : user.role === 'ADMIN' ? {} : { event: manageableEventFilter(user) }),
    ...(q.status ? { status: q.status } : {}),
    ...(q.method ? { verificationMethod: q.method } : {}),
    ...(q.search ? { attendee: attendeeSearch(q.search) } : {}),
    ...(dateRange(q.from, q.to) ? { checkInTime: dateRange(q.from, q.to) } : {}),
  };
  const orderBy: Prisma.AttendanceRecordOrderByWithRelationInput =
    q.sortBy === 'attendeeName'
      ? { attendee: { fullName: q.sortOrder } }
      : q.sortBy === 'eventTitle'
        ? { event: { title: q.sortOrder } }
        : { checkInTime: q.sortOrder };
  const [total, records] = await prisma.$transaction([
    prisma.attendanceRecord.count({ where }),
    prisma.attendanceRecord.findMany({ where, include: recordInclude, orderBy, ...pageArgs(q.page, q.pageSize) }),
  ]);
  res.json({ data: records.map(serializeRecord), meta: pageMeta(q.page, q.pageSize, total) });
});

/** Manual attendance (e.g. attendee's phone failed). Always MANUAL_OVERRIDE, never GPS_VERIFIED; reason and actor are recorded. */
attendanceRouter.post('/manual', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const input = parseBody(manualSchema, req.body);
  const event = await getManageableEvent(user, input.eventId);
  const status = computeEffectiveStatus(event);
  if (status === 'DRAFT' || status === 'CANCELLED') throw conflict(`Attendance cannot be recorded for a ${status.toLowerCase()} event.`, 'EVENT_NOT_ACCEPTING');
  const identifier = input.attendeeIdentifier?.toLowerCase();
  const attendee = await prisma.user.findFirst({
    where: input.attendeeId
      ? { id: input.attendeeId }
      : { OR: [{ email: identifier }, { studentNumber: { equals: input.attendeeIdentifier, mode: 'insensitive' } }] },
  });
  if (!attendee || attendee.role !== 'ATTENDEE') {
    throw unprocessable('No attendee account matches the given identifier.', 'VALIDATION_ERROR', [{ field: 'attendeeIdentifier', message: 'Attendee not found.' }]);
  }
  const now = new Date();
  try {
    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.attendanceRecord.create({
        data: {
          eventId: event.id,
          attendeeId: attendee.id,
          checkInTime: now,
          verificationMethod: 'MANUAL_OVERRIDE',
          status: 'PRESENT',
          geofenceResult: 'NOT_CHECKED',
          source: 'WEB_MANUAL',
          overrideReason: input.reason,
          overriddenById: user.id,
          overriddenAt: now,
        },
        include: recordInclude,
      });
      await audit(
        {
          userId: user.id,
          action: 'ATTENDANCE_MANUAL_ADDED',
          entityType: 'ATTENDANCE',
          entityId: created.id,
          description: `Manually recorded attendance for ${attendee.fullName} at "${event.title}": ${input.reason}`,
          metadata: { eventId: event.id, attendeeId: attendee.id },
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ data: serializeRecord(record) });
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') throw conflict('This attendee already has an attendance record for the event.', 'DUPLICATE_ATTENDANCE');
    throw err;
  }
});

attendanceRouter.get('/:id', async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const record = await prisma.attendanceRecord.findUnique({
    where: { id },
    include: {
      ...recordInclude,
      qrToken: { select: { id: true, createdAt: true, expiresAt: true } },
      event: {
        select: {
          id: true, title: true, venueName: true, venueAddress: true, startTime: true, endTime: true,
          attendanceStart: true, attendanceEnd: true, organizerId: true, status: true,
          geofence: { select: { boundary: true, gpsAccuracyLimit: true } },
        },
      },
    },
  });
  if (!record) throw notFound('Attendance record not found.');
  const isOwner = user.role === 'ATTENDEE' && record.attendeeId === user.id;
  const isManager = user.role === 'ADMIN' || (user.role === 'ORGANIZER' && record.event.organizerId === user.id);
  if (!isOwner && !isManager) {
    if (user.role === 'ATTENDEE') throw notFound('Attendance record not found.');
    throw forbidden('You can only view attendance for your own events.');
  }
  const attempts = isManager
    ? await prisma.attendanceAttempt.findMany({
        where: { eventId: record.eventId, attendeeId: record.attendeeId },
        orderBy: { attemptedAt: 'asc' },
        select: { id: true, attemptedAt: true, result: true, rejectionReason: true, gpsAccuracy: true, geofenceResult: true, mockLocation: true, responseTimeMs: true },
      })
    : undefined;
  res.json({ data: { ...record, attendanceDate: manilaDateKey(record.checkInTime), ...(attempts ? { attempts } : {}) } });
});

attendanceRouter.patch('/:id/manual-override', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const input = parseBody(overrideSchema, req.body);
  const existing = await prisma.attendanceRecord.findUnique({ where: { id }, include: { attendee: { select: { fullName: true } } } });
  if (!existing) throw notFound('Attendance record not found.');
  const event = await getManageableEvent(user, existing.eventId);
  if (existing.status === input.status) throw conflict(`The attendance record is already ${input.status}.`, 'NO_CHANGE');
  const now = new Date();
  const record = await prisma.$transaction(async (tx) => {
    const updated = await tx.attendanceRecord.update({
      where: { id },
      // verificationMethod and geofenceResult are intentionally untouched: an override never turns into GPS verification.
      data: { status: input.status, overrideReason: input.reason, overriddenById: user.id, overriddenAt: now },
      include: recordInclude,
    });
    await audit(
      {
        userId: user.id,
        action: 'ATTENDANCE_OVERRIDDEN',
        entityType: 'ATTENDANCE',
        entityId: id,
        description: `Changed attendance of ${existing.attendee.fullName} at "${event.title}" from ${existing.status} to ${input.status}: ${input.reason}`,
        metadata: { from: existing.status, to: input.status, reason: input.reason },
      },
      tx,
    );
    return updated;
  });
  res.json({ data: serializeRecord(record) });
});
