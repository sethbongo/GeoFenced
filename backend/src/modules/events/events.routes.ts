import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser, type AuthUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { getManageableEvent, manageableEventFilter } from '../../services/event-access.service.js';
import { computeEffectiveStatus, isAcceptingAttendance } from '../../services/event-status.service.js';
import { getSettings } from '../../services/settings.service.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/errors.js';
import { pageArgs, pageMeta, paginationSchema } from '../../utils/pagination.js';
import { manilaDayStart } from '../../utils/time.js';
import { cleanString, parseBody, parseId, parseQuery } from '../../utils/validation.js';
import type { Event, Prisma } from '../../generated/prisma/client.js';
import type { EventStatus } from '../../generated/prisma/enums.js';

export const EVENT_CATEGORIES = ['Academic', 'Seminar', 'Workshop', 'Conference', 'Sports', 'Cultural', 'Organization Meeting', 'Community Service', 'Other'] as const;
const HOUR = 3600_000;
const statusEnum = z.enum(['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'CANCELLED']);
const isoDate = z.iso.datetime({ offset: true, error: 'Must be an ISO 8601 date-time with timezone.' }).transform((s) => new Date(s));

const baseEventSchema = z.object({
  title: cleanString(150, 3),
  description: cleanString(5000, 1),
  category: z.enum(EVENT_CATEGORIES),
  startTime: isoDate,
  endTime: isoDate,
  attendanceStart: isoDate,
  attendanceEnd: isoDate,
  venueName: cleanString(150, 2),
  venueAddress: cleanString(255, 2),
  posterUrl: z.url({ protocol: /^https?$/, error: 'Must be an http(s) URL.' }).max(500).nullable().optional(),
  expectedAttendees: z.number().int().min(1).max(100000).nullable().optional(),
  qrTtlSeconds: z.number().int().min(10, 'QR validity must be at least 10 seconds.').max(300, 'QR validity must be at most 300 seconds.').optional(),
  organizerId: z.uuid().optional(),
});

type ScheduleInput = Pick<Event, 'startTime' | 'endTime' | 'attendanceStart' | 'attendanceEnd'>;

/** Schedule rules: end after start; attendance window ordered and within [start − 2 h, end + 2 h]; event at most 14 days. */
function scheduleIssues(s: ScheduleInput) {
  const issues: { field: string; message: string }[] = [];
  if (s.endTime <= s.startTime) issues.push({ field: 'endTime', message: 'End time must be after the start time.' });
  if (s.endTime.getTime() - s.startTime.getTime() > 14 * 24 * HOUR) issues.push({ field: 'endTime', message: 'An event cannot last longer than 14 days.' });
  if (s.attendanceEnd <= s.attendanceStart) issues.push({ field: 'attendanceEnd', message: 'Attendance closing time must be after the opening time.' });
  if (s.attendanceStart.getTime() < s.startTime.getTime() - 2 * HOUR) issues.push({ field: 'attendanceStart', message: 'Attendance cannot open more than 2 hours before the event starts.' });
  if (s.attendanceEnd.getTime() > s.endTime.getTime() + 2 * HOUR) issues.push({ field: 'attendanceEnd', message: 'Attendance cannot close more than 2 hours after the event ends.' });
  return issues;
}

const createSchema = baseEventSchema.superRefine((v, ctx) => {
  for (const issue of scheduleIssues(v)) ctx.addIssue({ code: 'custom', path: [issue.field], message: issue.message });
});
const updateSchema = baseEventSchema.partial().refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update.');

const listQuery = z.object({
  ...paginationSchema,
  search: z.string().trim().max(100).optional(),
  status: statusEnum.optional(),
  category: z.string().trim().max(60).optional(),
  organizerId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sortBy: z.enum(['startTime', 'title', 'createdAt', 'status']).default('startTime'),
});

const statusSchema = z.object({
  status: z.enum(['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'CANCELLED']),
  reason: cleanString(500).optional(),
});

/** Allowed manual transitions. Schedule-driven transitions (PUBLISHED→ACTIVE→COMPLETED) also happen automatically. */
const TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  DRAFT: ['PUBLISHED', 'CANCELLED'],
  PUBLISHED: ['DRAFT', 'ACTIVE', 'CANCELLED'],
  ACTIVE: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const eventInclude = {
  organizer: { select: { id: true, fullName: true, email: true } },
  geofence: { select: { id: true, gpsAccuracyLimit: true, areaSquareMeters: true, updatedAt: true } },
  _count: { select: { attendanceRecords: true } },
} satisfies Prisma.EventInclude;

type EventWithRelations = Prisma.EventGetPayload<{ include: typeof eventInclude }>;

export function serializeEvent(event: EventWithRelations, now = new Date()) {
  const { geofence, _count, ...rest } = event;
  return {
    ...rest,
    status: computeEffectiveStatus(event, now),
    storedStatus: event.status,
    acceptingAttendance: isAcceptingAttendance(event, now),
    hasGeofence: Boolean(geofence),
    geofence: geofence ?? null,
    attendanceCount: _count.attendanceRecords,
  };
}

function attendeeVisibleFilter(now: Date): Prisma.EventWhereInput {
  return { status: { in: ['PUBLISHED', 'ACTIVE'] }, OR: [{ endTime: { gte: now } }, { attendanceEnd: { gte: now } }] };
}

async function resolveOrganizer(user: AuthUser, organizerId: string | undefined) {
  if (!organizerId || organizerId === user.id) return user.id;
  if (user.role !== 'ADMIN') throw forbidden('Only administrators can assign events to another organizer.');
  const organizer = await prisma.user.findUnique({ where: { id: organizerId } });
  if (!organizer || organizer.status !== 'ACTIVE' || !['ORGANIZER', 'ADMIN'].includes(organizer.role)) {
    throw unprocessable('The assigned organizer must be an active organizer or administrator.', 'VALIDATION_ERROR', [{ field: 'organizerId', message: 'Invalid organizer.' }]);
  }
  return organizer.id;
}

export const eventsRouter = Router();
eventsRouter.use(authenticate);

eventsRouter.get('/categories', (_req, res) => {
  res.json({ data: EVENT_CATEGORIES });
});

eventsRouter.get('/', async (req, res) => {
  const user = currentUser(req);
  const q = parseQuery(listQuery, req.query);
  const now = new Date();
  const and: Prisma.EventWhereInput[] = [{ deletedAt: null }];
  if (user.role === 'ATTENDEE') and.push(attendeeVisibleFilter(now));
  else and.push(manageableEventFilter(user));
  if (q.status) and.push({ status: q.status });
  if (q.category) and.push({ category: q.category });
  if (q.organizerId && user.role === 'ADMIN') and.push({ organizerId: q.organizerId });
  if (q.from) and.push({ startTime: { gte: manilaDayStart(q.from) } });
  if (q.to) and.push({ startTime: { lt: new Date(manilaDayStart(q.to).getTime() + 24 * HOUR) } });
  if (q.search) {
    and.push({
      OR: [
        { title: { contains: q.search, mode: 'insensitive' } },
        { venueName: { contains: q.search, mode: 'insensitive' } },
        { category: { contains: q.search, mode: 'insensitive' } },
      ],
    });
  }
  const where: Prisma.EventWhereInput = { AND: and };
  const [total, events] = await prisma.$transaction([
    prisma.event.count({ where }),
    prisma.event.findMany({
      where,
      include: {
        ...eventInclude,
        ...(user.role === 'ATTENDEE'
          ? { attendanceRecords: { where: { attendeeId: user.id }, select: { id: true, status: true, checkInTime: true } } }
          : {}),
      },
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q.page, q.pageSize),
    }),
  ]);
  const data = events.map((e) => {
    const { attendanceRecords, ...event } = e as typeof e & { attendanceRecords?: { id: string; status: string; checkInTime: Date }[] };
    return { ...serializeEvent(event, now), ...(user.role === 'ATTENDEE' ? { myAttendance: attendanceRecords?.[0] ?? null } : {}) };
  });
  res.json({ data, meta: pageMeta(q.page, q.pageSize, total) });
});

eventsRouter.post('/', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const input = parseBody(createSchema, req.body);
  const settings = await getSettings();
  const organizerId = await resolveOrganizer(user, input.organizerId);
  const event = await prisma.event.create({
    data: {
      title: input.title,
      description: input.description,
      category: input.category,
      startTime: input.startTime,
      endTime: input.endTime,
      attendanceStart: input.attendanceStart,
      attendanceEnd: input.attendanceEnd,
      venueName: input.venueName,
      venueAddress: input.venueAddress,
      posterUrl: input.posterUrl ?? null,
      expectedAttendees: input.expectedAttendees ?? null,
      qrTtlSeconds: input.qrTtlSeconds ?? settings.defaultQrTtlSeconds,
      organizerId,
      status: 'DRAFT',
    },
    include: eventInclude,
  });
  await audit({ userId: user.id, action: 'EVENT_CREATED', entityType: 'EVENT', entityId: event.id, description: `Created event "${event.title}"` });
  res.status(201).json({ data: serializeEvent(event) });
});

eventsRouter.get('/:id', async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const event = await prisma.event.findFirst({ where: { id, deletedAt: null }, include: eventInclude });
  if (!event) throw notFound('Event not found.');
  if (user.role === 'ATTENDEE') {
    if (event.status === 'DRAFT') throw notFound('Event not found.');
    const myAttendance = await prisma.attendanceRecord.findUnique({
      where: { eventId_attendeeId: { eventId: id, attendeeId: user.id } },
      select: { id: true, status: true, checkInTime: true, verificationMethod: true },
    });
    const { attendanceCount: _hidden, ...publicEvent } = serializeEvent(event);
    res.json({ data: { ...publicEvent, myAttendance } });
    return;
  }
  if (user.role === 'ORGANIZER' && event.organizerId !== user.id) throw forbidden('You can only view your own events.');
  res.json({ data: serializeEvent(event) });
});

eventsRouter.patch('/:id', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const existing = await getManageableEvent(user, id);
  const effective = computeEffectiveStatus(existing);
  if (effective === 'COMPLETED' || effective === 'CANCELLED') throw conflict(`A ${effective.toLowerCase()} event can no longer be edited.`, 'EVENT_LOCKED');
  const input = parseBody(updateSchema, req.body);
  const merged = {
    startTime: input.startTime ?? existing.startTime,
    endTime: input.endTime ?? existing.endTime,
    attendanceStart: input.attendanceStart ?? existing.attendanceStart,
    attendanceEnd: input.attendanceEnd ?? existing.attendanceEnd,
  };
  const issues = scheduleIssues(merged);
  if (issues.length) throw unprocessable('Some fields are invalid.', 'VALIDATION_ERROR', issues);
  const { organizerId: requestedOrganizer, ...fields } = input;
  const organizerId = requestedOrganizer ? await resolveOrganizer(user, requestedOrganizer) : undefined;
  const event = await prisma.event.update({
    where: { id },
    data: { ...fields, ...(organizerId ? { organizerId } : {}) },
    include: eventInclude,
  });
  await audit({
    userId: user.id,
    action: 'EVENT_UPDATED',
    entityType: 'EVENT',
    entityId: id,
    description: `Updated event "${event.title}"`,
    metadata: { fields: Object.keys(input) },
  });
  res.json({ data: serializeEvent(event) });
});

