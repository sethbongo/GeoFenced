import type { GeoJsonPolygon } from '../types/api';

/** Number of distinct corner points in the polygon's outer ring (closing point not counted). */
export function distinctPointCount(p: GeoJsonPolygon): number {
  const ring = p.coordinates[0] ?? [];
  const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
  return new Set(pts.map(([lng, lat]) => `${lng},${lat}`)).size;
}

/** Seconds left until `expiresAt`, corrected by the offset between server and browser clocks. */
export function secondsLeft(expiresAt: string, serverOffsetMs: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - (now + serverOffsetMs)) / 1000));
}
