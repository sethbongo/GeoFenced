import pino from 'pino';
import { env } from '../config/env.js';

// Sensitive values are redacted so passwords and tokens never reach the logs.
export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.refreshToken',
      '*.accessToken',
      '*.qrData',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
});
