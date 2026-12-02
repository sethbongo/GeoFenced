/**
 * Technology integration evaluation (ITSD 85 §20): geofence + QR verification against a RUNNING deployment.
 *
 *   EVAL_BASE_URL=http://127.0.0.1:18080 EVAL_ORGANIZER_EMAIL=organizer@geoattend.local EVAL_PASSWORD=... npm run evaluate
 *
 * It creates one evaluation event with a known rectangular geofence, registers clearly labelled evaluation
 * attendee accounts (eval-<run>-<n>@eval.geoattend.local), submits controlled check-ins with known expected
 * outcomes, and writes the measured results to docs/evaluation/results/. Nothing here is hand-entered:
 * every "actual" value is the server's response.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.EVAL_BASE_URL ?? 'http://127.0.0.1:18080').replace(/\/$/, '');
const API = `${BASE}/api/v1`;
const ORGANIZER = process.env.EVAL_ORGANIZER_EMAIL ?? 'organizer@geoattend.local';
const PASSWORD = process.env.EVAL_PASSWORD ?? 'Password123!';
const RUN = Date.now().toString(36);

// Evaluation venue: rectangle ≈ 89 m (N–S) × 88 m (E–W). GeoJSON order is [lng, lat].
const LAT_MIN = 8.4848, LAT_MAX = 8.4856, LNG_MIN = 124.656, LNG_MAX = 124.6568;
const CENTER = { lat: (LAT_MIN + LAT_MAX) / 2, lng: (LNG_MIN + LNG_MAX) / 2 };
const M_PER_DEG_LAT = 110574;
const M_PER_DEG_LNG = 111320 * Math.cos((CENTER.lat * Math.PI) / 180);
const dLat = (m: number) => m / M_PER_DEG_LAT;
const dLng = (m: number) => m / M_PER_DEG_LNG;
const BOUNDARY = { type: 'Polygon', coordinates: [[[LNG_MIN, LAT_MIN], [LNG_MAX, LAT_MIN], [LNG_MAX, LAT_MAX], [LNG_MIN, LAT_MAX], [LNG_MIN, LAT_MIN]]] };

type Expect = 'ACCEPTED' | 'REJECTED';
interface GeoCase {
  id: string;
  description: string;
  latitude?: unknown;
  longitude?: unknown;
  accuracy?: unknown;
  ageSeconds?: number;
  isMocked?: boolean;
  expected: Expect;
  expectedCode?: string;
}

const GEO_CASES: GeoCase[] = [
  { id: 'G01', description: 'Venue center, accuracy 8 m', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8, expected: 'ACCEPTED' },
  { id: 'G02', description: 'Inside, 20 m north of center', latitude: CENTER.lat + dLat(20), longitude: CENTER.lng, accuracy: 10, expected: 'ACCEPTED' },
  { id: 'G03', description: 'Inside, 20 m south of center', latitude: CENTER.lat - dLat(20), longitude: CENTER.lng, accuracy: 12, expected: 'ACCEPTED' },
  { id: 'G04', description: 'Inside, 20 m east of center', latitude: CENTER.lat, longitude: CENTER.lng + dLng(20), accuracy: 6, expected: 'ACCEPTED' },
  { id: 'G05', description: 'Inside, 20 m west of center', latitude: CENTER.lat, longitude: CENTER.lng - dLng(20), accuracy: 15, expected: 'ACCEPTED' },
  { id: 'G06', description: 'Inside, near NE corner (5 m in)', latitude: LAT_MAX - dLat(5), longitude: LNG_MAX - dLng(5), accuracy: 9, expected: 'ACCEPTED' },
  { id: 'G07', description: 'Inside, near SW corner (5 m in)', latitude: LAT_MIN + dLat(5), longitude: LNG_MIN + dLng(5), accuracy: 9, expected: 'ACCEPTED' },
  { id: 'G08', description: 'Inside, near NW corner (5 m in)', latitude: LAT_MAX - dLat(5), longitude: LNG_MIN + dLng(5), accuracy: 18, expected: 'ACCEPTED' },
  { id: 'G09', description: 'Inside, near SE corner (5 m in)', latitude: LAT_MIN + dLat(5), longitude: LNG_MAX - dLng(5), accuracy: 22, expected: 'ACCEPTED' },
  { id: 'G10', description: 'Near boundary, 1 m inside north edge', latitude: LAT_MAX - dLat(1), longitude: CENTER.lng, accuracy: 5, expected: 'ACCEPTED' },
  { id: 'G11', description: 'Near boundary, 1 m inside east edge', latitude: CENTER.lat, longitude: LNG_MAX - dLng(1), accuracy: 5, expected: 'ACCEPTED' },
  { id: 'G12', description: 'Exactly on south edge (boundary rule: inside)', latitude: LAT_MIN, longitude: CENTER.lng, accuracy: 5, expected: 'ACCEPTED' },
  { id: 'G13', description: 'Exactly on SW vertex (boundary rule: inside)', latitude: LAT_MIN, longitude: LNG_MIN, accuracy: 5, expected: 'ACCEPTED' },
  { id: 'G14', description: 'Near boundary, 1 m outside north edge', latitude: LAT_MAX + dLat(1), longitude: CENTER.lng, accuracy: 5, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G15', description: 'Near boundary, 3 m outside east edge', latitude: CENTER.lat, longitude: LNG_MAX + dLng(3), accuracy: 5, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G16', description: 'Outside, 10 m west of west edge', latitude: CENTER.lat, longitude: LNG_MIN - dLng(10), accuracy: 8, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G17', description: 'Outside, 25 m south of south edge', latitude: LAT_MIN - dLat(25), longitude: CENTER.lng, accuracy: 8, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G18', description: 'Outside, 100 m north', latitude: LAT_MAX + dLat(100), longitude: CENTER.lng, accuracy: 8, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G19', description: 'Outside, 1 km east', latitude: CENTER.lat, longitude: CENTER.lng + dLng(1000), accuracy: 8, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G20', description: 'Outside, about 5 km away', latitude: CENTER.lat + dLat(3500), longitude: CENTER.lng + dLng(3500), accuracy: 8, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G21', description: 'Outside diagonal, 5 m beyond NE corner', latitude: LAT_MAX + dLat(5), longitude: LNG_MAX + dLng(5), accuracy: 5, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G22', description: 'Outside 10 m, accuracy circle overlaps venue (point rule)', latitude: LAT_MAX + dLat(10), longitude: CENTER.lng, accuracy: 20, expected: 'REJECTED', expectedCode: 'OUTSIDE_GEOFENCE' },
  { id: 'G23', description: 'Inside, accuracy exactly at 30 m limit', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 30, expected: 'ACCEPTED' },
  { id: 'G24', description: 'Inside, accuracy 30.5 m (just over limit)', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 30.5, expected: 'REJECTED', expectedCode: 'LOW_GPS_ACCURACY' },
  { id: 'G25', description: 'Inside, accuracy 45 m', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 45, expected: 'REJECTED', expectedCode: 'LOW_GPS_ACCURACY' },
  { id: 'G26', description: 'Inside, accuracy 150 m (cell-tower fix)', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 150, expected: 'REJECTED', expectedCode: 'LOW_GPS_ACCURACY' },
  { id: 'G27', description: 'Inside, accuracy 1 m', latitude: CENTER.lat + dLat(10), longitude: CENTER.lng - dLng(10), accuracy: 1, expected: 'ACCEPTED' },
  { id: 'G28', description: 'Inside, reading 90 s old (within 120 s limit)', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8, ageSeconds: 90, expected: 'ACCEPTED' },
  { id: 'G29', description: 'Inside, reading 5 minutes old (stale)', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8, ageSeconds: 300, expected: 'REJECTED', expectedCode: 'STALE_LOCATION' },
  { id: 'G30', description: 'Inside, reading dated 3 minutes in the future', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8, ageSeconds: -180, expected: 'REJECTED', expectedCode: 'STALE_LOCATION' },
  { id: 'G31', description: 'Latitude/longitude swapped (lat = 124.6564)', latitude: CENTER.lng, longitude: CENTER.lat, accuracy: 8, expected: 'REJECTED', expectedCode: 'INVALID_LOCATION' },
  { id: 'G32', description: 'Latitude out of range (95)', latitude: 95, longitude: CENTER.lng, accuracy: 8, expected: 'REJECTED', expectedCode: 'INVALID_LOCATION' },
  { id: 'G33', description: 'Accuracy missing', latitude: CENTER.lat, longitude: CENTER.lng, expected: 'REJECTED', expectedCode: 'INVALID_LOCATION' },
  { id: 'G34', description: 'Inside, platform reports mock location', latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8, isMocked: true, expected: 'REJECTED', expectedCode: 'MOCK_LOCATION_DETECTED' },
];

interface Result {
  id: string;
  group: 'geofence' | 'qr';
  description: string;
  input: Record<string, unknown>;
  expected: Expect;
  expectedCode?: string;
  actual: Expect;
  actualCode: string;
  httpStatus: number;
  roundTripMs: number;
  correct: boolean;
}

async function call(method: string, url: string, token?: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const started = performance.now();
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = performance.now() - started;
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  return { status: res.status, json, ms };
}

async function must(method: string, url: string, token: string | undefined, body: unknown, expectStatus: number) {
  const r = await call(method, url, token, body);
  if (r.status !== expectStatus) throw new Error(`${method} ${url} -> ${r.status}: ${JSON.stringify(r.json)}`);
  return r.json;
}

let attendeeSeq = 0;
async function newAttendee(): Promise<string> {
  attendeeSeq += 1;
  const email = `eval-${RUN}-${attendeeSeq}@eval.geoattend.local`;
  const r = await must('POST', '/auth/register', undefined, { fullName: `Evaluation Respondent ${attendeeSeq}`, email, password: 'EvalOnly123', privacyConsent: true }, 201);
  return r.data.accessToken as string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const health = (await (await fetch(`${BASE}/api/health`)).json()) as Record<string, unknown>;
  console.log('Target:', BASE, health);
  const org = (await must('POST', '/auth/login', undefined, { email: ORGANIZER, password: PASSWORD }, 200)).data.accessToken as string;

  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const mkEvent = async (title: string, ttl: number) => {
    const e = (await must('POST', '/events', org, {
      title, description: 'Automated technology-integration evaluation event.', category: 'Other',
      startTime: iso(now - 5 * 60_000), endTime: iso(now + 3 * 3600_000), attendanceStart: iso(now - 5 * 60_000), attendanceEnd: iso(now + 2 * 3600_000),
      venueName: 'Evaluation venue', venueAddress: 'Controlled test polygon', qrTtlSeconds: ttl, expectedAttendees: 60,
    }, 201)).data;
    await must('PUT', `/events/${e.id}/geofence`, org, { boundary: BOUNDARY, gpsAccuracyLimit: 30 }, 201);
    await must('PATCH', `/events/${e.id}/status`, org, { status: 'PUBLISHED' }, 200);
    return e.id as string;
  };
  const eventId = await mkEvent(`Evaluation ${RUN}`, 30);
  const otherEventId = await mkEvent(`Evaluation ${RUN} (second event)`, 30);
  const issue = async (id = eventId) => (await must('POST', `/events/${id}/qr-tokens`, org, {}, 201)).data.qrData as string;

  const results: Result[] = [];
  const record = (r: Omit<Result, 'correct'>) => {
    const correct = r.actual === r.expected && (!r.expectedCode || r.expectedCode === r.actualCode);
    results.push({ ...r, correct });
    console.log(`${correct ? 'PASS' : 'FAIL'} ${r.id} expected ${r.expected}${r.expectedCode ? `/${r.expectedCode}` : ''} got ${r.actual}/${r.actualCode} (${r.roundTripMs.toFixed(1)} ms)`);
  };
  const outcome = (status: number, json: { data?: { result?: string }; error?: { code?: string } }) => ({
    actual: (status === 201 && json.data?.result === 'ACCEPTED' ? 'ACCEPTED' : 'REJECTED') as Expect,
    actualCode: status === 201 ? 'ACCEPTED' : (json.error?.code ?? `HTTP_${status}`),
  });

  // --- Geofence cases: each with a fresh attendee and a fresh QR token ---
  for (const c of GEO_CASES) {
    const token = await newAttendee();
    const qrData = await issue();
    const body: Record<string, unknown> = {
      eventId, qrData, latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy,
      locationTimestamp: new Date(Date.now() - (c.ageSeconds ?? 2) * 1000).toISOString(), isMocked: c.isMocked ?? false,
    };
    const r = await call('POST', '/attendance/check-in', token, body);
    const { qrData: _q, ...input } = body;
    record({ id: c.id, group: 'geofence', description: c.description, input, expected: c.expected, expectedCode: c.expectedCode, ...outcome(r.status, r.json), httpStatus: r.status, roundTripMs: r.ms });
  }

  // --- QR cases ---
  const inside = { latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 8 };
  const qrCase = async (id: string, description: string, qrData: string, expected: Expect, expectedCode?: string, token?: string, selectedEvent = eventId) => {
    const t = token ?? (await newAttendee());
    const r = await call('POST', '/attendance/check-in', t, { eventId: selectedEvent, qrData, ...inside, locationTimestamp: new Date().toISOString(), isMocked: false });
    record({ id, group: 'qr', description, input: { qr: description }, expected, expectedCode, ...outcome(r.status, r.json), httpStatus: r.status, roundTripMs: r.ms });
    return t;
  };

  await qrCase('Q01', 'Valid, current token', await issue(), 'ACCEPTED');
  const shortEvent = await mkEvent(`Evaluation ${RUN} (10 s QR)`, 10);
  const soonExpired = await issue(shortEvent);
  console.log('Waiting 11 s for a 10-second token to expire…');
  await sleep(11_000);
  await qrCase('Q02', 'Expired token (10 s validity, used after 11 s)', soonExpired, 'REJECTED', 'QR_EXPIRED', undefined, shortEvent);
  await qrCase('Q03', 'Unknown random token (well-formed)', `GEOATTEND:1:${eventId}:${'Z'.repeat(43)}`, 'REJECTED', 'INVALID_QR');
  await qrCase('Q04', 'Malformed QR text (a URL)', 'https://example.com/attendance', 'REJECTED', 'INVALID_QR');
  const toRevoke = await issue();
  await must('POST', `/events/${eventId}/qr-tokens/revoke`, org, {}, 200);
  await qrCase('Q05', 'Revoked token', toRevoke, 'REJECTED', 'QR_REVOKED');
  await qrCase('Q06', 'Token of a different event than the one selected', await issue(otherEventId), 'REJECTED', 'QR_EVENT_MISMATCH');
  const genuine = await issue();
  await qrCase('Q07', 'Tampered payload (event id replaced)', genuine.replace(eventId, otherEventId), 'REJECTED', 'INVALID_QR', undefined, otherEventId);

  const shared = await issue();
  for (let i = 1; i <= 5; i++) await qrCase(`Q08.${i}`, `Same valid token, attendee ${i} of 5`, shared, 'ACCEPTED');
  const repeat = await newAttendee();
  await qrCase('Q09.1', 'Same attendee, first scan', shared, 'ACCEPTED', undefined, repeat);
  await qrCase('Q09.2', 'Same attendee, second scan (duplicate)', shared, 'REJECTED', 'DUPLICATE_ATTENDANCE', repeat);

  const racer = await newAttendee();
  const raceToken = await issue();
  const race = await Promise.all(
    Array.from({ length: 6 }, () => call('POST', '/attendance/check-in', racer, { eventId, qrData: raceToken, ...inside, locationTimestamp: new Date().toISOString(), isMocked: false })),
  );
  const accepted = race.filter((r) => r.status === 201).length;
  const dupes = race.filter((r) => r.status === 409 && r.json.error?.code === 'DUPLICATE_ATTENDANCE').length;
  results.push({
    id: 'Q10', group: 'qr', description: '6 simultaneous requests by one attendee', input: { concurrent: 6 },
    expected: 'ACCEPTED', expectedCode: '1 accepted, 5 DUPLICATE_ATTENDANCE', actual: accepted === 1 ? 'ACCEPTED' : 'REJECTED',
    actualCode: `${accepted} accepted, ${dupes} DUPLICATE_ATTENDANCE`, httpStatus: 0, roundTripMs: race.reduce((s, r) => s + r.ms, 0) / race.length,
    correct: accepted === 1 && dupes === 5,
  });
  console.log(`${accepted === 1 && dupes === 5 ? 'PASS' : 'FAIL'} Q10 ${accepted} accepted, ${dupes} duplicates`);

  // --- Server-side processing time (stored per attempt) ---
  const attempts = (await must('GET', `/attendance/attempts?eventId=${eventId}&pageSize=100`, org, undefined, 200)).data as { responseTimeMs: number | null; result: string }[];
  const serverMs = attempts.map((a) => a.responseTimeMs).filter((v): v is number => typeof v === 'number');

  // --- Metrics ---
  const geo = results.filter((r) => r.group === 'geofence');
  const qr = results.filter((r) => r.group === 'qr');
  const decisionMetrics = (set: Result[]) => {
    const shouldReject = set.filter((r) => r.expected === 'REJECTED');
    const shouldAccept = set.filter((r) => r.expected === 'ACCEPTED');
    const falseAccept = shouldReject.filter((r) => r.actual === 'ACCEPTED').length;
    const falseReject = shouldAccept.filter((r) => r.actual === 'REJECTED').length;
    return {
      cases: set.length,
      correct: set.filter((r) => r.correct).length,
      accuracyPct: round((set.filter((r) => r.correct).length / set.length) * 100),
      expectedAccept: shouldAccept.length,
      expectedReject: shouldReject.length,
      falseAcceptances: falseAccept,
      falseRejections: falseReject,
      falseAcceptanceRatePct: round(shouldReject.length ? (falseAccept / shouldReject.length) * 100 : 0),
      falseRejectionRatePct: round(shouldAccept.length ? (falseReject / shouldAccept.length) * 100 : 0),
    };
  };
  const stats = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    const pct = (p: number) => s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
    return { n: s.length, mean: round(s.reduce((a, b) => a + b, 0) / s.length), median: round(pct(50)), p95: round(pct(95)), min: round(s[0]), max: round(s[s.length - 1]) };
  };

  const report = {
    runId: RUN,
    executedAt: new Date().toISOString(),
    environment: {
      target: BASE,
      api: health,
      client: { os: `${os.type()} ${os.release()}`, node: process.version, cpu: os.cpus()[0]?.model, network: 'loopback via Caddy reverse proxy (Docker Compose)' },
      geofence: { boundary: BOUNDARY, approxSizeMeters: { northSouth: round((LAT_MAX - LAT_MIN) * M_PER_DEG_LAT), eastWest: round((LNG_MAX - LNG_MIN) * M_PER_DEG_LNG) }, gpsAccuracyLimitM: 30, boundaryRule: 'points on an edge or vertex count as inside' },
    },
    metrics: {
      geofence: decisionMetrics(geo),
      qr: decisionMetrics(qr),
      overall: decisionMetrics(results),
      roundTripMs: stats(results.map((r) => r.roundTripMs)),
      serverProcessingMs: stats(serverMs),
    },
    results,
  };

  const here = path.dirname(fileURLToPath(import.meta.url));
  const outDir = path.resolve(here, '../../docs/evaluation/results');
  mkdirSync(outDir, { recursive: true });
  const stamp = report.executedAt.slice(0, 19).replace(/[:T]/g, '-');
  writeFileSync(path.join(outDir, `evaluation-${stamp}.json`), JSON.stringify(report, null, 2));
  writeFileSync(path.join(outDir, `evaluation-${stamp}.md`), toMarkdown(report));
  writeFileSync(path.join(outDir, 'latest.md'), toMarkdown(report));
  console.log(JSON.stringify(report.metrics, null, 2));
  console.log(`Written to ${outDir}`);
}

const round = (n: number) => Math.round(n * 100) / 100;

function toMarkdown(r: { runId: string; executedAt: string; environment: Record<string, unknown>; metrics: Record<string, Record<string, unknown>>; results: Result[] }) {
  const m = r.metrics;
  const row = (x: Result) =>
    `| ${x.id} | ${x.description} | ${x.expected}${x.expectedCode ? ` (${x.expectedCode})` : ''} | ${x.actual} (${x.actualCode}) | ${x.httpStatus || '—'} | ${x.roundTripMs.toFixed(1)} | ${x.correct ? 'Yes' : '**No**'} |`;
  const geo = m.geofence as Record<string, number>;
  const qr = m.qr as Record<string, number>;
  const rt = m.roundTripMs as Record<string, number>;
  const sv = m.serverProcessingMs as Record<string, number>;
  const env = r.environment as { target: string; api: Record<string, unknown>; client: Record<string, unknown> };
  return `# GeoAttend technology integration evaluation

Generated by \`backend/scripts/evaluate.ts\` (run \`${r.runId}\`) at ${r.executedAt} (UTC). All "actual" values are server responses.

## Environment

- Target: ${env.target} (API version ${String(env.api.version)}, commit \`${String(env.api.commitSha)}\`, database ${String(env.api.database)})
- Client: ${String(env.client.os)}, Node ${String(env.client.node)}, ${String(env.client.cpu)}
- Network: ${String(env.client.network)}
- Geofence: rectangle about 89 m × 88 m, GPS accuracy limit 30 m, boundary points count as inside.

## Summary

| Measure | Geofence cases | QR cases |
|---|---|---|
| Cases | ${geo.cases} | ${qr.cases} |
| Correct outcomes | ${geo.correct} | ${qr.correct} |
| Verification accuracy | ${geo.accuracyPct}% | ${qr.accuracyPct}% |
| False acceptance rate | ${geo.falseAcceptanceRatePct}% (${geo.falseAcceptances}/${geo.expectedReject}) | ${qr.falseAcceptanceRatePct}% (${qr.falseAcceptances}/${qr.expectedReject}) |
| False rejection rate | ${geo.falseRejectionRatePct}% (${geo.falseRejections}/${geo.expectedAccept}) | ${qr.falseRejectionRatePct}% (${qr.falseRejections}/${qr.expectedAccept}) |

Response time over ${rt.n} check-in requests (client round trip): mean ${rt.mean} ms, median ${rt.median} ms, 95th percentile ${rt.p95} ms, max ${rt.max} ms.
Server processing time recorded per attempt (${sv.n} attempts): mean ${sv.mean} ms, median ${sv.median} ms, 95th percentile ${sv.p95} ms.

## Geofence verification cases

| ID | Case | Expected | Actual | HTTP | Round trip (ms) | Correct |
|---|---|---|---|---|---|---|
${r.results.filter((x) => x.group === 'geofence').map(row).join('\n')}

## QR token cases

| ID | Case | Expected | Actual | HTTP | Round trip (ms) | Correct |
|---|---|---|---|---|---|---|
${r.results.filter((x) => x.group === 'qr').map(row).join('\n')}

## Limitations

These are controlled synthetic coordinates submitted to the real server. They measure the correctness of the server-side
verification rules, not real-world GPS error. Field testing at the actual venue with physical phones is still required to
choose the accuracy limit and to estimate false rejections caused by poor GPS reception indoors.
`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
