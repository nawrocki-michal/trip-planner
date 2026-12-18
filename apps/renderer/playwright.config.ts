import { defineConfig, devices } from '@playwright/test';

export const PWA_SLUG = 'kronplatz-2027-e2etest00';

export default defineConfig({
  testDir: 'test/visual',
  outputDir: 'test-results',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['iPhone 13'],
    browserName: 'chromium',
    reducedMotion: 'reduce',
  },
  webServer: [
    {
      // dev server: fixtures and the PoC comparison
      command: 'pnpm exec vite --port 5180 --strictPort',
      url: 'http://localhost:5180/t/kronplatz-2027/trip.json',
      reuseExistingServer: !process.env.CI,
    },
    {
      // production build + local edge: publishing, OG, PWA, offline
      command: `node ../../packages/publish/bin/publish-fixture.ts ../../fixtures/kronplatz-2027.trip.json --slug ${PWA_SLUG} && node ../../packages/publish/bin/publish-demos.ts && pnpm exec vite build --logLevel error && node server/preview.ts`,
      url: `http://localhost:4180/t/${PWA_SLUG}/manifest.webmanifest`,
      env: { PORT: '4180' },
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
