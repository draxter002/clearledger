import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const envFile = resolve(process.cwd(), '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const databaseUrl = process.env.PLAYWRIGHT_DATABASE_URL ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL must be configured before running Playwright E2E tests.');
}

for (const name of ['JWT_SECRET', 'DEMO_USER_PASSWORD']) {
  if (!process.env[name]) {
    throw new Error(`${name} must be configured before running Playwright E2E tests.`);
  }
}

const apiPort = process.env.PLAYWRIGHT_API_PORT ?? '3002';
const webPort = process.env.PLAYWRIGHT_WEB_PORT ?? '4173';
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const webOrigin = `http://127.0.0.1:${webPort}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: webOrigin,
    channel: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run dev:api',
      url: `${apiOrigin}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { PORT: apiPort, DATABASE_URL: databaseUrl },
    },
    {
      command: `npm run dev --workspace=@clearledger/web -- --host 127.0.0.1 --port ${webPort} --strictPort`,
      url: `${webOrigin}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { VITE_API_PROXY_TARGET: apiOrigin },
    },
  ],
});
