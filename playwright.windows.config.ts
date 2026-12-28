// adapted from RD playwright.update.config.ts @ 36452d6
import { defineConfig } from '@playwright/test'

/** Windows CI only: tests of the real helper, the system and the installer. They change the machine they run on. */
export default defineConfig({
  testDir: 'tests',
  testMatch: ['windows/**/*.spec.ts', 'update/**/*.spec.ts'],
  timeout: 10 * 60_000,
  expect: { timeout: 30_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['github'], ['./tests/playwright-nonempty.ts']],
  // One folder per step: a run clears its outputDir, and two steps of one job must not clear each other's.
  outputDir: `test-results/${process.env.RS_REPORT ?? 'windows'}`
})
