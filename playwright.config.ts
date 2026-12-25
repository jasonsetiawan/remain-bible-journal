import { defineConfig } from '@playwright/test'

// Runs against the production build: run `npm run build` first.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 15_000,
  expect: { timeout: 3_000 },
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'msedge',
    actionTimeout: 3_000,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 15_000,
  },
})
