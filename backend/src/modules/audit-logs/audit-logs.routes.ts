import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { pageArgs, pageMeta, paginationSchema } from '../../utils/pagination.js';
import { manilaDayStart } from '../../utils/time.js';
import { parseQuery } from '../../utils/validation.js';
import type { Prisma } from '../../generated/prisma/client.js';

const listQuery = z.object({
  ...paginationSchema,
  action: z.string().trim().max(60).optional(),
  entityType: z.string().trim().max(40).optional(),
  userId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const auditLogsRouter = Router();
auditLogsRouter.use(authenticate, authorize('ADMIN'));

auditLogsRouter.get('/actions', async (_req, res) => {
  const rows = await prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } });
  res.json({ data: rows.map((r) => r.action) });
});

auditLogsRouter.get('/', async (req, res) => {
  const q = parseQuery(listQuery, req.query);
  const where: Prisma.AuditLogWhereInput = {
    ...(q.action ? { action: q.action } : {}),
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.userId ? { userId: q.userId } : {}),
    ...(q.search
      ? {
          OR: [
            { description: { contains: q.search, mode: 'insensitive' } },
            { user: { fullName: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
    ...(q.from || q.to
      ? {
          createdAt: {
            ...(q.from ? { gte: manilaDayStart(q.from) } : {}),
            ...(q.to ? { lt: new Date(manilaDayStart(q.to).getTime() + 86400_000) } : {}),
          },
        }
      : {}),
  };
  const [total, logs] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
      orderBy: { createdAt: q.sortOrder },
      ...pageArgs(q.page, q.pageSize),
    }),
  ]);
  res.json({ data: logs, meta: pageMeta(q.page, q.pageSize, total) });
});
