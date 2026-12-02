import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadOpenApiSpec } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma.js';
import { api, auth, resetDb, userWithToken } from '../helpers/factories.js';

/** Every implemented route. The test fails if a route is missing from the spec or the spec lists a route Express does not serve. */
const ROUTES: [string, string][] = [
  ['get', '/api/health'],
  ['post', '/api/v1/auth/register'],
  ['post', '/api/v1/auth/login'],
  ['post', '/api/v1/auth/refresh'],
  ['post', '/api/v1/auth/logout'],
  ['get', '/api/v1/auth/me'],
  ['patch', '/api/v1/auth/me'],
  ['post', '/api/v1/auth/change-password'],
  ['get', '/api/v1/users'],
  ['post', '/api/v1/users'],
  ['get', '/api/v1/users/{id}'],
  ['patch', '/api/v1/users/{id}'],
  ['delete', '/api/v1/users/{id}'],
  ['get', '/api/v1/events'],
  ['post', '/api/v1/events'],
  ['get', '/api/v1/events/categories'],
  ['get', '/api/v1/events/{id}'],
  ['patch', '/api/v1/events/{id}'],
  ['delete', '/api/v1/events/{id}'],
  ['patch', '/api/v1/events/{id}/status'],
  ['get', '/api/v1/events/{id}/geofence'],
  ['put', '/api/v1/events/{id}/geofence'],
  ['delete', '/api/v1/events/{id}/geofence'],
  ['post', '/api/v1/events/{id}/qr-tokens'],
  ['get', '/api/v1/events/{id}/qr-tokens/current'],
  ['post', '/api/v1/events/{id}/qr-tokens/revoke'],
  ['post', '/api/v1/attendance/check-in'],
  ['get', '/api/v1/attendance'],
  ['get', '/api/v1/attendance/me'],
  ['get', '/api/v1/attendance/attempts'],
  ['post', '/api/v1/attendance/manual'],
  ['get', '/api/v1/attendance/{id}'],
  ['patch', '/api/v1/attendance/{id}/manual-override'],
  ['get', '/api/v1/reports/attendance-summary'],
  ['get', '/api/v1/reports/event-attendance'],
  ['get', '/api/v1/reports/attendance-export'],
  ['get', '/api/v1/audit-logs'],
  ['get', '/api/v1/audit-logs/actions'],
  ['get', '/api/v1/settings'],
  ['patch', '/api/v1/settings'],
  ['post', '/api/v1/settings/retention/run'],
];

const SAMPLE_ID = '00000000-0000-4000-8000-000000000000';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

describe('OpenAPI specification', () => {
  const spec = loadOpenApiSpec() as { paths: Record<string, Record<string, { responses?: unknown; description?: string }>> };

  it('documents every implemented route with responses and a roles description', () => {
    for (const [method, path] of ROUTES) {
      const op = spec.paths[path]?.[method];
      expect(op, `${method.toUpperCase()} ${path} missing from openapi.yaml`).toBeDefined();
      expect(op.responses, `${method.toUpperCase()} ${path} has no responses`).toBeDefined();
      expect(op.description ?? '', `${method.toUpperCase()} ${path} lacks a Roles line`).toMatch(/Roles/);
    }
  });

  it('does not document routes that do not exist', () => {
    const documented = Object.entries(spec.paths).flatMap(([path, ops]) =>
      Object.keys(ops).filter((m) => METHODS.includes(m)).map((m) => `${m} ${path}`),
    );
    const implemented = new Set(ROUTES.map(([m, p]) => `${m} ${p}`));
    expect(documented.filter((d) => !implemented.has(d))).toEqual([]);
  });

  it('every listed route is actually served by Express', async () => {
    await resetDb();
    for (const [method, path] of ROUTES) {
      const url = path.replace('{id}', SAMPLE_ID);
      const res = await (api() as unknown as Record<string, (u: string) => Promise<{ status: number; body: { error?: { message?: string } } }>>)[method](url);
      expect(res.body?.error?.message ?? '', `${method.toUpperCase()} ${path} is not routed`).not.toMatch(/^Route .* was not found\.$/);
    }
  });

  it('is identical to the exported copy in docs/03-api/openapi.yaml', () => {
    const source = readFileSync(new URL('../../src/docs/openapi.yaml', import.meta.url), 'utf8');
    const exported = readFileSync(new URL('../../../docs/03-api/openapi.yaml', import.meta.url), 'utf8');
    expect(exported.replace(/\r\n/g, '\n')).toBe(source.replace(/\r\n/g, '\n'));
  });
});

describe('Database and unexpected failure handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('health reports 503 degraded when the database is unreachable', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
    const res = await api().get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degraded', database: 'down' });
  });

  it('returns 500 INTERNAL_ERROR without leaking details when a query fails unexpectedly', async () => {
    await resetDb();
    const admin = await userWithToken('ADMIN');
    vi.spyOn(prisma.auditLog, 'findMany').mockRejectedValueOnce(new Error('relation "audit_logs" does not exist at /srv/secret/path.ts:42'));
    const res = await api().get('/api/v1/audit-logs/actions').set(auth(admin.token));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } });
    expect(JSON.stringify(res.body)).not.toMatch(/secret|stack|\.ts/);
  });

  it('maps known Prisma errors (unique, missing record, foreign key) to 409/404/409', async () => {
    await resetDb();
    const admin = await userWithToken('ADMIN');
    const { Prisma } = await import('../../src/generated/prisma/client.js');
    for (const [code, status] of [['P2002', 409], ['P2025', 404], ['P2003', 409]] as const) {
      vi.spyOn(prisma.auditLog, 'findMany').mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('db error', { code, clientVersion: 'test' }));
      const res = await api().get('/api/v1/audit-logs/actions').set(auth(admin.token));
      expect(res.status).toBe(status);
    }
  });

  it('rejects oversized request bodies with 413', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: 'a@b.c', password: 'x'.repeat(300_000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
