export const MANILA_TZ = 'Asia/Manila';

const manilaFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MANILA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Formats a UTC date as "YYYY-MM-DD HH:mm:ss" in Asia/Manila time. */
export function formatManila(date: Date | null | undefined): string {
  if (!date) return '';
  const parts = Object.fromEntries(manilaFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day} ${hour}:${parts.minute}:${parts.second}`;
}

/** Calendar date (YYYY-MM-DD) in Asia/Manila time. */
export function manilaDateKey(date: Date): string {
  return formatManila(date).slice(0, 10);
}

/** Start of the given Manila calendar date as a UTC Date. Manila has no DST (fixed UTC+08:00). */
export function manilaDayStart(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+08:00`);
}
