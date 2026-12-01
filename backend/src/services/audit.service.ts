import { prisma, type TransactionClient } from '../lib/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { logger } from '../utils/logger.js';

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metadata?: Prisma.InputJsonValue;
}

/** Writes an audit log entry. Pass a transaction client to make the log part of the same transaction. */
export async function audit(entry: AuditEntry, tx?: TransactionClient) {
  const client = tx ?? prisma;
  try {
    await client.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        description: entry.description.slice(0, 500),
        metadata: entry.metadata,
      },
    });
  } catch (err) {
    if (tx) throw err;
    logger.error({ err, action: entry.action }, 'Failed to write audit log');
  }
}
