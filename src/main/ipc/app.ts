import { z } from 'zod'
import type { AppInfo } from '@shared/api'
import { CH } from '@shared/channels'
import type { Handle } from './handle'

export interface AppDeps {
  handle: Handle
  info: AppInfo
  logsDir: string
  /** Opens a folder in the system's file manager; a non-empty answer is the reason it could not. */
  openPath: (path: string) => Promise<string>
}

export function registerApp(d: AppDeps): void {
  d.handle(CH.appInfo, z.tuple([]), () => d.info)
  d.handle(CH.appOpenLogs, z.tuple([]), async () => {
    const problem = await d.openPath(d.logsDir)
    if (problem) throw new Error(`Nie udało się otworzyć folderu ${d.logsDir}: ${problem}`)
  })
}
