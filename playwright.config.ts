import { defineConfig } from '@playwright/test';

process.env.TZ = 'America/Los_Angeles';

export default defineConfig({
  testDir: './tests/ui',
  fullyParallel: true,
  workers: 3,
  timeout: 45000,
  expect: { timeout: 10000 },
  retries: 0,
  outputDir: '.local/ui-results',
  reporter: [['list'], ['html', { outputFolder: '.local/ui-report', open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4180',
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: [
    { command: 'node scripts/ui-backend.mjs', url: 'http://127.0.0.1:8092/api/health', reuseExistingServer: false, timeout: 30000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
    { command: 'VITE_POCKETBASE_URL=http://127.0.0.1:8092 npx vite build --outDir .local/ui-dist && npx vite preview --outDir .local/ui-dist --host 127.0.0.1 --port 4180 --strictPort',
      url: 'http://127.0.0.1:4180', reuseExistingServer: false, timeout: 60000 },
  ],
});
