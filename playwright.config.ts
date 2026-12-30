import { existsSync } from 'node:fs';
import { defineConfig, chromium } from '@playwright/test';

const executablePath = process.env.CHROME_PATH;
export default defineConfig({
  testDir: 'tests/browser',
  testMatch: '**/*.e2e.mjs',
  workers: 2,
  retries: 0,
  timeout: 45_000,
  use: {
    headless: true,
    viewport: { width: 1360, height: 890 },
    launchOptions: executablePath ? { executablePath } : {},
    channel: executablePath || existsSync(chromium.executablePath()) ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
});
