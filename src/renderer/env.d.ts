// adapted from RD src/renderer/env.d.ts @ 36452d6
/// <reference types="vite/client" />
import type { RsApi } from '@shared/api'

declare global {
  interface Window {
    rs: RsApi
  }
}

export {}
