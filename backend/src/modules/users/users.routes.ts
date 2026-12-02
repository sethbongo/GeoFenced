import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { pageArgs, pageMeta, paginationSchema } from '../../utils/pagination.js';
import { cleanString, emailSchema, parseBody, parseId, parseQuery, passwordSchema } from '../../utils/validation.js';
import { hashPassword, publicUserSelect, revokeAllSessions } from '../auth/auth.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

const roleEnum = z.enum(['ADMIN', 'ORGANIZER', 'ATTENDEE']);
const statusEnum = z.enum(['ACTIVE', 'INACTIVE']);

const listQuery = z.object({
  ...paginationSchema,
  search: z.string().trim().max(100).optional(),
  role: roleEnum.optional(),
  status: statusEnum.optional(),
  sortBy: z.enum(['fullName', 'email', 'role', 'createdAt', 'lastLoginAt']).default('createdAt'),
});

const createSchema = z.object({
  fullName: cleanString(120, 2),
  email: emailSchema,
  password: passwordSchema,
  role: roleEnum,
  studentNumber: cleanString(40).optional().nullable(),
});

const updateSchema = z
  .object({
    fullName: cleanString(120, 2).optional(),
    email: emailSchema.optional(),
    role: roleEnum.optional(),
    status: statusEnum.optional(),
    studentNumber: cleanString(40).nullable().optional(),
    password: passwordSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update.');

export const usersRouter = Router();
usersRouter.use(authenticate, authorize('ADMIN'));

usersRouter.get('/', async (req, res) => {
  const q = parseQuery(listQuery, req.query);
  const where: Prisma.UserWhereInput = {
    ...(q.role ? { role: q.role } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.search
      ? {
          OR: [
            { fullName: { contains: q.search, mode: 'insensitive' } },
            { email: { contains: q.search, mode: 'insensitive' } },
            { studentNumber: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, select: publicUserSelect, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q.page, q.pageSize) }),
  ]);
  res.json({ data: users, meta: pageMeta(q.page, q.pageSize, total) });
});

usersRouter.post('/', async (req, res) => {
  const admin = currentUser(req);
  const input = parseBody(createSchema, req.body);
  const existing = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, ...(input.studentNumber ? [{ studentNumber: input.studentNumber }] : [])] },
  });
  if (existing) throw conflict('A user with this email or student number already exists.', 'DUPLICATE_ACCOUNT');
  const user = await prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      role: input.role,
      studentNumber: input.studentNumber || null,
      passwordHash: await hashPassword(input.password),
    },
    select: publicUserSelect,
  });
  await audit({ userId: admin.id, action: 'USER_CREATED', entityType: 'USER', entityId: user.id, description: `Created ${user.role} account ${user.email}` });
  res.status(201).json({ data: user });
});

usersRouter.get('/:id', async (req, res) => {
  const id = parseId(req.params);
  const user = await prisma.user.findUnique({
    where: { id },
    select: { ...publicUserSelect, _count: { select: { organizedEvents: true, attendanceRecords: true } } },
  });
  if (!user) throw notFound('User not found.');
  res.json({ data: user });
});

usersRouter.patch('/:id', async (req, res) => {
  const admin = currentUser(req);
  const id = parseId(req.params);
  const input = parseBody(updateSchema, req.body);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw notFound('User not found.');
  if (id === admin.id && (input.role && input.role !== 'ADMIN')) throw badRequest('You cannot remove your own administrator role.');
  if (id === admin.id && input.status === 'INACTIVE') throw badRequest('You cannot deactivate your own account.');
  if (input.email || input.studentNumber) {
    const dup = await prisma.user.findFirst({
      where: {
        NOT: { id },
        OR: [...(input.email ? [{ email: input.email }] : []), ...(input.studentNumber ? [{ studentNumber: input.studentNumber }] : [])],
      },
    });
    if (dup) throw conflict('A user with this email or student number already exists.', 'DUPLICATE_ACCOUNT');
  }
  const { password, ...rest } = input;
  const user = await prisma.user.update({
    where: { id },
    data: { ...rest, ...(password ? { passwordHash: await hashPassword(password) } : {}) },
    select: publicUserSelect,
  });
  if (input.status === 'INACTIVE' || password || (input.role && input.role !== target.role)) await revokeAllSessions(id);
  const changes = Object.keys(input).map((k) => (k === 'password' ? 'password(reset)' : k));
  await audit({
    userId: admin.id,
    action: input.role && input.role !== target.role ? 'USER_ROLE_CHANGED' : input.status ? `USER_${input.status === 'ACTIVE' ? 'ACTIVATED' : 'DEACTIVATED'}` : 'USER_UPDATED',
    entityType: 'USER',
    entityId: id,
    description: `Updated user ${user.email}: ${changes.join(', ')}`,
    metadata: { fields: changes, previousRole: target.role, previousStatus: target.status },
  });
  res.json({ data: user });
});

/** Accounts are never hard-deleted (attendance history references them). DELETE deactivates the account. */
usersRouter.delete('/:id', async (req, res) => {
  const admin = currentUser(req);
  const id = parseId(req.params);
  if (id === admin.id) throw badRequest('You cannot deactivate your own account.');
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw notFound('User not found.');
  await prisma.user.update({ where: { id }, data: { status: 'INACTIVE' } });
  await revokeAllSessions(id);
  await audit({ userId: admin.id, action: 'USER_DEACTIVATED', entityType: 'USER', entityId: id, description: `Deactivated user ${target.email}` });
  res.status(204).end();
});
