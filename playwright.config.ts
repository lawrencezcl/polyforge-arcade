import { defineConfig, devices } from '@playwright/test';

const PORT = 4273;
// `localhost`, not 127.0.0.1: `vite preview` binds the OS localhost stack,
// which may be IPv6-only on macOS.
const HOST = 'localhost';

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
    baseURL: `http://${HOST}:${PORT}`,
    headless: true,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1280, height: 800 } },
    },
    {
      // Mobile emulation on system Chrome: iPhone descriptors default to
      // webkit, so the mobile project uses the Pixel 7 (chromium) profile.
      name: 'mobile',
      use: { ...devices['Pixel 7'], channel: 'chrome' },
    },
  ],
  webServer: {
    command: 'pnpm run preview:portal',
    url: `http://${HOST}:${PORT}/next/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
