import { describe, expect, it } from 'vitest';
import { isPointInGeofence, validateGeofencePolygon, type GeoJsonPolygon } from '../../src/modules/geofences/geofence.logic.js';
import { VENUE_A, VENUE_B, INSIDE_A, OUTSIDE_A, INSIDE_B } from '../helpers/factories.js';

const A = VENUE_A as GeoJsonPolygon;
const B = VENUE_B as GeoJsonPolygon;

describe('isPointInGeofence', () => {
  it('accepts a point inside the polygon', () => {
    expect(isPointInGeofence(INSIDE_A, A)).toBe(true);
  });

  it('rejects a point outside the polygon', () => {
    expect(isPointInGeofence(OUTSIDE_A, A)).toBe(false);
  });

  it('treats a point exactly on an edge as INSIDE (documented boundary rule)', () => {
    expect(isPointInGeofence({ latitude: 8.484, longitude: 124.657 }, A)).toBe(true);
    expect(isPointInGeofence({ latitude: 8.485, longitude: 124.658 }, A)).toBe(true);
  });

  it('treats a vertex as INSIDE', () => {
    expect(isPointInGeofence({ latitude: 8.484, longitude: 124.656 }, A)).toBe(true);
  });

  it('rejects a point just beyond the edge', () => {
    expect(isPointInGeofence({ latitude: 8.48399, longitude: 124.657 }, A)).toBe(false);
  });

  it('uses [longitude, latitude] order — swapping the GPS values changes the result', () => {
    const poly: GeoJsonPolygon = { type: 'Polygon', coordinates: [[[10, 20], [10.01, 20], [10.01, 20.01], [10, 20.01], [10, 20]]] };
    expect(isPointInGeofence({ latitude: 20.005, longitude: 10.005 }, poly)).toBe(true);
    expect(isPointInGeofence({ latitude: 10.005, longitude: 20.005 }, poly)).toBe(false);
  });

  it('evaluates each event against its own geofence', () => {
    expect(isPointInGeofence(INSIDE_A, B)).toBe(false);
    expect(isPointInGeofence(INSIDE_B, B)).toBe(true);
    expect(isPointInGeofence(INSIDE_B, A)).toBe(false);
  });

  it('handles concave polygons correctly', () => {
    // L-shaped venue: the notch (upper-right) is outside.
    const L: GeoJsonPolygon = {
      type: 'Polygon',
      coordinates: [[[0, 0], [0.002, 0], [0.002, 0.001], [0.001, 0.001], [0.001, 0.002], [0, 0.002], [0, 0]]],
    };
    expect(isPointInGeofence({ latitude: 0.0005, longitude: 0.0015 }, L)).toBe(true);
    expect(isPointInGeofence({ latitude: 0.0015, longitude: 0.0015 }, L)).toBe(false);
    expect(isPointInGeofence({ latitude: 0.0015, longitude: 0.0005 }, L)).toBe(true);
  });
});

describe('validateGeofencePolygon', () => {
  it('accepts a valid polygon and computes its area', () => {
    const r = validateGeofencePolygon(VENUE_A);
    expect(r.valid).toBe(true);
    expect(r.areaSquareMeters).toBeGreaterThan(40000);
    expect(r.areaSquareMeters).toBeLessThan(55000);
  });

  it('closes an open ring automatically', () => {
    const open = { type: 'Polygon', coordinates: [VENUE_A.coordinates[0].slice(0, 4)] };
    const r = validateGeofencePolygon(open);
    expect(r.valid).toBe(true);
    expect(r.polygon!.coordinates[0]).toHaveLength(5);
    expect(r.polygon!.coordinates[0][0]).toEqual(r.polygon!.coordinates[0][4]);
  });

  it.each([
    ['non-object', null],
    ['wrong type', { type: 'Point', coordinates: [1, 2] }],
    ['empty coordinates', { type: 'Polygon', coordinates: [] }],
    ['holes', { type: 'Polygon', coordinates: [VENUE_A.coordinates[0], VENUE_A.coordinates[0]] }],
    ['ring not an array', { type: 'Polygon', coordinates: ['x'] }],
    ['fewer than three distinct points', { type: 'Polygon', coordinates: [[[1, 1], [1.001, 1], [1, 1], [1.001, 1]]] }],
    ['invalid latitude', { type: 'Polygon', coordinates: [[[1, 95], [1.001, 1], [1, 1.001], [1, 95]]] }],
    ['invalid longitude', { type: 'Polygon', coordinates: [[[181, 1], [1.001, 1], [1, 1.001], [181, 1]]] }],
    ['non-numeric position', { type: 'Polygon', coordinates: [[['a', 1], [1.001, 1], [1, 1.001]]] }],
    ['short position', { type: 'Polygon', coordinates: [[[1], [1.001, 1], [1, 1.001]]] }],
    ['self-intersecting (bow-tie)', { type: 'Polygon', coordinates: [[[0, 0], [0.001, 0.001], [0.001, 0], [0, 0.001], [0, 0]]] }],
    ['collinear points', { type: 'Polygon', coordinates: [[[0, 0], [0.001, 0], [0.002, 0], [0, 0]]] }],
    ['too large', { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] }],
  ])('rejects %s', (_name, input) => {
    const r = validateGeofencePolygon(input);
    expect(r.valid).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('rejects polygons with too many vertices', () => {
    const ring = Array.from({ length: 600 }, (_, i) => {
      const a = (i / 600) * Math.PI * 2;
      return [0.001 * Math.cos(a), 0.001 * Math.sin(a)];
    });
    expect(validateGeofencePolygon({ type: 'Polygon', coordinates: [ring] }).valid).toBe(false);
  });
});
