import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 40000,
  expect: { timeout: 10000 },
  retries: 0,
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.js',
  use: {
    baseURL: 'http://localhost:4000',
    headless: true,
    trace: 'off',
  },
  webServer: {
    command: 'node server/src/index.js',
    url: 'http://localhost:4000/api/health',
    reuseExistingServer: false,
    timeout: 30000,
    env: { RADIUS_DB: 'e2e-test.db', FR_MODE: 'mock', FR_EXEC: 'fake' },
  },
});
