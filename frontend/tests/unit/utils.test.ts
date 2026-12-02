import { describe, expect, it } from 'vitest';
import { fmtDateTime, fromManilaParts, toManilaParts } from '../../src/utils/format';
import { distinctPointCount, secondsLeft } from '../../src/utils/geo';

describe('Asia/Manila conversions', () => {
  it('splits a UTC instant into Manila date and time', () => {
    expect(toManilaParts('2026-12-09T16:30:00.000Z')).toEqual({ date: '2026-12-10', time: '00:30' });
  });
  it('builds a UTC instant from Manila form values', () => {
    expect(fromManilaParts('2026-12-10', '08:00')).toBe('2026-12-10T00:00:00.000Z');
  });
  it('round-trips', () => {
    const iso = '2026-07-01T05:45:00.000Z';
    const p = toManilaParts(iso);
    expect(fromManilaParts(p.date, p.time)).toBe(iso);
  });
  it('formats in Manila regardless of the browser zone', () => {
    expect(fmtDateTime('2026-12-10T01:05:00.000Z')).toMatch(/9:05/);
  });
});

describe('geo helpers', () => {
  it('counts distinct polygon corners, ignoring the closing point', () => {
    expect(distinctPointCount({ type: 'Polygon', coordinates: [[[1, 1], [2, 1], [2, 2], [1, 1]]] })).toBe(3);
    expect(distinctPointCount({ type: 'Polygon', coordinates: [[[1, 1], [1, 1], [2, 2], [1, 1]]] })).toBe(2);
  });
  it('computes the countdown from the server clock offset', () => {
    const now = Date.parse('2026-12-10T01:00:00.000Z');
    expect(secondsLeft('2026-12-10T01:00:30.000Z', 0, now)).toBe(30);
    // Server clock 5 s ahead of the browser: 25 s remain.
    expect(secondsLeft('2026-12-10T01:00:30.000Z', 5000, now)).toBe(25);
    expect(secondsLeft('2026-12-10T00:59:00.000Z', 0, now)).toBe(0);
  });
});