eventsRouter.patch('/:id/status', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const existing = await getManageableEvent(user, id);
  const { status: target, reason } = parseBody(statusSchema, req.body);
  const current = computeEffectiveStatus(existing);
  if (current === target) throw conflict(`The event is already ${target}.`, 'INVALID_STATUS_TRANSITION');
  if (!TRANSITIONS[current].includes(target)) {
    throw conflict(`Cannot change status from ${current} to ${target}.`, 'INVALID_STATUS_TRANSITION');
  }
  if (target === 'PUBLISHED') {
    const geofence = await prisma.geofence.findUnique({ where: { eventId: id } });
    if (!geofence) throw conflict('Configure the venue geofence before publishing the event.', 'GEOFENCE_REQUIRED');
    if (existing.attendanceEnd <= new Date()) throw conflict('The attendance window has already closed; update the schedule before publishing.', 'SCHEDULE_IN_PAST');
  }
  if (target === 'DRAFT') {
    const count = await prisma.attendanceRecord.count({ where: { eventId: id } });
    if (count > 0) throw conflict('An event with attendance records cannot be returned to draft.', 'HAS_ATTENDANCE');
  }
  if (target === 'CANCELLED' && !reason) throw unprocessable('A reason is required to cancel an event.', 'VALIDATION_ERROR', [{ field: 'reason', message: 'Reason is required.' }]);

  const event = await prisma.$transaction(async (tx) => {
    const updated = await tx.event.update({ where: { id }, data: { status: target }, include: eventInclude });
    if (target === 'CANCELLED' || target === 'COMPLETED' || target === 'DRAFT') {
      await tx.qrToken.updateMany({ where: { eventId: id, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date() } });
    }
    await audit(
      {
        userId: user.id,
        action: `EVENT_${target}`,
        entityType: 'EVENT',
        entityId: id,
        description: `Changed status of "${updated.title}" from ${current} to ${target}${reason ? `: ${reason}` : ''}`,
        metadata: { from: current, to: target, reason: reason ?? null },
      },
      tx,
    );
    return updated;
  });
  res.json({ data: serializeEvent(event) });
});

/** Only DRAFT or CANCELLED events without attendance can be deleted, and deletion is soft (deleted_at). */
eventsRouter.delete('/:id', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const id = parseId(req.params);
  const existing = await getManageableEvent(user, id);
  if (!['DRAFT', 'CANCELLED'].includes(existing.status)) {
    throw conflict('Only draft or cancelled events can be deleted. Cancel the event first.', 'EVENT_NOT_DELETABLE');
  }
  const records = await prisma.attendanceRecord.count({ where: { eventId: id } });
  if (records > 0) throw conflict('Events with attendance records are kept for historical reporting and cannot be deleted.', 'HAS_ATTENDANCE');
  await prisma.event.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ userId: user.id, action: 'EVENT_DELETED', entityType: 'EVENT', entityId: id, description: `Deleted event "${existing.title}"` });
  res.status(204).end();
});

