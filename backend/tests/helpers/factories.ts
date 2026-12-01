import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma.js';
import { hashPassword } from '../../src/modules/auth/auth.service.js';
import { buildQrPayload } from '../../src/modules/qr-tokens/qr.logic.js';
import { generateToken, sha256 } from '../../src/utils/crypto.js';
import type { EventStatus, Role } from '../../src/generated/prisma/enums.js';

export const PASSWORD = 'Password123!';
let cachedHash: string | undefined;
let counter = 0;

export const app: Express = createApp();
export const api = () => request(app);

/** Test venue A: a ~220 m × 220 m square. GeoJSON order is [longitude, latitude]. */
export const VENUE_A = {
  type: 'Polygon' as const,
  coordinates: [[[124.656, 8.484], [124.658, 8.484], [124.658, 8.486], [124.656, 8.486], [124.656, 8.484]]],
};
export const INSIDE_A = { latitude: 8.485, longitude: 124.657 };
export const OUTSIDE_A = { latitude: 8.487, longitude: 124.657 };

/** Test venue B, far from A. */
export const VENUE_B = {
  type: 'Polygon' as const,
  coordinates: [[[121.05, 14.65], [121.052, 14.65], [121.052, 14.652], [121.05, 14.652], [121.05, 14.65]]],
};
export const INSIDE_B = { latitude: 14.651, longitude: 121.051 };

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE attendance_attempts, attendance_records, qr_tokens, geofences, events, refresh_tokens, audit_logs, system_settings, users RESTART IDENTITY CASCADE',
  );
}

export async function createUser(overrides: { role?: Role; email?: string; fullName?: string; status?: 'ACTIVE' | 'INACTIVE'; studentNumber?: string } = {}) {
  cachedHash ??= await hashPassword(PASSWORD);
  counter += 1;
  const role = overrides.role ?? 'ATTENDEE';
  return prisma.user.create({
    data: {
      fullName: overrides.fullName ?? `${role.toLowerCase()} user ${counter}`,
      email: overrides.email ?? `${role.toLowerCase()}${counter}-${Date.now()}@test.local`,
      passwordHash: cachedHash,
      role,
      status: overrides.status ?? 'ACTIVE',
      studentNumber: overrides.studentNumber ?? (role === 'ATTENDEE' ? `2026-${String(counter).padStart(5, '0')}` : null),
    },
  });
}

export async function tokenFor(email: string, client: 'web' | 'mobile' = 'web') {
  const res = await api()
    .post('/api/v1/auth/login')
    .set('X-Client-Type', client === 'mobile' ? 'mobile' : 'web')
    .send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken as string;
}

export async function userWithToken(role: Role, overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser({ ...overrides, role });
  return { user, token: await tokenFor(user.email) };
}

const MIN = 60_000;

export async function createEvent(
  organizerId: string,
  opts: {
    status?: EventStatus;
    geofence?: typeof VENUE_A | null;
    gpsAccuracyLimit?: number;
    attendanceStart?: Date;
    attendanceEnd?: Date;
    startTime?: Date;
    endTime?: Date;
    title?: string;
    expectedAttendees?: number | null;
  } = {},
) {
  const now = Date.now();
  const startTime = opts.startTime ?? new Date(now - 30 * MIN);
  const endTime = opts.endTime ?? new Date(now + 90 * MIN);
  const event = await prisma.event.create({
    data: {
      title: opts.title ?? `Test Event ${++counter}`,
      description: 'Automated test event',
      category: 'Seminar',
      startTime,
      endTime,
      attendanceStart: opts.attendanceStart ?? new Date(now - 30 * MIN),
      attendanceEnd: opts.attendanceEnd ?? new Date(now + 60 * MIN),
      venueName: 'Test Hall',
      venueAddress: 'Test Campus',
      organizerId,
      status: opts.status ?? 'ACTIVE',
      expectedAttendees: opts.expectedAttendees === undefined ? 10 : opts.expectedAttendees,
    },
  });
  if (opts.geofence !== null) {
    await prisma.geofence.create({
      data: { eventId: event.id, boundary: opts.geofence ?? VENUE_A, gpsAccuracyLimit: opts.gpsAccuracyLimit ?? 30, areaSquareMeters: 48000 },
    });
  }
  return event;
}

export async function createQrToken(eventId: string, opts: { expiresAt?: Date; revokedAt?: Date | null } = {}) {
  const raw = generateToken(32);
  const token = await prisma.qrToken.create({
    data: { eventId, tokenHash: sha256(raw), expiresAt: opts.expiresAt ?? new Date(Date.now() + 30_000), revokedAt: opts.revokedAt ?? null },
  });
  return { ...token, raw, qrData: buildQrPayload(eventId, raw) };
}

export function checkInBody(qrData: string, point = INSIDE_A, extra: Record<string, unknown> = {}) {
  return { qrData, latitude: point.latitude, longitude: point.longitude, accuracy: 8, locationTimestamp: new Date().toISOString(), isMocked: false, ...extra };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
