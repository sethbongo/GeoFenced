import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { getManageableEvent } from '../../services/event-access.service.js';
import { computeEffectiveStatus, isAcceptingAttendance } from '../../services/event-status.service.js';
import { generateToken, sha256 } from '../../utils/crypto.js';
import { conflict } from '../../utils/errors.js';
import { parseId } from '../../utils/validation.js';
import { buildQrPayload } from './qr.logic.js';

export const qrTokensRouter = Router({ mergeParams: true });
qrTokensRouter.use(authenticate, authorize('ADMIN', 'ORGANIZER'));

/**
 * Issues a new time-bound QR token. Tokens are only issued while the event is accepting attendance,
 * and never outlive the attendance window. The raw token is returned once and never stored.
 */
qrTokensRouter.post('/', async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await getManageableEvent(user, eventId);
  const now = new Date();
  const status = computeEffectiveStatus(event, now);
  if (status !== 'PUBLISHED' && status !== 'ACTIVE') {
    throw conflict(`QR codes cannot be generated for a ${status.toLowerCase()} event.`, 'EVENT_NOT_ACCEPTING');
  }
  if (!isAcceptingAttendance(event, now)) {
    throw conflict('The attendance window is not open, so no QR code can be generated.', 'ATTENDANCE_WINDOW_CLOSED');
  }
  const geofence = await prisma.geofence.findUnique({ where: { eventId }, select: { id: true } });
  if (!geofence) throw conflict('Configure the venue geofence before generating QR codes.', 'GEOFENCE_REQUIRED');

  const token = generateToken(32);
  const expiresAt = new Date(Math.min(now.getTime() + event.qrTtlSeconds * 1000, event.attendanceEnd.getTime()));
  const record = await prisma.qrToken.create({
    data: { eventId, tokenHash: sha256(token), expiresAt, createdById: user.id },
    select: { id: true, expiresAt: true, createdAt: true },
  });
  res.status(201).json({
    data: {
      id: record.id,
      eventId,
      qrData: buildQrPayload(eventId, token),
      expiresAt: record.expiresAt,
      issuedAt: record.createdAt,
      ttlSeconds: event.qrTtlSeconds,
      serverTime: new Date(),
      attendanceEnd: event.attendanceEnd,
    },
  });
});

/** Metadata about the newest still-valid token. The raw token cannot be returned because only its hash is stored. */
qrTokensRouter.get('/current', async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await getManageableEvent(user, eventId);
  const now = new Date();
  const current = await prisma.qrToken.findFirst({
    where: { eventId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, expiresAt: true, createdAt: true },
  });
  res.json({
    data: {
      active: Boolean(current),
      token: current ? { id: current.id, issuedAt: current.createdAt, expiresAt: current.expiresAt } : null,
      acceptingAttendance: isAcceptingAttendance(event, now),
      eventStatus: computeEffectiveStatus(event, now),
      attendanceStart: event.attendanceStart,
      attendanceEnd: event.attendanceEnd,
      ttlSeconds: event.qrTtlSeconds,
      serverTime: now,
    },
  });
});

/** Revokes every unexpired token of the event (e.g. a QR image was leaked). */
qrTokensRouter.post('/revoke', async (req, res) => {
  const user = currentUser(req);
  const eventId = parseId(req.params);
  const event = await getManageableEvent(user, eventId);
  const now = new Date();
  const result = await prisma.qrToken.updateMany({
    where: { eventId, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
  await audit({ userId: user.id, action: 'QR_TOKENS_REVOKED', entityType: 'EVENT', entityId: eventId, description: `Revoked ${result.count} active QR token(s) for "${event.title}"` });
  res.json({ data: { revoked: result.count } });
});
