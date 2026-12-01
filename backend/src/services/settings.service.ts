import { prisma } from '../lib/prisma.js';

export type SystemSettings = Awaited<ReturnType<typeof getSettings>>;

/**
 * Returns the single settings row, creating it with defaults on first use.
 * INSERT ... ON CONFLICT DO NOTHING (skipDuplicates) keeps concurrent first requests race-free.
 */
export async function getSettings() {
  const existing = await prisma.systemSetting.findUnique({ where: { id: 1 } });
  if (existing) return existing;
  await prisma.systemSetting.createMany({ data: [{ id: 1 }], skipDuplicates: true });
  return prisma.systemSetting.findUniqueOrThrow({ where: { id: 1 } });
}
