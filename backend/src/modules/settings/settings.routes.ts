import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, authorize, currentUser } from '../../middleware/auth.js';
import { audit } from '../../services/audit.service.js';
import { applyRetentionPolicy } from '../../services/retention.service.js';
import { getSettings } from '../../services/settings.service.js';
import { parseBody } from '../../utils/validation.js';

const updateSchema = z
  .object({
    defaultQrTtlSeconds: z.number().int().min(10).max(300),
    defaultGpsAccuracyLimit: z.number().int().min(5).max(200),
    maxLocationAgeSeconds: z.number().int().min(10).max(600),
    maxClockSkewSeconds: z.number().int().min(0).max(300),
    rejectMockLocations: z.boolean(),
    attendanceRetentionDays: z.number().int().min(30).max(3650),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one setting to update.');

export const settingsRouter = Router();
settingsRouter.use(authenticate);

settingsRouter.get('/', authorize('ADMIN', 'ORGANIZER'), async (_req, res) => {
  res.json({ data: await getSettings() });
});

settingsRouter.patch('/', authorize('ADMIN'), async (req, res) => {
  const user = currentUser(req);
  const input = parseBody(updateSchema, req.body);
  const before = await getSettings();
  const settings = await prisma.systemSetting.update({ where: { id: 1 }, data: input });
  const changes = Object.entries(input).map(([k, v]) => `${k}: ${String(before[k as keyof typeof before])} → ${String(v)}`);
  await audit({ userId: user.id, action: 'SETTINGS_UPDATED', entityType: 'SYSTEM', entityId: 'settings', description: `Updated settings (${changes.join('; ')})` });
  res.json({ data: settings });
});

/** Runs the data-retention job immediately (it also runs daily). */
settingsRouter.post('/retention/run', authorize('ADMIN'), async (req, res) => {
  const user = currentUser(req);
  const result = await applyRetentionPolicy();
  await audit({ userId: user.id, action: 'RETENTION_APPLIED', entityType: 'SYSTEM', entityId: 'retention', description: `Location data purged from ${result.records} record(s) and ${result.attempts} attempt(s)` });
  res.json({ data: result });
});
