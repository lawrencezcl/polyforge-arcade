import { defineConfig, devices } from '@playwright/test';

const PORT = 4273;

/**
 * Smoke tests against the production build (`pnpm build` first, then
 * `pnpm test:e2e`). System Chrome only — no browser downloads.
 */
export default defineConfig({
  testDir: './apps/portal/e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    headless: true,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], channel: 'chrome' },
    },
  ],
  webServer: {
    command: 'pnpm run preview:portal',
    url: `http://127.0.0.1:${PORT}/next/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
