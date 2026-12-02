import { describe, expect, it } from 'vitest';
import { buildQrPayload, parseQrPayload } from '../../src/modules/qr-tokens/qr.logic.js';
import { computeEffectiveStatus, isAcceptingAttendance, isAttendanceWindowOpen } from '../../src/services/event-status.service.js';
import { csvCell, toCsv } from '../../src/utils/csv.js';
import { generateToken, sha256 } from '../../src/utils/crypto.js';
import { formatManila, manilaDateKey, manilaDayStart } from '../../src/utils/time.js';

const EVENT_ID = '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69';

describe('QR payload', () => {
  it('round-trips a generated payload', () => {
    const token = generateToken();
    expect(token).toHaveLength(43);
    expect(parseQrPayload(buildQrPayload(EVENT_ID, token))).toEqual({ eventId: EVENT_ID, token });
  });

  it.each([
    ['empty', ''],
    ['number', 123],
    ['wrong prefix', `OTHER:1:${EVENT_ID}:${'a'.repeat(43)}`],
    ['wrong version', `GEOATTEND:2:${EVENT_ID}:${'a'.repeat(43)}`],
    ['bad uuid', `GEOATTEND:1:not-a-uuid:${'a'.repeat(43)}`],
    ['short token', `GEOATTEND:1:${EVENT_ID}:abc`],
    ['illegal characters', `GEOATTEND:1:${EVENT_ID}:${'+'.repeat(43)}`],
    ['url', 'https://example.com'],
    ['too long', 'x'.repeat(500)],
  ])('rejects %s', (_n, value) => {
    expect(parseQrPayload(value)).toBeNull();
  });

  it('produces distinct unpredictable tokens and stable hashes', () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => generateToken()));
    expect(tokens.size).toBe(1000);
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('CSV', () => {
  it('neutralises formula injection', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('quotes commas, quotes and newlines and keeps unicode', () => {
    expect(csvCell('Dela Cruz, Juan')).toBe('"Dela Cruz, Juan"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell('Peñafrancia')).toBe('Peñafrancia');
    expect(csvCell(null)).toBe('');
    expect(csvCell(42)).toBe('42');
  });

  it('builds a BOM-prefixed CRLF document', () => {
    const csv = toCsv(['A', 'B'], [[1, 'x']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('A,B\r\n1,x\r\n');
  });
});

describe('Asia/Manila time helpers', () => {
  it('formats UTC timestamps in UTC+08:00', () => {
    expect(formatManila(new Date('2026-03-01T16:30:05Z'))).toBe('2026-03-02 00:30:05');
    expect(formatManila(null)).toBe('');
    expect(manilaDateKey(new Date('2026-03-01T15:59:59Z'))).toBe('2026-03-01');
    expect(manilaDayStart('2026-03-02').toISOString()).toBe('2026-03-01T16:00:00.000Z');
  });
});

describe('event status lifecycle', () => {
  const base = {
    startTime: new Date('2026-05-01T01:00:00Z'),
    endTime: new Date('2026-05-01T03:00:00Z'),
    attendanceStart: new Date('2026-05-01T00:45:00Z'),
    attendanceEnd: new Date('2026-05-01T01:30:00Z'),
  };
  it('keeps DRAFT, CANCELLED and COMPLETED as stored', () => {
    expect(computeEffectiveStatus({ ...base, status: 'DRAFT' }, new Date('2026-05-01T02:00:00Z'))).toBe('DRAFT');
    expect(computeEffectiveStatus({ ...base, status: 'CANCELLED' }, new Date('2026-05-01T02:00:00Z'))).toBe('CANCELLED');
  });
  it('moves PUBLISHED → ACTIVE → COMPLETED with the schedule', () => {
    const e = { ...base, status: 'PUBLISHED' as const };
    expect(computeEffectiveStatus(e, new Date('2026-05-01T00:00:00Z'))).toBe('PUBLISHED');
    expect(computeEffectiveStatus(e, new Date('2026-05-01T00:50:00Z'))).toBe('ACTIVE');
    expect(computeEffectiveStatus(e, new Date('2026-05-01T03:00:01Z'))).toBe('COMPLETED');
  });
  it('accepts attendance only inside the window', () => {
    const e = { ...base, status: 'ACTIVE' as const };
    expect(isAttendanceWindowOpen(e, new Date('2026-05-01T00:44:59Z'))).toBe(false);
    expect(isAcceptingAttendance(e, new Date('2026-05-01T01:00:00Z'))).toBe(true);
    expect(isAcceptingAttendance(e, new Date('2026-05-01T01:30:01Z'))).toBe(false);
    expect(isAcceptingAttendance({ ...e, status: 'CANCELLED' }, new Date('2026-05-01T01:00:00Z'))).toBe(false);
  });
});
