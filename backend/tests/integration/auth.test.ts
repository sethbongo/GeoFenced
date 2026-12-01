import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma.js';
import { api, auth, createUser, PASSWORD, resetDb, tokenFor } from '../helpers/factories.js';

const registration = {
  fullName: 'Juan Dela Cruz',
  email: 'Juan.DelaCruz@Student.Test',
  password: 'Secret123',
  studentNumber: '2026-00001',
  privacyConsent: true,
};

describe('Authentication', () => {
  beforeEach(resetDb);

  describe('POST /auth/register', () => {
    it('registers an attendee with a hashed password and returns tokens', async () => {
      const res = await api().post('/api/v1/auth/register').set('X-Client-Type', 'mobile').send(registration);
      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({ email: 'juan.delacruz@student.test', role: 'ATTENDEE', status: 'ACTIVE' });
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(res.body.data.accessToken).toBeTypeOf('string');
      expect(res.body.data.refreshToken).toBeTypeOf('string');
      const user = await prisma.user.findUniqueOrThrow({ where: { email: 'juan.delacruz@student.test' } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.privacyConsentAt).not.toBeNull();
    });

    it('ignores attempts to self-register with a privileged role', async () => {
      const res = await api().post('/api/v1/auth/register').send({ ...registration, role: 'ADMIN' });
      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe('ATTENDEE');
    });

    it('does not expose the refresh token to browser clients (cookie only)', async () => {
      const res = await api().post('/api/v1/auth/register').send(registration);
      expect(res.body.data.refreshToken).toBeUndefined();
      expect(res.headers['set-cookie'][0]).toMatch(/geoattend_rt=.*HttpOnly.*SameSite=Strict/i);
    });

    it('validates input', async () => {
      const res = await api().post('/api/v1/auth/register').send({ fullName: 'J', email: 'not-an-email', password: 'short', privacyConsent: false });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const fields = res.body.error.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['fullName', 'email', 'password', 'privacyConsent']));
    });

    it('rejects duplicate email and student number', async () => {
      await api().post('/api/v1/auth/register').send(registration);
      const dupEmail = await api().post('/api/v1/auth/register').send({ ...registration, studentNumber: 'X-1' });
      expect(dupEmail.status).toBe(409);
      expect(dupEmail.body.error.code).toBe('DUPLICATE_ACCOUNT');
      const dupStudent = await api().post('/api/v1/auth/register').send({ ...registration, email: 'other@test.local' });
      expect(dupStudent.status).toBe(409);
    });

    it('rejects malformed JSON with 400', async () => {
      const res = await api().post('/api/v1/auth/register').set('Content-Type', 'application/json').send('{"broken":');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_JSON');
    });
  });

  describe('POST /auth/login', () => {
    it('logs in with valid credentials and writes an audit entry', async () => {
      const user = await createUser({ role: 'ORGANIZER' });
      const res = await api().post('/api/v1/auth/login').send({ email: user.email.toUpperCase(), password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.data.user.id).toBe(user.id);
      expect(res.body.data.accessTokenExpiresIn).toBe(900);
      expect(await prisma.auditLog.count({ where: { action: 'LOGIN', userId: user.id } })).toBe(1);
    });

    it('returns the same generic error for wrong password and unknown email', async () => {
      const user = await createUser();
      const wrong = await api().post('/api/v1/auth/login').send({ email: user.email, password: 'Wrong1234' });
      const unknown = await api().post('/api/v1/auth/login').send({ email: 'nobody@test.local', password: 'Wrong1234' });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(await prisma.auditLog.count({ where: { action: 'LOGIN_FAILED' } })).toBe(1);
    });

    it('rejects inactive accounts', async () => {
      const user = await createUser({ status: 'INACTIVE' });
      const res = await api().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    });

    it('rate limits repeated failed logins with 429', async () => {
      const limited = createApp({ loginRateLimitMax: 3 });
      const user = await createUser();
      for (let i = 0; i < 3; i++) {
        expect((await request(limited).post('/api/v1/auth/login').send({ email: user.email, password: 'Wrong1234' })).status).toBe(401);
      }
      const blocked = await request(limited).post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    });

    it('rate limits general API traffic with 429', async () => {
      const limited = createApp({ apiRateLimitMax: 2 });
      await request(limited).get('/api/v1/auth/me');
      await request(limited).get('/api/v1/auth/me');
      expect((await request(limited).get('/api/v1/auth/me')).status).toBe(429);
    });
  });

  describe('refresh and logout', () => {
    async function mobileLogin() {
      const user = await createUser();
      const res = await api().post('/api/v1/auth/login').set('X-Client-Type', 'mobile').send({ email: user.email, password: PASSWORD });
      return { user, refreshToken: res.body.data.refreshToken as string, cookie: res.headers['set-cookie'][0].split(';')[0] };
    }

    it('rotates the refresh token (body, mobile)', async () => {
      const { refreshToken } = await mobileLogin();
      const res = await api().post('/api/v1/auth/refresh').set('X-Client-Type', 'mobile').send({ refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.data.refreshToken).not.toBe(refreshToken);
      expect(res.body.data.accessToken).toBeTypeOf('string');
    });

    it('refreshes using the httpOnly cookie (web)', async () => {
      const { cookie } = await mobileLogin();
      const res = await api().post('/api/v1/auth/refresh').set('Cookie', cookie).send({});
      expect(res.status).toBe(200);
      expect(res.body.data.refreshToken).toBeUndefined();
    });

    it('detects reuse of a rotated refresh token and revokes all sessions', async () => {
      const { user, refreshToken } = await mobileLogin();
      const first = await api().post('/api/v1/auth/refresh').set('X-Client-Type', 'mobile').send({ refreshToken });
      const reuse = await api().post('/api/v1/auth/refresh').send({ refreshToken });
      expect(reuse.status).toBe(401);
      const next = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.body.data.refreshToken });
      expect(next.status).toBe(401);
      expect(await prisma.auditLog.count({ where: { action: 'REFRESH_TOKEN_REUSE', userId: user.id } })).toBeGreaterThanOrEqual(1);
    });

    it('rejects missing, unknown and expired refresh tokens', async () => {
      expect((await api().post('/api/v1/auth/refresh').send({})).status).toBe(401);
      expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: 'x'.repeat(64) })).status).toBe(401);
      const { refreshToken } = await mobileLogin();
      await prisma.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      const expired = await api().post('/api/v1/auth/refresh').send({ refreshToken });
      expect(expired.body.error.code).toBe('REFRESH_TOKEN_EXPIRED');
    });

    it('rejects refresh for a deactivated account', async () => {
      const { user, refreshToken } = await mobileLogin();
      await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
      expect((await api().post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(403);
    });

    it('logout revokes the refresh token', async () => {
      const { refreshToken } = await mobileLogin();
      expect((await api().post('/api/v1/auth/logout').send({ refreshToken })).status).toBe(204);
      expect((await api().post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(401);
    });
  });

  describe('profile', () => {
    it('GET /auth/me requires a valid token', async () => {
      expect((await api().get('/api/v1/auth/me')).status).toBe(401);
      const invalid = await api().get('/api/v1/auth/me').set(auth('not.a.jwt'));
      expect(invalid.status).toBe(401);
      expect(invalid.body.error.code).toBe('INVALID_TOKEN');
    });

    it('returns, updates the profile and changes the password', async () => {
      const user = await createUser();
      const token = await tokenFor(user.email);
      const me = await api().get('/api/v1/auth/me').set(auth(token));
      expect(me.body.data.email).toBe(user.email);

      const patched = await api().patch('/api/v1/auth/me').set(auth(token)).send({ fullName: 'Maria Clara', studentNumber: '2026-99999' });
      expect(patched.status).toBe(200);
      expect(patched.body.data.fullName).toBe('Maria Clara');
      expect((await api().patch('/api/v1/auth/me').set(auth(token)).send({})).status).toBe(422);

      const other = await createUser({ studentNumber: '2026-11111' });
      expect((await api().patch('/api/v1/auth/me').set(auth(token)).send({ studentNumber: other.studentNumber })).status).toBe(409);

      const badCurrent = await api().post('/api/v1/auth/change-password').set(auth(token)).send({ currentPassword: 'nope', newPassword: 'NewPass123' });
      expect(badCurrent.status).toBe(401);
      const changed = await api().post('/api/v1/auth/change-password').set(auth(token)).send({ currentPassword: PASSWORD, newPassword: 'NewPass123' });
      expect(changed.status).toBe(204);
      expect((await api().post('/api/v1/auth/login').send({ email: user.email, password: 'NewPass123' })).status).toBe(200);
    });
  });
});
