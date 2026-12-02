import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { getManageableEvent } from '../../services/event-access.service.js';
import { computeEffectiveStatus } from '../../services/event-status.service.js';
import { getSettings } from '../../services/settings.service.js';
import { conflict, forbidden, notFound, unprocessable } from '../../utils/errors.js';
import { parseBody, parseId } from '../../utils/validation.js';
import { validateGeofencePolygon } from './geofence.logic.js';
import type { Prisma } from '../../generated/prisma/client.js';

const putSchema = z.object({
  boundary: z.unknown(),
  gpsAccuracyLimit: z.number().int().min(5, 'Accuracy limit must be at least 5 meters.').max(200, 'Accuracy limit must be at most 200 meters.').optional(),
});

export const geofencesRouter = Router({ mergeParams: true });
geofencesRouter.use(authenticate);

geofencesRouter.get('/', async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await prisma.event.findFirst({ where: { id: eventId, deletedAt: null }, include: { geofence: true } });
  if (!event) throw notFound('Event not found.');
  if (user.role === 'ATTENDEE' && event.status === 'DRAFT') throw notFound('Event not found.');
  if (user.role === 'ORGANIZER' && event.organizerId !== user.id) throw forbidden('You can only view your own events.');
  if (!event.geofence) throw notFound('No geofence has been configured for this event.', 'GEOFENCE_NOT_FOUND');
  res.json({ data: event.geofence });
});

geofencesRouter.put('/', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await getManageableEvent(user, eventId);
  const status = computeEffectiveStatus(event);
  if (status === 'COMPLETED' || status === 'CANCELLED') throw conflict(`The geofence of a ${status.toLowerCase()} event cannot be changed.`, 'EVENT_LOCKED');

  const input = parseBody(putSchema, req.body);
  const result = validateGeofencePolygon(input.boundary);
  if (!result.valid || !result.polygon || result.areaSquareMeters === undefined) {
    throw unprocessable('The geofence boundary is invalid.', 'INVALID_GEOFENCE', result.errors);
  }
  const settings = await getSettings();
  const existing = await prisma.geofence.findUnique({ where: { eventId } });
  const gpsAccuracyLimit = input.gpsAccuracyLimit ?? existing?.gpsAccuracyLimit ?? settings.defaultGpsAccuracyLimit;
  const data = {
    boundary: result.polygon as unknown as Prisma.InputJsonValue,
    boundaryType: 'POLYGON',
    gpsAccuracyLimit,
    areaSquareMeters: result.areaSquareMeters,
    updatedById: user.id,
  };
  const geofence = await prisma.geofence.upsert({ where: { eventId }, update: data, create: { eventId, ...data } });
  await audit({
    userId: user.id,
    action: existing ? 'GEOFENCE_UPDATED' : 'GEOFENCE_CREATED',
    entityType: 'EVENT',
    entityId: eventId,
    description: `${existing ? 'Updated' : 'Configured'} geofence for "${event.title}" (${result.polygon.coordinates[0].length - 1} points, ${Math.round(result.areaSquareMeters)} m², accuracy limit ${gpsAccuracyLimit} m)`,
  });
  res.status(existing ? 200 : 201).json({ data: geofence });
});

/** A geofence can be removed only while the event is a draft (published events must keep their boundary). */
geofencesRouter.delete('/', authorize('ADMIN', 'ORGANIZER'), async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await getManageableEvent(user, eventId);
  if (event.status !== 'DRAFT') throw conflict('The geofence can only be removed while the event is a draft.', 'EVENT_LOCKED');
  const existing = await prisma.geofence.findUnique({ where: { eventId } });
  if (!existing) throw notFound('No geofence has been configured for this event.', 'GEOFENCE_NOT_FOUND');
  await prisma.geofence.delete({ where: { eventId } });
  await audit({ userId: user.id, action: 'GEOFENCE_DELETED', entityType: 'EVENT', entityId: eventId, description: `Removed geofence for "${event.title}"` });
  res.status(204).end();
});
