/** Joins the scans to the program: the thread, the history folder, the helper and the settings. */
import { shell } from 'electron'
import { join } from 'node:path'
import type { ScanProgress } from '@shared/api'
import type { AwayPlace } from '@shared/bin'
import type { FeatureDeps, ScanFeature } from '../features'
import type { RemoteEngine } from './engine'
import { registerScan, type ScanDeps } from './index'
import { openWindowsDisk, startEngine } from './thread'
import { createUsageLog } from './usage'

export function createScan(d: FeatureDeps, link: ScanDeps['helper'], bin: () => AwayPlace[], programFolders: ScanDeps['programFolders'], awake: ScanDeps['awake']): ScanFeature & { engine: RemoteEngine } {
  const dir = join(d.userData, 'scans')
  const listeners = new Set<(p: ScanProgress[]) => void>()
  const thread = startEngine({ file: join(__dirname, 'scanWorker.js'), dir, keep: () => d.settings.get().keep, bin, log: (msg, e) => d.log('error', msg, e) })
  // The settings page takes places off the list too.
  const offSettings = d.settings.onChange((s) => void thread.engine.keep(s.keep).catch(() => undefined))
  const scan = registerScan({
    dir,
    engine: thread.engine,
    helper: link,
    usage: createUsageLog({ file: join(d.userData, 'zajetosc.json'), log: d.log }),
    settings: d.settings,
    shell,
    progress: (p) => listeners.forEach((cb) => cb(p)),
    programFolders,
    awake,
    log: d.log
  })
  // The first page asks for this one as soon as the window is there; opened while the window loads, it is ready sooner.
  setImmediate(() => void openWindowsDisk(thread.engine))
  const { written, ...api } = scan
  return {
    ...api,
    engine: thread.engine,
    onProgress: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    dispose: async () => {
      offSettings()
      await scan.cancel()
      await written()
      await thread.stop()
    }
  }
}
