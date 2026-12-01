/**
 * QR payload format (versioned, contains no personal data or credentials):
 *
 *   GEOATTEND:1:<eventId UUID>:<token>
 *
 * <token> is 32 random bytes from crypto.randomBytes, base64url encoded (43 characters).
 * Only SHA-256(token) is stored in the database.
 */
export const QR_PREFIX = 'GEOATTEND';
export const QR_VERSION = '1';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const QR_PATTERN = new RegExp(`^${QR_PREFIX}:${QR_VERSION}:(${UUID}):([A-Za-z0-9_-]{43})$`, 'i');

export function buildQrPayload(eventId: string, token: string): string {
  return `${QR_PREFIX}:${QR_VERSION}:${eventId}:${token}`;
}

export function parseQrPayload(data: unknown): { eventId: string; token: string } | null {
  if (typeof data !== 'string' || data.length > 200) return null;
  const match = QR_PATTERN.exec(data.trim());
  if (!match) return null;
  return { eventId: match[1].toLowerCase(), token: match[2] };
}
