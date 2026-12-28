// adapted from RD vitest.config.mts @ 36452d6
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(root, 'src/shared'),
      '@renderer': resolve(root, 'src/renderer'),
      '@scan': resolve(root, 'src/scan')
    }
  },
  test: {
    testTimeout: 30000,
    reporters: process.env.CI ? ['default'] : ['dot'],
    projects: [
      { extends: true, test: { name: 'node', include: ['tests/unit/**/*.test.ts', 'tests/web/**/*.test.ts'], environment: 'node' } },
      // The parser of NTFS on images made here (Linux: ntfs-3g, the .NET SDK and root); slow, so on its own.
      { extends: true, test: { name: 'ntfs', include: ['tests/ntfs/**/*.test.ts'], environment: 'node', testTimeout: 600_000, hookTimeout: 600_000, fileParallelism: false } }
    ]
  }
})
