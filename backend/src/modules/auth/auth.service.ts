import argon2 from 'argon2';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { signAccessToken } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { generateToken, sha256 } from '../../utils/crypto.js';
import { conflict, forbidden, unauthorized } from '../../utils/errors.js';
import type { Role } from '../../generated/prisma/enums.js';

// Argon2id with OWASP-recommended baseline parameters.
const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => argon2.hash(password, ARGON_OPTIONS);
export const verifyPassword = (hash: string, password: string) => argon2.verify(hash, password).catch(() => false);

// Used to equalise response time when the email does not exist (prevents account enumeration by timing).
let dummyHash: string | undefined;
async function getDummyHash() {
  dummyHash ??= await hashPassword('geoattend-dummy-password-1');
  return dummyHash;
}

export const publicUserSelect = {
  id: true,
  fullName: true,
  email: true,
  studentNumber: true,
  role: true,
  status: true,
  privacyConsentAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

async function issueTokens(user: { id: string; role: Role }) {
  const refreshToken = generateToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000);
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: sha256(refreshToken), expiresAt } });
  return {
    accessToken: signAccessToken(user),
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    refreshTokenExpiresAt: expiresAt,
  };
}

export async function registerAttendee(input: {
  fullName: string;
  email: string;
  password: string;
  studentNumber?: string | null;
}) {
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, ...(input.studentNumber ? [{ studentNumber: input.studentNumber }] : [])] },
    select: { email: true },
  });
  if (existing) {
    throw conflict(
      existing.email === input.email ? 'An account with this email already exists.' : 'This student number is already registered.',
      'DUPLICATE_ACCOUNT',
    );
  }
  const user = await prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      studentNumber: input.studentNumber || null,
      passwordHash: await hashPassword(input.password),
      role: 'ATTENDEE',
      privacyConsentAt: new Date(),
    },
    select: publicUserSelect,
  });
  await audit({ userId: user.id, action: 'USER_REGISTERED', entityType: 'USER', entityId: user.id, description: 'Attendee self-registration' });
  const tokens = await issueTokens(user);
  return { user, ...tokens };
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await verifyPassword(await getDummyHash(), password);
    throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }
  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    await audit({ userId: user.id, action: 'LOGIN_FAILED', entityType: 'USER', entityId: user.id, description: 'Failed login attempt' });
    throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }
  if (user.status !== 'ACTIVE') throw forbidden('This account is inactive. Contact the administrator.', 'ACCOUNT_INACTIVE');

  const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() }, select: publicUserSelect });
  await audit({ userId: user.id, action: 'LOGIN', entityType: 'USER', entityId: user.id, description: 'Successful login' });
  const tokens = await issueTokens(user);
  return { user: updated, ...tokens };
}

/** Rotates a refresh token. Re-use of an already rotated token revokes every session of that user. */
export async function refresh(rawToken: string) {
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { user: true } });
  if (!stored) throw unauthorized('Invalid refresh token.', 'INVALID_REFRESH_TOKEN');
  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit({ userId: stored.userId, action: 'REFRESH_TOKEN_REUSE', entityType: 'USER', entityId: stored.userId, description: 'Revoked refresh token was reused; all sessions revoked' });
    throw unauthorized('Invalid refresh token.', 'INVALID_REFRESH_TOKEN');
  }
  if (stored.expiresAt <= new Date()) throw unauthorized('Your session has expired. Please log in again.', 'REFRESH_TOKEN_EXPIRED');
  if (stored.user.status !== 'ACTIVE') throw forbidden('This account is inactive.', 'ACCOUNT_INACTIVE');

  const revoked = await prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (revoked.count === 0) throw unauthorized('Invalid refresh token.', 'INVALID_REFRESH_TOKEN');
  const tokens = await issueTokens(stored.user);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: stored.userId }, select: publicUserSelect });
  return { user, ...tokens };
}

export async function logout(rawToken: string | undefined, userId?: string) {
  if (rawToken) {
    await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }
  if (userId) await audit({ userId, action: 'LOGOUT', entityType: 'USER', entityId: userId, description: 'Logout' });
}

export async function revokeAllSessions(userId: string) {
  await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(user.passwordHash, currentPassword))) {
    throw unauthorized('The current password is incorrect.', 'INVALID_CREDENTIALS');
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
  await revokeAllSessions(userId);
  await audit({ userId, action: 'PASSWORD_CHANGED', entityType: 'USER', entityId: userId, description: 'Password changed; sessions revoked' });
}
