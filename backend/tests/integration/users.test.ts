import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma.js';
import { api, auth, createUser, PASSWORD, resetDb, userWithToken } from '../helpers/factories.js';

describe('User management (admin)', () => {
  let adminToken: string;
  let adminId: string;

  beforeEach(async () => {
    await resetDb();
    const admin = await userWithToken('ADMIN');
    adminToken = admin.token;
    adminId = admin.user.id;
  });

  it('lists users with pagination, filtering, search and sorting', async () => {
    await createUser({ role: 'ORGANIZER', fullName: 'Olivia Organizer' });
    for (let i = 0; i < 4; i++) await createUser({ role: 'ATTENDEE' });
    const page = await api().get('/api/v1/users?page=1&pageSize=2&sortBy=fullName&sortOrder=asc').set(auth(adminToken));
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 6, totalPages: 3 });

    const organizers = await api().get('/api/v1/users?role=ORGANIZER').set(auth(adminToken));
    expect(organizers.body.data).toHaveLength(1);
    const search = await api().get('/api/v1/users?search=olivia').set(auth(adminToken));
    expect(search.body.data[0].fullName).toBe('Olivia Organizer');
    expect(search.body.data[0].passwordHash).toBeUndefined();
  });

  it('rejects invalid query parameters with 400', async () => {
    const res = await api().get('/api/v1/users?pageSize=1000').set(auth(adminToken));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_REQUEST');
  });

  it('creates an organizer account and audits it', async () => {
    const res = await api()
      .post('/api/v1/users')
      .set(auth(adminToken))
      .send({ fullName: 'New Organizer', email: 'neworg@test.local', password: 'Organizer1', role: 'ORGANIZER' });
    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe('ORGANIZER');
    expect(await prisma.auditLog.count({ where: { action: 'USER_CREATED' } })).toBe(1);
    const dup = await api().post('/api/v1/users').set(auth(adminToken)).send({ fullName: 'Dup', email: 'neworg@test.local', password: 'Organizer1', role: 'ORGANIZER' });
    expect(dup.status).toBe(409);
    const invalid = await api().post('/api/v1/users').set(auth(adminToken)).send({ fullName: 'X', role: 'KING' });
    expect(invalid.status).toBe(422);
  });

  it('gets a user and returns 404 for missing/invalid ids', async () => {
    const u = await createUser();
    expect((await api().get(`/api/v1/users/${u.id}`).set(auth(adminToken))).body.data.email).toBe(u.email);
    expect((await api().get('/api/v1/users/00000000-0000-4000-8000-000000000000').set(auth(adminToken))).status).toBe(404);
    expect((await api().get('/api/v1/users/not-a-uuid').set(auth(adminToken))).status).toBe(400);
  });

  it('assigns roles, deactivates and reactivates accounts', async () => {
    const u = await createUser();
    const promoted = await api().patch(`/api/v1/users/${u.id}`).set(auth(adminToken)).send({ role: 'ORGANIZER' });
    expect(promoted.body.data.role).toBe('ORGANIZER');
    expect(await prisma.auditLog.count({ where: { action: 'USER_ROLE_CHANGED' } })).toBe(1);

    const deactivated = await api().patch(`/api/v1/users/${u.id}`).set(auth(adminToken)).send({ status: 'INACTIVE' });
    expect(deactivated.body.data.status).toBe('INACTIVE');
    expect((await api().post('/api/v1/auth/login').send({ email: u.email, password: PASSWORD })).status).toBe(403);
    await api().patch(`/api/v1/users/${u.id}`).set(auth(adminToken)).send({ status: 'ACTIVE', password: 'Reset1234' });
    expect((await api().post('/api/v1/auth/login').send({ email: u.email, password: 'Reset1234' })).status).toBe(200);
  });

  it('prevents duplicate emails and self-lockout', async () => {
    const a = await createUser();
    const b = await createUser();
    expect((await api().patch(`/api/v1/users/${a.id}`).set(auth(adminToken)).send({ email: b.email })).status).toBe(409);
    expect((await api().patch(`/api/v1/users/${adminId}`).set(auth(adminToken)).send({ status: 'INACTIVE' })).status).toBe(400);
    expect((await api().patch(`/api/v1/users/${adminId}`).set(auth(adminToken)).send({ role: 'ATTENDEE' })).status).toBe(400);
    expect((await api().delete(`/api/v1/users/${adminId}`).set(auth(adminToken))).status).toBe(400);
    expect((await api().patch('/api/v1/users/00000000-0000-4000-8000-000000000000').set(auth(adminToken)).send({ fullName: 'Nobody Here' })).status).toBe(404);
  });

  it('DELETE deactivates instead of deleting (history is preserved)', async () => {
    const u = await createUser();
    expect((await api().delete(`/api/v1/users/${u.id}`).set(auth(adminToken))).status).toBe(204);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.status).toBe('INACTIVE');
    expect((await api().delete('/api/v1/users/00000000-0000-4000-8000-000000000000').set(auth(adminToken))).status).toBe(404);
  });

  it('forbids organizers and attendees, and requires authentication', async () => {
    const org = await userWithToken('ORGANIZER');
    const att = await userWithToken('ATTENDEE');
    expect((await api().get('/api/v1/users').set(auth(org.token))).status).toBe(403);
    expect((await api().post('/api/v1/users').set(auth(att.token)).send({})).status).toBe(403);
    expect((await api().get('/api/v1/users')).status).toBe(401);
  });
});
