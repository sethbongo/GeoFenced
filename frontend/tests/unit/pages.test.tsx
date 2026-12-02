import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyPage, makeEvent, makeUser, mockApi, renderApp, summary } from './test-utils';

// Leaflet does not run in jsdom; the map editor is replaced by a stub that "draws" a polygon.
vi.mock('../../src/features/map/maps', () => ({
  BoundaryMap: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
  GeofenceEditor: ({ onChange }: { onChange: (p: unknown) => void }) => (
    <div>
      <button type="button" onClick={() => onChange({ type: 'Polygon', coordinates: [[[124.656, 8.484], [124.658, 8.484], [124.658, 8.486], [124.656, 8.484]]] })}>
        Draw test polygon
      </button>
      <button type="button" onClick={() => onChange({ type: 'Polygon', coordinates: [[[124.656, 8.484], [124.658, 8.484], [124.656, 8.484]]] })}>
        Draw invalid polygon
      </button>
    </div>
  ),
}));

const page = (data: unknown[]) => ({ data, meta: { page: 1, pageSize: 20, total: data.length, totalPages: 1 } });

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const dashboardRoutes = {
  'GET /reports/attendance-summary': { data: summary },
  'GET /events': page([makeEvent()]),
  'GET /audit-logs': page([]),
  'GET /attendance/attempts': page([]),
};

describe('Login', () => {
  it('validates, signs in and opens the dashboard', async () => {
    const api = mockApi(null, {
      'POST /auth/login': { data: { user: makeUser('ORGANIZER'), accessToken: 'a', accessTokenExpiresIn: 900 } },
      ...dashboardRoutes,
    });
    renderApp('/login');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email address'), 'organizer@geoattend.local');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/Good day, Olivia/)).toBeInTheDocument();
    expect(api.find('POST', '/auth/login')[0].body).toEqual({ email: 'organizer@geoattend.local', password: 'Password123!' });
  });

  it('shows the server error and refuses attendee accounts', async () => {
    mockApi(null, {
      'POST /auth/login': { data: { user: makeUser('ATTENDEE'), accessToken: 'a', accessTokenExpiresIn: 900 } },
      'POST /auth/logout': { status: 204 },
    });
    renderApp('/login');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email address'), 'student1@geoattend.local');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Attendees check in with the GeoAttend mobile app');
  });

  it('redirects unauthenticated users to the login page', async () => {
    mockApi(null);
    renderApp('/events');
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
  });
});

describe('Dashboard and role-based interface', () => {
  it('shows attendance totals for organizers without admin navigation', async () => {
    mockApi('ORGANIZER', dashboardRoutes);
    renderApp('/dashboard');
    expect(await screen.findByText('Accepted attendance')).toBeInTheDocument();
    expect(screen.getAllByText('12').length).toBeGreaterThan(0);
    const nav = screen.getAllByRole('navigation', { name: 'Main navigation' })[0];
    expect(within(nav).getByText('Events')).toBeInTheDocument();
    expect(within(nav).queryByText('Users')).not.toBeInTheDocument();
    expect(within(nav).queryByText('Audit logs')).not.toBeInTheDocument();
  });

  it('shows admin navigation and activity for administrators', async () => {
    mockApi('ADMIN', dashboardRoutes);
    renderApp('/dashboard');
    const nav = (await screen.findAllByRole('navigation', { name: 'Main navigation' }))[0];
    expect(within(nav).getByText('Users')).toBeInTheDocument();
    expect(within(nav).getByText('Audit logs')).toBeInTheDocument();
    expect(await screen.findByText('Recent activity')).toBeInTheDocument();
  });

  it('blocks organizers from admin pages', async () => {
    mockApi('ORGANIZER');
    renderApp('/users');
    expect(await screen.findByText('You don’t have access to this page')).toBeInTheDocument();
  });
});

