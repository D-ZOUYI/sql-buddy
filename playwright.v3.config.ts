import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // Bound browser load so real scroll/press animations stay within timeouts.
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  globalSetup: './e2e/global-setup.ts',
  // Keep Playwright's cleanup isolated from the seeded database and storage
  // states written by the E2E preparer.
  outputDir: 'test-results/playwright',
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      testMatch: /(?:landing-page|learning-flow|growth-learning-flow|icon-motion-learning-flow|visual-refresh-v3|auth-flow|course-expansion|difficulty-and-solutions|smart-review|daily-quests|query-demos)\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1365, height: 768 },
        storageState: 'test-results/visual-desktop-state.json',
      },
    },
    {
      name: 'mobile-chromium',
      testMatch: /(?:landing-page|mobile-flow|growth-mobile-flow|icon-motion-mobile-flow|visual-refresh-v3|auth-flow|course-expansion|difficulty-and-solutions|smart-review|daily-quests|query-demos)\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        storageState: 'test-results/visual-mobile-state.json',
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    // Vite may be ready before the concurrently started API. The proxied
    // health route becomes available only when both services are listening.
    url: 'http://127.0.0.1:5173/api/health',
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'development',
      SQL_BUDDY_HOST: '127.0.0.1',
      SQL_BUDDY_PORT: '8787',
      SQL_BUDDY_DB_PATH: 'test-results/sql-buddy-e2e.sqlite',
      SQL_BUDDY_ALLOWED_ORIGIN: 'http://127.0.0.1:5173',
      SQL_BUDDY_E2E_ADMIN_PASSWORD: 'e2e-admin-pass',
    },
  },
})
