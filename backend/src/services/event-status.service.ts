import { prisma } from '../lib/prisma.js';
import type { EventStatus } from '../generated/prisma/enums.js';
import { logger } from '../utils/logger.js';

interface ScheduleFields {
  status: EventStatus;
  startTime: Date;
  endTime: Date;
  attendanceStart: Date;
  attendanceEnd: Date;
}

/**
 * Status lifecycle (documented in Chapter 4):
 *   DRAFT --publish--> PUBLISHED --(schedule start)--> ACTIVE --(schedule end)--> COMPLETED
 *   DRAFT/PUBLISHED/ACTIVE --cancel--> CANCELLED
 * PUBLISHED becomes ACTIVE when now >= min(startTime, attendanceStart).
 * PUBLISHED/ACTIVE becomes COMPLETED when now > max(endTime, attendanceEnd).
 * The effective status is computed on every read and check-in, and a background
 * scheduler persists the transitions so the stored status stays consistent.
 */
export function computeEffectiveStatus(event: ScheduleFields, now = new Date()): EventStatus {
  if (event.status !== 'PUBLISHED' && event.status !== 'ACTIVE') return event.status;
  const activeFrom = Math.min(event.startTime.getTime(), event.attendanceStart.getTime());
  const completedAfter = Math.max(event.endTime.getTime(), event.attendanceEnd.getTime());
  const t = now.getTime();
  if (t > completedAfter) return 'COMPLETED';
  if (t >= activeFrom) return 'ACTIVE';
  return 'PUBLISHED';
}

export function isAttendanceWindowOpen(event: ScheduleFields, now = new Date()): boolean {
  const t = now.getTime();
  return t >= event.attendanceStart.getTime() && t <= event.attendanceEnd.getTime();
}

/** Accepting attendance = effective status PUBLISHED/ACTIVE and inside the attendance window. */
export function isAcceptingAttendance(event: ScheduleFields, now = new Date()): boolean {
  const status = computeEffectiveStatus(event, now);
  return (status === 'PUBLISHED' || status === 'ACTIVE') && isAttendanceWindowOpen(event, now);
}

/** Persists schedule-driven transitions. Returns the number of events updated. */
export async function syncEventStatuses(now = new Date()): Promise<number> {
  const completed = await prisma.$executeRaw`
    UPDATE events SET status = 'COMPLETED', updated_at = ${now}
    WHERE deleted_at IS NULL AND status IN ('PUBLISHED','ACTIVE')
      AND ${now} > GREATEST(end_time, attendance_end)`;
  const activated = await prisma.$executeRaw`
    UPDATE events SET status = 'ACTIVE', updated_at = ${now}
    WHERE deleted_at IS NULL AND status = 'PUBLISHED'
      AND ${now} >= LEAST(start_time, attendance_start)
      AND ${now} <= GREATEST(end_time, attendance_end)`;
  return completed + activated;
}

let timer: NodeJS.Timeout | undefined;

export function startStatusScheduler(intervalMs: number) {
  if (intervalMs <= 0 || timer) return;
  const run = () =>
    syncEventStatuses().catch((err) => logger.error({ err }, 'Event status synchronisation failed'));
  void run();
  timer = setInterval(run, intervalMs);
  timer.unref();
}

export function stopStatusScheduler() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
