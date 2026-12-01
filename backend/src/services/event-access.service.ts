import { prisma } from '../lib/prisma.js';
import type { AuthUser } from '../middleware/auth.js';
import { forbidden, notFound } from '../utils/errors.js';

/**
 * Loads an event the current user may manage.
 * Administrators manage every event; organizers manage only events they own.
 * Returns 404 for missing/deleted events and 403 for events owned by someone else.
 */
export async function getManageableEvent(user: AuthUser, eventId: string) {
  const event = await prisma.event.findFirst({ where: { id: eventId, deletedAt: null } });
  if (!event) throw notFound('Event not found.');
  if (user.role === 'ADMIN') return event;
  if (user.role === 'ORGANIZER' && event.organizerId === user.id) return event;
  throw forbidden('You can only manage your own events.');
}

/** Prisma filter restricting events to those the user can manage. */
export function manageableEventFilter(user: AuthUser) {
  return user.role === 'ADMIN' ? {} : { organizerId: user.id };
}