describe('Events', () => {
  it('lists events and sends search and filter parameters', async () => {
    const api = mockApi('ORGANIZER', {
      'GET /events/categories': { data: ['Seminar', 'Workshop'] },
      'GET /events': page([makeEvent(), makeEvent({ id: 'e2', title: 'Coding Workshop', hasGeofence: false, status: 'DRAFT' })]),
    });
    renderApp('/events');
    expect(await screen.findByText('Research Colloquium')).toBeInTheDocument();
    expect(screen.getByText('No boundary yet')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ACTIVE' } });
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'colloq' } });
    await waitFor(() => {
      const last = api.find('GET', '/events').at(-1)!;
      expect(last.query.get('status')).toBe('ACTIVE');
      expect(last.query.get('search')).toBe('colloq');
    });
  });

  it('creates an event, converting Manila times to UTC', async () => {
    const api = mockApi('ORGANIZER', {
      'GET /events/categories': { data: ['Seminar', 'Workshop'] },
      'POST /events': { status: 201, body: { data: makeEvent({ id: 'new-1', status: 'DRAFT' }) } },
      'GET /events/new-1': { data: makeEvent({ id: 'new-1' }) },
      'GET /events/new-1/geofence': { status: 404, body: { error: { code: 'GEOFENCE_NOT_FOUND', message: 'none' } } },
    });
    renderApp('/events/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Title/), 'Hackathon 2026');
    await user.type(screen.getByLabelText(/^Description/), 'Overnight build event');
    await user.selectOptions(screen.getByLabelText(/^Category/), 'Workshop');
    fireEvent.change(screen.getByLabelText(/^Event date/), { target: { value: '2026-12-15' } });
    fireEvent.change(screen.getByLabelText(/^Opens on/), { target: { value: '2026-12-15' } });
    fireEvent.change(screen.getByLabelText(/^Closes on/), { target: { value: '2026-12-15' } });
    await user.type(screen.getByLabelText(/^Venue name/), 'Gym');
    await user.type(screen.getByLabelText(/^Venue address/), 'Main Campus');
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(api.find('POST', '/events')).toHaveLength(1));
    expect(api.find('POST', '/events')[0].body).toMatchObject({
      title: 'Hackathon 2026',
      category: 'Workshop',
      startTime: '2026-12-15T00:00:00.000Z', // 08:00 Manila
      endTime: '2026-12-15T02:00:00.000Z',
      attendanceStart: '2026-12-14T23:30:00.000Z',
      qrTtlSeconds: 30,
    });
    expect(await screen.findByRole('heading', { name: 'Venue boundary' })).toBeInTheDocument();
  });

  it('blocks invalid schedules on the client', async () => {
    const api = mockApi('ORGANIZER', { 'GET /events/categories': { data: ['Seminar'] } });
    renderApp('/events/new');
    fireEvent.change(await screen.findByLabelText(/^Ends/), { target: { value: '07:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByText('End time must be after the start time.')).toBeInTheDocument();
    expect(api.find('POST', '/events')).toHaveLength(0);
  });

  it('edits an existing event with PATCH', async () => {
    const api = mockApi('ORGANIZER', {
      'GET /events/categories': { data: ['Seminar'] },
      'GET /events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69': { data: makeEvent() },
      'PATCH /events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69': { data: makeEvent({ title: 'Research Colloquium Day 1' }) },
      'GET /events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69/geofence': { status: 404, body: { error: { code: 'GEOFENCE_NOT_FOUND', message: 'none' } } },
      'GET /reports/attendance-summary': { data: summary },
    });
    renderApp('/events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69/edit');
    const title = await screen.findByDisplayValue('Research Colloquium');
    await userEvent.clear(title);
    await userEvent.type(title, 'Research Colloquium Day 1');
    expect(screen.getByLabelText(/^Starts/)).toHaveValue('09:00'); // 01:00 UTC in Manila
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.find('PATCH', '/events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69')).toHaveLength(1));
    expect(api.find('PATCH', '/events/3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69')[0].body).toMatchObject({ title: 'Research Colloquium Day 1', startTime: '2026-12-10T01:00:00.000Z' });
  });
});

