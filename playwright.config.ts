// adapted from RD playwright.config.ts @ 36452d6
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  // A `test.only` left in a file fails CI, and so does a run without a single test.
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['./tests/playwright-nonempty.ts']] : [['dot']],
  outputDir: 'test-results/e2e'
})
