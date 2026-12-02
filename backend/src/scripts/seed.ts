/**
 * Idempotent seed: demo accounts (passwords from environment variables) and demo events with geofences.
 * It never creates attendance records or attempts — attendance only comes from real check-ins.
 *
 *   npm run db:seed            (development)
 *   docker compose exec api node dist/scripts/seed.js   (production image)
 */
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import type { Role } from '../generated/prisma/enums.js';

const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@geoattend.local';
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const demoPassword = process.env.SEED_DEMO_PASSWORD;
if (!adminPassword || !demoPassword) {
  console.error('SEED_ADMIN_PASSWORD and SEED_DEMO_PASSWORD must be set.');
  process.exit(1);
}

const H = 3600_000;

/** Demo venue boundaries (GeoJSON, [longitude, latitude]). Generic rectangles for demonstration only. */
const DEMO_VENUE = {
  type: 'Polygon',
  coordinates: [[[124.6556, 8.4846], [124.6572, 8.4846], [124.6572, 8.4858], [124.6556, 8.4858], [124.6556, 8.4846]]],
};
const DEMO_GYM = {
  type: 'Polygon',
  coordinates: [[[124.6578, 8.4838], [124.659, 8.4838], [124.659, 8.4849], [124.6584, 8.4853], [124.6578, 8.4849], [124.6578, 8.4838]]],
};

async function upsertUser(email: string, fullName: string, role: Role, password: string, studentNumber?: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: { email, fullName, role, passwordHash: await hashPassword(password), studentNumber: studentNumber ?? null, privacyConsentAt: role === 'ATTENDEE' ? new Date() : null },
  });
}

async function upsertEvent(title: string, data: Omit<Parameters<typeof prisma.event.create>[0]['data'], 'title'>, boundary: object | null) {
  let event = await prisma.event.findFirst({ where: { title, deletedAt: null } });
  if (!event) event = await prisma.event.create({ data: { ...data, title } as Parameters<typeof prisma.event.create>[0]['data'] });
  if (boundary && !(await prisma.geofence.findUnique({ where: { eventId: event.id } }))) {
    await prisma.geofence.create({ data: { eventId: event.id, boundary, gpsAccuracyLimit: 30, areaSquareMeters: 0 } });
  }
  return event;
}

async function main() {
  await prisma.systemSetting.createMany({ data: [{ id: 1 }], skipDuplicates: true });

  const admin = await upsertUser(adminEmail, 'System Administrator', 'ADMIN', adminPassword!);
  const organizer = await upsertUser('organizer@geoattend.local', 'Maria Santos', 'ORGANIZER', demoPassword!);
  const organizer2 = await upsertUser('organizer2@geoattend.local', 'Jose Rizal Jr.', 'ORGANIZER', demoPassword!);
  const attendees = [
    ['student1@geoattend.local', 'Ana Reyes', '2026-00001'],
    ['student2@geoattend.local', 'Carlo Mendoza', '2026-00002'],
    ['student3@geoattend.local', 'Bea Villanueva', '2026-00003'],
  ] as const;
  for (const [email, name, sn] of attendees) await upsertUser(email, name, 'ATTENDEE', demoPassword!, sn);

  const now = Date.now();
  const base = { description: '', category: 'Seminar', venueAddress: 'Demo Campus', qrTtlSeconds: 30 };

  // Recompute areas with the same validator the API uses.
  const { validateGeofencePolygon } = await import('../modules/geofences/geofence.logic.js');

  const live = await upsertEvent(
    'Demo: Live Orientation Seminar',
    {
      ...base,
      description: 'Demonstration event whose attendance window is open now (relative to the time the seed ran).',
      startTime: new Date(now - 0.5 * H),
      endTime: new Date(now + 6 * H),
      attendanceStart: new Date(now - 0.5 * H),
      attendanceEnd: new Date(now + 5 * H),
      venueName: 'Demo Lecture Hall',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      expectedAttendees: 50,
    },
    DEMO_VENUE,
  );
  await upsertEvent(
    'Demo: Intramurals Opening',
    {
      ...base,
      category: 'Sports',
      description: 'Upcoming published demonstration event.',
      startTime: new Date(now + 48 * H),
      endTime: new Date(now + 52 * H),
      attendanceStart: new Date(now + 47.5 * H),
      attendanceEnd: new Date(now + 49 * H),
      venueName: 'Demo Gymnasium',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      expectedAttendees: 300,
    },
    DEMO_GYM,
  );
  await upsertEvent(
    'Demo: Capstone Planning Workshop (Draft)',
    {
      ...base,
      category: 'Workshop',
      description: 'Draft event without a geofence yet.',
      startTime: new Date(now + 7 * 24 * H),
      endTime: new Date(now + 7 * 24 * H + 3 * H),
      attendanceStart: new Date(now + 7 * 24 * H - 0.5 * H),
      attendanceEnd: new Date(now + 7 * 24 * H + H),
      venueName: 'Demo Laboratory 3',
      organizerId: organizer2.id,
      status: 'DRAFT',
    },
    null,
  );

  for (const g of await prisma.geofence.findMany({ where: { areaSquareMeters: 0 } })) {
    const r = validateGeofencePolygon(g.boundary);
    if (r.valid) await prisma.geofence.update({ where: { id: g.id }, data: { areaSquareMeters: r.areaSquareMeters! } });
  }

  console.log(`Seed complete. Admin: ${admin.email}. Organizers: ${organizer.email}, ${organizer2.email}. Live demo event: ${live.id}`);
  console.log(`Attendance records in database: ${await prisma.attendanceRecord.count()} (the seed never creates any).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
