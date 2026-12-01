import { defineConfig, devices } from '@playwright/test'

// Not `vite preview`'s usual port, and not `dist`: these builds have no map token, so they
// must never be mistaken for one to look at or deploy.
const URL = 'http://localhost:4174'
const OUT_DIR = 'node_modules/.tmp/e2e-dist'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: URL,
    trace: 'retain-on-failure',
    // The sheet then changes height at once, so tests can measure and drag it.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
  webServer: {
    command: `pnpm exec vite build --outDir ${OUT_DIR} && pnpm exec vite preview --outDir ${OUT_DIR} --port 4174 --strictPort`,
    url: URL,
    // Wins over .env.local, so the tests never load the real map.
    env: { VITE_MAPBOX_TOKEN: '' },
  },
})
