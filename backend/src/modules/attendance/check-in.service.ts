import { prisma } from '../../lib/prisma.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { GeofenceResult, RejectionReason } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middleware/auth.js';
import { computeEffectiveStatus, isAttendanceWindowOpen } from '../../services/event-status.service.js';
import { getSettings } from '../../services/settings.service.js';
import { sha256 } from '../../utils/crypto.js';
import { AppError, type ErrorDetail } from '../../utils/errors.js';
import { manilaDateKey } from '../../utils/time.js';
import { isPointInGeofence, isValidLatitude, isValidLongitude, type GeoJsonPolygon } from '../geofences/geofence.logic.js';
import { parseQrPayload } from '../qr-tokens/qr.logic.js';

/** HTTP status and attendee-facing message for every rejection reason. */
export const REJECTIONS: Record<RejectionReason, { status: number; message: string }> = {
  INVALID_QR: { status: 400, message: 'Invalid QR code. Scan the QR code displayed by the event organizer.' },
  QR_EXPIRED: { status: 400, message: 'This QR code has expired. Scan the newest QR code on the organizer’s screen.' },
  QR_REVOKED: { status: 400, message: 'This QR code has been revoked by the organizer.' },
  QR_EVENT_MISMATCH: { status: 400, message: 'This QR code belongs to a different event than the one you selected.' },
  EVENT_NOT_ACCEPTING: { status: 409, message: 'This event is not accepting attendance.' },
  ATTENDANCE_WINDOW_CLOSED: { status: 409, message: 'The attendance window for this event is closed.' },
  GEOFENCE_NOT_CONFIGURED: { status: 409, message: 'This event has no venue boundary configured, so attendance cannot be verified.' },
  INVALID_LOCATION: { status: 422, message: 'Your location data is missing or invalid. Turn on location services and try again.' },
  LOW_GPS_ACCURACY: { status: 422, message: 'GPS accuracy is insufficient. Move to an open area and try again.' },
  STALE_LOCATION: { status: 422, message: 'Your location reading is outdated. Refresh your location and try again.' },
  MOCK_LOCATION_DETECTED: { status: 422, message: 'A simulated (mock) location was detected. Disable mock location apps and try again.' },
  OUTSIDE_GEOFENCE: { status: 422, message: 'Your current location is outside the event venue.' },
  DUPLICATE_ATTENDANCE: { status: 409, message: 'Your attendance for this event has already been recorded.' },
};

export class CheckInRejection extends AppError {
  constructor(
    public readonly reason: RejectionReason,
    public readonly attemptId: string,
    details?: ErrorDetail[],
  ) {
    super(REJECTIONS[reason].status, reason, REJECTIONS[reason].message, [{ message: 'Rejected attempt recorded.', attemptId }, ...(details ?? [])]);
  }
}

export interface CheckInInput {
  qrData?: unknown;
  eventId?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  accuracy?: unknown;
  locationTimestamp?: unknown;
  isMocked?: unknown;
}

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseTimestamp(v: unknown): Date | null {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v);
  if (typeof v === 'string' && v.length <= 40) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Verifies and records attendance. Every check runs on the server; the client only supplies measurements.
 * Order: QR format → token → event association → revocation → expiry → event status → attendance window
 *        → geofence configured → duplicate → location validity → accuracy → freshness → mock flag → point-in-polygon.
 * Every rejection is stored in attendance_attempts. Acceptance creates the attendance record and the
 * accepted attempt in one transaction; the (event_id, attendee_id) unique constraint stops concurrent duplicates.
 */
