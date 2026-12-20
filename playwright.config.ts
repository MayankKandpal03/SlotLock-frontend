import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
  use: {
    baseURL: process.env.APP_URL || 'http://127.0.0.1:5186',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  },
  webServer: process.env.APP_URL
    ? undefined
    : {
        command: 'npm run dev -- --host 127.0.0.1 --port 5186 --strictPort',
        wait: { stdout: /Local:/ },
        env: { VITE_API_MODE: 'mock' },
      },
})
