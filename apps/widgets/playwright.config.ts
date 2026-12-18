import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  outputDir: 'test-results',
  reporter: process.env.CI ? 'github' : 'list',
  use: { browserName: 'chromium', viewport: { width: 420, height: 900 } },
  webServer: {
    command: 'pnpm exec vite test/host --port 5190 --strictPort',
    url: 'http://localhost:5190/',
    reuseExistingServer: !process.env.CI,
  },
});
