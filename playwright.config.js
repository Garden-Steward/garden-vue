import { defineConfig } from '@playwright/test';
import path from 'path';

// See e2e/README.md. Needs a steward-bank checkout next to this repo.
const BANK = process.env.STEWARD_BANK_DIR || path.resolve('..', 'steward-bank');
const API = 'http://127.0.0.1:1337';

export default defineConfig({
  testDir: './e2e/specs',
  // Specs share one seeded backend; run them in order.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: {
      ...(process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {}),
      args: ['--no-proxy-server'],
    },
  },
  webServer: [
    {
      command: `node ${path.resolve('e2e/backend-server.cjs')}`,
      cwd: BANK,
      url: `${API}/_health`,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: {
        NODE_ENV: 'test',
        ENVIRONMENT: 'test',
        CRON_ENABLED: 'false',
        SMS_DRY_RUN: 'true',
        DATABASE_FILENAME: '.tmp/e2e.db',
        HOST: '127.0.0.1',
        PORT: '1337',
      },
    },
    {
      command: 'yarn vite --host 127.0.0.1 --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173',
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
      env: { VITE_API_URL: API },
    },
  ],
});
