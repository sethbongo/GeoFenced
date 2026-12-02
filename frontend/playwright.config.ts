import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a fully deployed stack (Docker Compose: proxy + web + api + db).
 *   E2E_BASE_URL=http://127.0.0.1:18080 npx playwright test
 * Set SCREENSHOTS=1 to also save user-manual screenshots into docs/02-user-manual/screenshots.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1366, height: 860 },
    timezoneId: 'Asia/Manila',
    locale: 'en-PH',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 } } }],
});
