import dotenv from 'dotenv';

dotenv.config({ quiet: true });

// Tests always run against the dedicated test database, never the development or production one.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= 'test-secret-that-is-long-enough-for-hs256-signing';
process.env.LOGIN_RATE_LIMIT_MAX = '1000';
process.env.API_RATE_LIMIT_MAX = '100000';
process.env.CHECKIN_RATE_LIMIT_MAX = '100000';
process.env.STATUS_SCHEDULER_INTERVAL_MS = '0';
process.env.GIT_SHA = 'test-sha';
