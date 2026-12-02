import type { EventStatus, RejectionReason } from '../types/api';

export const TZ = 'Asia/Manila';

const dateTimeFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const timeSecFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit', second: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

/** All UI timestamps are shown in Asia/Manila (UTC+08:00, no daylight saving). */
export const fmtDateTime = (iso?: string | null) => (iso ? dateTimeFmt.format(new Date(iso)) : '—');
export const fmtDate = (iso?: string | null) => (iso ? dateFmt.format(new Date(iso)) : '—');
export const fmtTime = (iso?: string | null) => (iso ? timeFmt.format(new Date(iso)) : '—');
export const fmtTimeSec = (iso?: string | null) => (iso ? timeSecFmt.format(new Date(iso)) : '—');

/** Splits a UTC instant into Manila date (YYYY-MM-DD) and time (HH:mm) for form inputs. */
export function toManilaParts(iso: string): { date: string; time: string } {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const hour = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${hour}:${p.minute}` };
}

/** Combines a Manila date and time from form inputs into an ISO instant with the +08:00 offset. */
export function fromManilaParts(date: string, time: string): string {
  return new Date(`${date}T${time}:00+08:00`).toISOString();
}

/** Today's date in Manila (YYYY-MM-DD). */
export const manilaToday = () => toManilaParts(new Date().toISOString()).date;

export const fmtNumber = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('en-PH'));
export const fmtPercent = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n.toLocaleString('en-PH', { maximumFractionDigits: 1 })}%`);
export const fmtArea = (m2: number) => (m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} ha` : `${Math.round(m2).toLocaleString('en-PH')} m²`);

export const STATUS_LABEL: Record<EventStatus, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const REASON_LABEL: Record<RejectionReason, string> = {
  INVALID_QR: 'Invalid QR code',
  QR_EXPIRED: 'QR code expired',
  QR_REVOKED: 'QR code revoked',
  QR_EVENT_MISMATCH: 'QR for another event',
  EVENT_NOT_ACCEPTING: 'Event not accepting attendance',
  ATTENDANCE_WINDOW_CLOSED: 'Attendance window closed',
  GEOFENCE_NOT_CONFIGURED: 'No venue boundary',
  INVALID_LOCATION: 'Invalid location data',
  LOW_GPS_ACCURACY: 'GPS accuracy insufficient',
  STALE_LOCATION: 'Outdated location reading',
  MOCK_LOCATION_DETECTED: 'Mock location detected',
  OUTSIDE_GEOFENCE: 'Outside the venue',
  DUPLICATE_ATTENDANCE: 'Already recorded (duplicate)',
};

export const METHOD_LABEL = { GPS_VERIFIED: 'GPS verified', MANUAL_OVERRIDE: 'Manual override' } as const;
export const ROLE_LABEL = { ADMIN: 'Administrator', ORGANIZER: 'Organizer', ATTENDEE: 'Attendee' } as const;

/** "1 event", "3 events" */
export const plural = (n: number, noun: string) => `${n.toLocaleString('en-PH')} ${noun}${n === 1 ? '' : 's'}`;
