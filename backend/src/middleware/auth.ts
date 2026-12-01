import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import type { Role } from '../generated/prisma/enums.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    requestStartedAt?: number;
  }
}

interface AccessTokenPayload {
  sub: string;
  role: Role;
  typ: 'access';
}

export function signAccessToken(user: { id: string; role: Role }): string {
  const payload: AccessTokenPayload = { sub: user.id, role: user.role, typ: 'access' };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    issuer: 'geoattend-api',
    audience: 'geoattend-clients',
  });
}

/**
 * Verifies the Bearer access token and reloads the user from the database so that
 * deactivated accounts and role changes take effect immediately.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  let payload: AccessTokenPayload;
  try {
    payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'geoattend-api',
      audience: 'geoattend-clients',
    }) as AccessTokenPayload;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw unauthorized('Your session has expired.', 'TOKEN_EXPIRED');
    throw unauthorized('Invalid authentication token.', 'INVALID_TOKEN');
  }
  if (payload.typ !== 'access' || !payload.sub) throw unauthorized('Invalid authentication token.', 'INVALID_TOKEN');

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, fullName: true, role: true, status: true },
  });
  if (!user) throw unauthorized('Invalid authentication token.', 'INVALID_TOKEN');
  if (user.status !== 'ACTIVE') throw forbidden('This account is inactive.', 'ACCOUNT_INACTIVE');

  req.user = { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
  next();
}

export function authorize(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