describe('Geofence configuration', () => {
  const id = '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69';
  it('requires three distinct points and saves the GeoJSON boundary with the accuracy limit', async () => {
    const api = mockApi('ORGANIZER', {
      [`GET /events/${id}`]: { data: makeEvent({ status: 'DRAFT', hasGeofence: false }) },
      [`GET /events/${id}/geofence`]: { status: 404, body: { error: { code: 'GEOFENCE_NOT_FOUND', message: 'none' } } },
      [`PUT /events/${id}/geofence`]: { status: 201, body: { data: {} } },
      'GET /reports/attendance-summary': { data: summary },
    });
    renderApp(`/events/${id}/geofence`);
    const save = await screen.findByRole('button', { name: 'Save boundary' });
    expect(save).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Draw invalid polygon' }));
    expect(screen.getByText('The boundary needs at least three distinct points.')).toBeInTheDocument();
    expect(save).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Draw test polygon' }));
    expect(screen.getByText('3 corner points drawn.')).toBeInTheDocument();
    const accuracy = screen.getByLabelText('GPS accuracy limit (meters)');
    fireEvent.change(accuracy, { target: { value: '25' } });
    await userEvent.click(save);
    await waitFor(() => expect(api.find('PUT', `/events/${id}/geofence`)).toHaveLength(1));
    expect(api.find('PUT', `/events/${id}/geofence`)[0].body).toEqual({
      boundary: { type: 'Polygon', coordinates: [[[124.656, 8.484], [124.658, 8.484], [124.658, 8.486], [124.656, 8.484]]] },
      gpsAccuracyLimit: 25,
    });
  });

  it('shows server-side validation errors', async () => {
    mockApi('ORGANIZER', {
      [`GET /events/${id}`]: { data: makeEvent({ status: 'DRAFT' }) },
      [`GET /events/${id}/geofence`]: { status: 404, body: { error: { code: 'GEOFENCE_NOT_FOUND', message: 'none' } } },
      [`PUT /events/${id}/geofence`]: { status: 422, body: { error: { code: 'INVALID_GEOFENCE', message: 'The geofence boundary is invalid.', details: [{ field: 'boundary.coordinates', message: 'The boundary must not cross itself.' }] } } },
    });
    renderApp(`/events/${id}/geofence`);
    await userEvent.click(await screen.findByRole('button', { name: 'Draw test polygon' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save boundary' }));
    expect(await screen.findByText('The boundary must not cross itself.')).toBeInTheDocument();
  });
});

describe('Live QR display', () => {
  const id = '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69';
  it('shows the QR code with a countdown and fetches a new token before expiry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    const api = mockApi('ORGANIZER', {
      [`GET /events/${id}`]: { data: makeEvent() },
      'GET /attendance': page([]),
      [`POST /events/${id}/qr-tokens`]: () => {
        n += 1;
        const now = Date.now();
        return {
          status: 201,
          body: { data: { id: `t${n}`, eventId: id, qrData: `GEOATTEND:1:${id}:${'A'.repeat(42)}${n}`, issuedAt: new Date(now).toISOString(), expiresAt: new Date(now + 30_000).toISOString(), ttlSeconds: 30, serverTime: new Date(now).toISOString(), attendanceEnd: new Date(now + 3600_000).toISOString() } },
        };
      },
    });
    renderApp(`/events/${id}/live-qr`);
    expect(await screen.findByRole('img', { name: 'Attendance QR code' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Time left on this QR code' })).toBeInTheDocument();
    expect(await screen.findByText('30s')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(28_500);
    });
    await waitFor(() => expect(api.find('POST', `/events/${id}/qr-tokens`).length).toBeGreaterThanOrEqual(2));
  });

  it('stops and explains when the attendance window is closed', async () => {
    mockApi('ORGANIZER', {
      [`GET /events/${id}`]: { data: makeEvent({ acceptingAttendance: false }) },
      'GET /attendance': page([]),
      [`POST /events/${id}/qr-tokens`]: { status: 409, body: { error: { code: 'ATTENDANCE_WINDOW_CLOSED', message: 'The attendance window is not open, so no QR code can be generated.' } } },
    });
    renderApp(`/events/${id}/live-qr`);
    expect(await screen.findByText('QR display stopped')).toBeInTheDocument();
    expect(screen.getByText('The attendance window is not open, so no QR code can be generated.')).toBeInTheDocument();
  });
});

describe('Attendance management and export', () => {
  const record = {
    id: 'rec-1', eventId: 'e1', attendeeId: 'a1', checkInTime: '2026-12-10T01:05:00.000Z', attendanceDate: '2026-12-10', verificationMethod: 'GPS_VERIFIED',
    status: 'PRESENT', qrTokenId: 't1', latitude: 8.485, longitude: 124.657, gpsAccuracy: 8, locationTimestamp: null, geofenceResult: 'INSIDE', mockLocation: false,
    source: 'MOBILE_APP', overrideReason: null, overriddenAt: null, createdAt: '2026-12-10T01:05:00.000Z',
    event: { id: 'e1', title: 'Research Colloquium', venueName: 'Hall', startTime: '2026-12-10T01:00:00.000Z', endTime: '2026-12-10T04:00:00.000Z', status: 'ACTIVE' },
    attendee: { id: 'a1', fullName: 'Ana Reyes', email: 'ana@student.test', studentNumber: '2026-00001' },
    overriddenBy: null,
  };

  it('lists records and filters by status and verification method', async () => {
    const api = mockApi('ORGANIZER', { 'GET /events': page([makeEvent()]), 'GET /attendance': page([record]) });
    renderApp('/attendance');
    expect(await screen.findByText('Ana Reyes')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('GPS verified')).toBeInTheDocument();
    expect(within(table).getByText('Inside venue')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'REVOKED' } });
    fireEvent.change(screen.getByLabelText('Verification'), { target: { value: 'MANUAL_OVERRIDE' } });
    await waitFor(() => {
      const last = api.find('GET', '/attendance').at(-1)!;
      expect(last.query.get('status')).toBe('REVOKED');
      expect(last.query.get('method')).toBe('MANUAL_OVERRIDE');
    });
  });

  it('switches to rejected attempts with reasons', async () => {
    mockApi('ORGANIZER', {
      'GET /events': page([makeEvent()]),
      'GET /attendance': page([record]),
      'GET /attendance/attempts': page([{ id: 'at1', eventId: 'e1', attendeeId: 'a2', attemptedAt: '2026-12-10T01:06:00.000Z', result: 'REJECTED', rejectionReason: 'OUTSIDE_GEOFENCE', gpsAccuracy: 12, geofenceResult: 'OUTSIDE', mockLocation: false, responseTimeMs: 41, event: { id: 'e1', title: 'Research Colloquium' }, attendee: { id: 'a2', fullName: 'Carlo Mendoza', email: 'c@x', studentNumber: null } }]),
    });
    renderApp('/attendance');
    await userEvent.click(await screen.findByRole('tab', { name: 'Check-in attempts' }));
    expect(await screen.findByText('Carlo Mendoza')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Outside the venue')).toBeInTheDocument();
    expect(within(table).getByText('41 ms')).toBeInTheDocument();
  });

  it('exports CSV with the active filters', async () => {
    const api = mockApi('ORGANIZER', {
      'GET /events': page([makeEvent()]),
      'GET /attendance': page([record]),
      'GET /reports/attendance-export': { body: 'Attendance ID,Event\r\nrec-1,Research Colloquium\r\n', headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="geoattend-attendance-2026-12-10.csv"' } },
    });
    renderApp('/attendance?eventId=e1');
    await screen.findByText('Ana Reyes');
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(api.find('GET', '/reports/attendance-export')).toHaveLength(1));
    const call = api.find('GET', '/reports/attendance-export')[0];
    expect(call.query.get('type')).toBe('attendance');
    expect(call.query.get('eventId')).toBe('e1');
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(await screen.findByText('Downloaded geoattend-attendance-2026-12-10.csv')).toBeInTheDocument();
  });

  it('records manual attendance with a required reason', async () => {
    const api = mockApi('ORGANIZER', {
      'GET /events': page([makeEvent()]),
      'GET /attendance': emptyPage,
      'POST /attendance/manual': { status: 201, body: { data: record } },
    });
    renderApp('/attendance');
    await userEvent.click(await screen.findByRole('button', { name: 'Record manually' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record attendance' }));
    expect(within(dialog).getByText('Explain why (at least 5 characters).')).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Event/), makeEvent().id);
    await userEvent.type(within(dialog).getByLabelText(/^Attendee email or student number/), '2026-00001');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Phone battery died at the venue');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record attendance' }));
    await waitFor(() => expect(api.find('POST', '/attendance/manual')).toHaveLength(1));
    expect(api.find('POST', '/attendance/manual')[0].body).toEqual({ eventId: makeEvent().id, attendeeIdentifier: '2026-00001', reason: 'Phone battery died at the venue' });
  });
});
