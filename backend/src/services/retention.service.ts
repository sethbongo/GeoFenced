import { prisma } from '../lib/prisma.js';
import { getSettings } from './settings.service.js';

/**
 * Data retention (RA 10173 proportionality): attendance outcomes are kept as academic records, but the
 * precise coordinates captured at check-in are removed once they are older than attendanceRetentionDays.
 */
export async function applyRetentionPolicy(now = new Date()) {
  const { attendanceRetentionDays } = await getSettings();
  const cutoff = new Date(now.getTime() - attendanceRetentionDays * 86400_000);
  const [records, attempts] = await prisma.$transaction([
    prisma.attendanceRecord.updateMany({
      where: { checkInTime: { lt: cutoff }, OR: [{ latitude: { not: null } }, { longitude: { not: null } }] },
      data: { latitude: null, longitude: null },
    }),
    prisma.attendanceAttempt.updateMany({
      where: { attemptedAt: { lt: cutoff }, OR: [{ latitude: { not: null } }, { longitude: { not: null } }] },
      data: { latitude: null, longitude: null },
    }),
  ]);
  return { cutoff, records: records.count, attempts: attempts.count };
}
