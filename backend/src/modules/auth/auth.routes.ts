import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate, currentUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { conflict, unauthorized } from '../../utils/errors.js';
import { cleanString, emailSchema, parseBody, passwordSchema } from '../../utils/validation.js';
import * as authService from './auth.service.js';

export const REFRESH_COOKIE = 'geoattend_rt';

const registerSchema = z.object({
  fullName: cleanString(120, 2),
  email: emailSchema,
  password: passwordSchema,
  studentNumber: cleanString(40).optional().nullable(),
  privacyConsent: z.literal(true, { error: 'You must accept the privacy notice to register.' }),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.').max(128),
});

const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200).optional() });

const updateMeSchema = z
  .object({ fullName: cleanString(120, 2).optional(), studentNumber: cleanString(40).nullable().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update.');

const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });

/** Mobile clients send X-Client-Type: mobile and receive the refresh token in the body (stored in secure storage).
 * Browser clients receive it only as an httpOnly, SameSite=Strict cookie. */
const isMobile = (req: Request) => req.get('x-client-type')?.toLowerCase() === 'mobile';

function sendSession(req: Request, res: Response, status: number, session: Awaited<ReturnType<typeof authService.login>>) {
  const { refreshToken, refreshTokenExpiresAt, ...rest } = session;
  res.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'strict',
    path: '/api/v1/auth',
    expires: refreshTokenExpiresAt,
  });
  res.status(status).json({ data: { ...rest, ...(isMobile(req) ? { refreshToken, refreshTokenExpiresAt } : {}) } });
}

function readRefreshToken(req: Request): string | undefined {
  const body = parseBody(refreshSchema, req.body);
  return body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
}

export const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  const input = parseBody(registerSchema, req.body);
  sendSession(req, res, 201, await authService.registerAttendee(input));
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = parseBody(loginSchema, req.body);
  sendSession(req, res, 200, await authService.login(email, password));
});

authRouter.post('/refresh', async (req, res) => {
  const token = readRefreshToken(req);
  if (!token) throw unauthorized('Refresh token is missing.', 'INVALID_REFRESH_TOKEN');
  sendSession(req, res, 200, await authService.refresh(token));
});

authRouter.post('/logout', async (req, res) => {
  const token = readRefreshToken(req);
  await authService.logout(token, req.user?.id);
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  res.status(204).end();
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: currentUser(req).id }, select: authService.publicUserSelect });
  res.json({ data: user });
});

authRouter.patch('/me', authenticate, async (req, res) => {
  const me = currentUser(req);
  const input = parseBody(updateMeSchema, req.body);
  if (input.studentNumber) {
    const taken = await prisma.user.findFirst({ where: { studentNumber: input.studentNumber, NOT: { id: me.id } } });
    if (taken) throw conflict('This student number is already registered.', 'DUPLICATE_ACCOUNT');
  }
  const user = await prisma.user.update({ where: { id: me.id }, data: input, select: authService.publicUserSelect });
  await audit({ userId: me.id, action: 'PROFILE_UPDATED', entityType: 'USER', entityId: me.id, description: 'Profile updated', metadata: { fields: Object.keys(input) } });
  res.json({ data: user });
});

authRouter.post('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = parseBody(changePasswordSchema, req.body);
  await authService.changePassword(currentUser(req).id, currentPassword, newPassword);
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  res.status(204).end();
});
