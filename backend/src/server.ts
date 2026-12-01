import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { startStatusScheduler, stopStatusScheduler } from './services/event-status.service.js';
import { applyRetentionPolicy } from './services/retention.service.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, version: env.appVersion, commitSha: env.GIT_SHA }, 'GeoAttend API listening');
});

startStatusScheduler(env.STATUS_SCHEDULER_INTERVAL_MS);

const retentionTimer = setInterval(
  () => applyRetentionPolicy().catch((err) => logger.error({ err }, 'Retention job failed')),
  24 * 3600_000,
);
retentionTimer.unref();

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  stopStatusScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