export async function checkIn(user: AuthUser, input: CheckInInput, startedAt = performance.now()) {
  const now = new Date();
  const latitude = finite(input.latitude);
  const longitude = finite(input.longitude);
  const accuracy = finite(input.accuracy);
  const locationTimestamp = parseTimestamp(input.locationTimestamp);
  const mockLocation = input.isMocked === true;

  const attempt = {
    attendeeId: user.id,
    eventId: null as string | null,
    qrTokenId: null as string | null,
    latitude: latitude !== null && isValidLatitude(latitude) ? latitude : null,
    longitude: longitude !== null && isValidLongitude(longitude) ? longitude : null,
    gpsAccuracy: accuracy !== null && accuracy >= 0 && accuracy < 1e6 ? accuracy : null,
    locationTimestamp,
    mockLocation,
    geofenceResult: 'NOT_CHECKED' as GeofenceResult,
  };

  const reject = async (reason: RejectionReason, details?: ErrorDetail[]): Promise<never> => {
    const row = await prisma.attendanceAttempt.create({
      data: { ...attempt, result: 'REJECTED', rejectionReason: reason, responseTimeMs: Math.round(performance.now() - startedAt) },
      select: { id: true },
    });
    throw new CheckInRejection(reason, row.id, details);
  };

  // 1. QR format and token lookup (only the SHA-256 hash is stored).
  const qr = parseQrPayload(input.qrData);
  if (!qr) return reject('INVALID_QR');
  const token = await prisma.qrToken.findUnique({
    where: { tokenHash: sha256(qr.token) },
    include: { event: { include: { geofence: true } } },
  });
  if (!token || token.eventId !== qr.eventId || token.event.deletedAt) return reject('INVALID_QR');
  attempt.eventId = token.eventId;
  attempt.qrTokenId = token.id;
  const event = token.event;

  // 2. The QR must belong to the event the attendee selected in the app.
  if (input.eventId !== undefined && input.eventId !== null && String(input.eventId).toLowerCase() !== token.eventId) {
    return reject('QR_EVENT_MISMATCH');
  }
  if (token.revokedAt) return reject('QR_REVOKED');
  if (token.expiresAt.getTime() <= now.getTime()) return reject('QR_EXPIRED');

  // 3. Event status and attendance window.
  const status = computeEffectiveStatus(event, now);
  if (status !== 'PUBLISHED' && status !== 'ACTIVE') return reject('EVENT_NOT_ACCEPTING', [{ message: `Event status is ${status}.`, eventStatus: status }]);
  if (!isAttendanceWindowOpen(event, now)) return reject('ATTENDANCE_WINDOW_CLOSED');
  if (!event.geofence) return reject('GEOFENCE_NOT_CONFIGURED');

  // 4. Duplicate pre-check (the unique constraint below is the authoritative guard).
  const existing = await prisma.attendanceRecord.findUnique({
    where: { eventId_attendeeId: { eventId: event.id, attendeeId: user.id } },
    select: { id: true },
  });
  if (existing) return reject('DUPLICATE_ATTENDANCE');

  // 5. Location measurements.
  const settings = await getSettings();
  const locationErrors: ErrorDetail[] = [];
  if (latitude === null || !isValidLatitude(latitude)) locationErrors.push({ field: 'latitude', message: 'Latitude must be a number between -90 and 90.' });
  if (longitude === null || !isValidLongitude(longitude)) locationErrors.push({ field: 'longitude', message: 'Longitude must be a number between -180 and 180.' });
  if (accuracy === null || accuracy < 0) locationErrors.push({ field: 'accuracy', message: 'Accuracy must be a non-negative number of meters.' });
  if (!locationTimestamp) locationErrors.push({ field: 'locationTimestamp', message: 'Location timestamp is required (ISO 8601 or epoch milliseconds).' });
  if (locationErrors.length) return reject('INVALID_LOCATION', locationErrors);

  const limit = event.geofence.gpsAccuracyLimit;
  if (accuracy! > limit) {
    return reject('LOW_GPS_ACCURACY', [{ field: 'accuracy', message: `Reported accuracy ${Math.round(accuracy!)} m exceeds the ${limit} m limit.`, accuracy, limit }]);
  }
  const ageMs = now.getTime() - locationTimestamp!.getTime();
  if (ageMs > settings.maxLocationAgeSeconds * 1000 || -ageMs > settings.maxClockSkewSeconds * 1000) {
    return reject('STALE_LOCATION', [{ field: 'locationTimestamp', message: `Location reading is ${Math.round(ageMs / 1000)} s old; the maximum is ${settings.maxLocationAgeSeconds} s.` }]);
  }
  if (mockLocation && settings.rejectMockLocations) return reject('MOCK_LOCATION_DETECTED');

  // 6. Geofence (server-side point-in-polygon; boundary points count as inside).
  const inside = isPointInGeofence({ latitude: latitude!, longitude: longitude! }, event.geofence.boundary as unknown as GeoJsonPolygon);
  attempt.geofenceResult = inside ? 'INSIDE' : 'OUTSIDE';
  if (!inside) return reject('OUTSIDE_GEOFENCE');

  // 7. Record attendance atomically.
  try {
    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.attendanceRecord.create({
        data: {
          eventId: event.id,
          attendeeId: user.id,
          checkInTime: now,
          verificationMethod: 'GPS_VERIFIED',
          status: 'PRESENT',
          qrTokenId: token.id,
          latitude: latitude!,
          longitude: longitude!,
          gpsAccuracy: accuracy!,
          locationTimestamp: locationTimestamp!,
          geofenceResult: 'INSIDE',
          mockLocation,
          source: 'MOBILE_APP',
        },
      });
      await tx.attendanceAttempt.create({
        data: { ...attempt, result: 'ACCEPTED', responseTimeMs: Math.round(performance.now() - startedAt) },
      });
      return created;
    });
    return {
      result: 'ACCEPTED' as const,
      message: 'Attendance successful.',
      attendance: {
        id: record.id,
        eventId: event.id,
        eventTitle: event.title,
        venueName: event.venueName,
        attendeeId: user.id,
        attendeeName: user.fullName,
        checkInTime: record.checkInTime,
        attendanceDate: manilaDateKey(record.checkInTime),
        verificationMethod: record.verificationMethod,
        status: record.status,
        geofenceResult: record.geofenceResult,
        gpsAccuracy: record.gpsAccuracy,
        mockLocation: record.mockLocation,
      },
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return reject('DUPLICATE_ATTENDANCE');
    throw err;
  }
}
