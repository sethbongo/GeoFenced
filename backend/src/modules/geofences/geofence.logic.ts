import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import area from '@turf/area';
import kinks from '@turf/kinks';
import { point, polygon as turfPolygon } from '@turf/helpers';
import type { ErrorDetail } from '../../utils/errors.js';

/**
 * GeoJSON Polygon geometry (RFC 7946). Positions are [longitude, latitude].
 * GeoAttend accepts exactly one linear ring (the outer boundary, no holes).
 */
export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: [number, number][][];
}

/** A GPS reading. Mobile APIs report latitude first; GeoJSON stores longitude first. Keep them named. */
export interface GpsPoint {
  latitude: number;
  longitude: number;
}

export const MIN_AREA_M2 = 10;
export const MAX_AREA_M2 = 25_000_000; // 25 km²: anything larger is not a single venue.
export const MAX_VERTICES = 500;

export interface GeofenceValidationResult {
  valid: boolean;
  errors: ErrorDetail[];
  polygon?: GeoJsonPolygon;
  areaSquareMeters?: number;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function isValidLatitude(v: unknown): v is number {
  return isFiniteNumber(v) && v >= -90 && v <= 90;
}

export function isValidLongitude(v: unknown): v is number {
  return isFiniteNumber(v) && v >= -180 && v <= 180;
}

/**
 * Validates and normalises a GeoJSON polygon:
 * - type must be "Polygon" with exactly one ring;
 * - every position is [lng, lat] within valid ranges;
 * - the ring has at least three distinct points (it is closed automatically if needed);
 * - the ring must not self-intersect, and its area must be between MIN_AREA_M2 and MAX_AREA_M2.
 */
export function validateGeofencePolygon(input: unknown): GeofenceValidationResult {
  const fail = (message: string, field = 'boundary'): GeofenceValidationResult => ({
    valid: false,
    errors: [{ field, message }],
  });

  if (!input || typeof input !== 'object') return fail('Boundary must be a GeoJSON Polygon object.');
  const geo = input as { type?: unknown; coordinates?: unknown };
  if (geo.type !== 'Polygon') return fail('Boundary type must be "Polygon".', 'boundary.type');
  if (!Array.isArray(geo.coordinates) || geo.coordinates.length === 0) {
    return fail('Polygon coordinates must contain one linear ring.', 'boundary.coordinates');
  }
  if (geo.coordinates.length > 1) return fail('Polygons with holes are not supported; provide one outer ring.', 'boundary.coordinates');

  const ring = geo.coordinates[0];
  if (!Array.isArray(ring)) return fail('The polygon ring must be an array of [longitude, latitude] positions.', 'boundary.coordinates');
  if (ring.length > MAX_VERTICES + 1) return fail(`The boundary may have at most ${MAX_VERTICES} points.`, 'boundary.coordinates');

  const positions: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const pos = ring[i];
    if (!Array.isArray(pos) || pos.length < 2) return fail(`Position ${i} must be [longitude, latitude].`, `boundary.coordinates.0.${i}`);
    const [lng, lat] = pos;
    if (!isValidLongitude(lng)) return fail(`Position ${i} has an invalid longitude.`, `boundary.coordinates.0.${i}`);
    if (!isValidLatitude(lat)) return fail(`Position ${i} has an invalid latitude.`, `boundary.coordinates.0.${i}`);
    positions.push([lng, lat]);
  }

  // Close the ring if the client did not repeat the first position.
  const first = positions[0];
  const last = positions[positions.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) positions.push([first[0], first[1]]);

  const distinct = new Set(positions.slice(0, -1).map(([lng, lat]) => `${lng},${lat}`));
  if (distinct.size < 3) return fail('The boundary must contain at least three distinct points.', 'boundary.coordinates');

  const poly = turfPolygon([positions]);
  if (kinks(poly).features.length > 0) return fail('The boundary must not cross itself.', 'boundary.coordinates');

  const areaSquareMeters = area(poly);
  if (areaSquareMeters < MIN_AREA_M2) return fail('The boundary is too small or its points are collinear.', 'boundary.coordinates');
  if (areaSquareMeters > MAX_AREA_M2) return fail('The boundary is larger than 25 km² and cannot represent a single venue.', 'boundary.coordinates');

  return { valid: true, errors: [], polygon: { type: 'Polygon', coordinates: [positions] }, areaSquareMeters };
}

/**
 * Point-in-polygon test.
 * BOUNDARY RULE: a point lying exactly on an edge or vertex of the polygon is treated as INSIDE
 * (Turf.js booleanPointInPolygon with ignoreBoundary = false).
 * The GPS reading is converted to GeoJSON order [longitude, latitude] here and nowhere else.
 */
export function isPointInGeofence(gps: GpsPoint, boundary: GeoJsonPolygon): boolean {
  return booleanPointInPolygon(point([gps.longitude, gps.latitude]), boundary, { ignoreBoundary: false });
}
