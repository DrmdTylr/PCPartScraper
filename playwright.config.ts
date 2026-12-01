import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/demo.ts',
  // Tests that replace the published data must not overlap the rest.
  workers: 1,
  reporter: 'line',
  use: { baseURL: 'http://127.0.0.1:4181/PCPartScraper/', locale: 'en-IE', timezoneId: 'Europe/Dublin', colorScheme: 'light' },
  webServer: { command: 'node e2e/server.ts', port: 4181, reuseExistingServer: false },
})
