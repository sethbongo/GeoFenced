import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { readFileSync } from 'node:fs';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { attendanceRouter } from './modules/attendance/attendance.routes.js';
import { auditLogsRouter } from './modules/audit-logs/audit-logs.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { eventsRouter } from './modules/events/events.routes.js';
import { geofencesRouter } from './modules/geofences/geofences.routes.js';
import { qrTokensRouter } from './modules/qr-tokens/qr-tokens.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { logger } from './utils/logger.js';

export interface AppOptions {
  loginRateLimitMax?: number;
  apiRateLimitMax?: number;
}

const tooMany = (message: string) => (_req: express.Request, res: express.Response) => {
  res.status(429).json({ error: { code: 'TOO_MANY_REQUESTS', message } });
};

export function loadOpenApiSpec(): Record<string, unknown> {
  const raw = readFileSync(new URL('./docs/openapi.yaml', import.meta.url), 'utf8');
  return YAML.parse(raw) as Record<string, unknown>;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // Requests without an Origin header (mobile app, curl, server-to-server) are allowed; browsers must match.
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type'],
      exposedHeaders: ['Content-Disposition'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      serializers: {
        req: (req: { method: string; url: string; id: unknown }) => ({ id: req.id, method: req.method, url: req.url?.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // System endpoints
  app.get('/api/health', async (_req, res) => {
    let database: 'up' | 'down' = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    res.status(database === 'up' ? 200 : 503).json({
      status: database === 'up' ? 'ok' : 'degraded',
      version: env.appVersion,
      commitSha: env.GIT_SHA,
      database,
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  const spec = loadOpenApiSpec();
  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json(spec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'GeoAttend API Reference' }));

  // Versioned REST API
  const api = Router();
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: options.apiRateLimitMax ?? env.API_RATE_LIMIT_MAX,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: tooMany('Too many requests. Please slow down.'),
    }),
  );
  const loginLimiter = rateLimit({
    windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
    limit: options.loginRateLimitMax ?? env.LOGIN_RATE_LIMIT_MAX,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooMany('Too many login attempts. Please try again later.'),
  });
  api.use('/auth/login', loginLimiter);
  api.use('/auth/register', loginLimiter);

  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/events/:id/geofence', geofencesRouter);
  api.use('/events/:id/qr-tokens', qrTokensRouter);
  api.use('/events', eventsRouter);
  api.use('/attendance', attendanceRouter);
  api.use('/reports', reportsRouter);
  api.use('/audit-logs', auditLogsRouter);
  api.use('/settings', settingsRouter);
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
