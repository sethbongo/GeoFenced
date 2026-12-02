import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { vi } from 'vitest';
import { AuthProvider } from '../../src/features/auth/AuthContext';
import { AppRoutes } from '../../src/routes/AppRoutes';
import type { Role } from '../../src/types/api';

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

type Handler = (call: Call) => { status?: number; body?: unknown; headers?: Record<string, string> } | undefined;

export function makeUser(role: Role = 'ORGANIZER') {
  return {
    id: role === 'ADMIN' ? 'admin-1' : 'org-1',
    fullName: role === 'ADMIN' ? 'Ada Admin' : 'Olivia Organizer',
    email: `${role.toLowerCase()}@geoattend.local`,
    studentNumber: null,
    role,
    status: 'ACTIVE',
    lastLoginAt: '2026-12-01T00:00:00.000Z',
    createdAt: '2026-11-01T00:00:00.000Z',
  };
}

export const emptyPage = { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 1 } };

export const summary = {
  totals: {
    events: 1, acceptedAttendance: 12, gpsVerified: 10, manualOverride: 2, revoked: 0, uniqueAttendees: 12, acceptedAttempts: 10,
    rejectedAttempts: 4, duplicateAttempts: 1, totalAttempts: 14, registeredAttendees: 40, expectedAttendees: 20, attendancePercentage: 60, acceptanceRate: 71.4,
  },
  rejectionReasons: [{ reason: 'OUTSIDE_GEOFENCE', count: 3 }],
  byEvent: [],
  byDate: [{ date: '2026-12-01', accepted: 12, rejected: 4 }],
};

export function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69',
    title: 'Research Colloquium',
    description: 'Annual colloquium',
    category: 'Seminar',
    startTime: '2026-12-10T01:00:00.000Z',
    endTime: '2026-12-10T04:00:00.000Z',
    attendanceStart: '2026-12-10T00:30:00.000Z',
    attendanceEnd: '2026-12-10T02:00:00.000Z',
    venueName: 'CITC Auditorium',
    venueAddress: 'Main Campus',
    posterUrl: null,
    expectedAttendees: 100,
    qrTtlSeconds: 30,
    organizerId: 'org-1',
    organizer: { id: 'org-1', fullName: 'Olivia Organizer', email: 'organizer@geoattend.local' },
    status: 'ACTIVE',
    storedStatus: 'ACTIVE',
    acceptingAttendance: true,
    hasGeofence: true,
    geofence: { id: 'g1', gpsAccuracyLimit: 30, areaSquareMeters: 48000, updatedAt: '2026-12-01T00:00:00.000Z' },
    attendanceCount: 12,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * Installs a fetch mock. `routes` maps "METHOD /path" (path relative to /api/v1, without query) to a handler or static body.
 * Unmatched requests return 404 so missing mocks fail loudly.
 */
export function mockApi(role: Role | null, routes: Record<string, Handler | object> = {}) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const call = { method, path, query: url.searchParams, body };
    calls.push(call);
    const key = `${method} ${path}`;
    if (key === 'POST /auth/refresh' && !(key in routes)) {
      return role
        ? json(200, { data: { user: makeUser(role), accessToken: 'test-access', accessTokenExpiresIn: 900 } })
        : json(401, { error: { code: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token.' } });
    }
    const route = routes[key];
    if (route === undefined) return json(404, { error: { code: 'NOT_FOUND', message: `No mock for ${key}` } });
    const isSpec = (r: object) => 'status' in r || 'headers' in r;
    const result = typeof route === 'function' ? (route as Handler)(call) : isSpec(route) ? (route as ReturnType<Handler>) : { body: route };
    const status = result?.status ?? 200;
    if (result?.headers?.['Content-Type']?.startsWith('text/csv')) {
      return new Response(String(result.body), { status, headers: result.headers });
    }
    return status === 204 ? new Response(null, { status }) : json(status, result?.body ?? {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock, find: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path) };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function renderApp(route: string, ui?: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          {ui ?? <AppRoutes />}
          <Toaster />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
