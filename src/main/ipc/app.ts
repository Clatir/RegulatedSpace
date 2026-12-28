import { writeFile } from 'node:fs/promises'
import { z } from 'zod'
import type { AppInfo } from '@shared/api'
import { CH } from '@shared/channels'
import { errorSentence } from '@shared/systemErrors'
import type { Handle } from './handle'

export interface AppDeps {
  handle: Handle
  info: AppInfo
  logsDir: string
  /** Opens a folder in the system's file manager; a non-empty answer is the reason it could not. */
  openPath: (path: string) => Promise<string>
  /** Windows' own window for a new file; null = given up. */
  pickSave: (name: string) => Promise<string | null>
}

export function registerApp(d: AppDeps): void {
  d.handle(CH.appInfo, z.tuple([]), () => d.info)
  d.handle(CH.appOpenLogs, z.tuple([]), async () => {
    const problem = await d.openPath(d.logsDir)
    if (problem) throw new Error(`Nie udało się otworzyć folderu ${d.logsDir}: ${problem}`)
  })
  // The window never names the place: only the person does, in Windows' window.
  d.handle(CH.appSaveCsv, z.tuple([z.string().regex(/^[\p{L}\p{N} ,.()-]{1,100}$/u), z.string().max(100_000_000)]), async (name, text) => {
    const path = await d.pickSave(`${name}.csv`)
    if (!path) return { ok: true, value: null }
    try {
      await writeFile(path, text, 'utf8')
      return { ok: true, value: path }
    } catch (e) {
      return { ok: false, error: `Nie udało się zapisać pliku ${path}. ${errorSentence(e)}` }
    }
  })
}
