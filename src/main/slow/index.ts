/** `window.rs.slow`: what the agent and the service read, the changes, their measurement and the recording. */
import { globalShortcut, shell } from 'electron'
import { uptime } from 'node:os'
import { join } from 'node:path'
import type { FeatureDeps, SlowFeature } from '../features'
import type { HelperLink } from '../helper'
import { browserAddons } from './addons'
import { createBootRun } from './bootRun'
import { createDiagnosis } from './diagnosis'
import { createMeasure } from './measure'
import { createRecorder } from './recorder'
import { createSlowApi } from './service'
import { sharing } from './sharing'
import { createSystem } from './system'

/** `forget`: something else than these calls has changed what starts with Windows. */
export function createSlow(d: FeatureDeps, link: HelperLink): SlowFeature & { forget(): void } {
  const recorder = createRecorder({
    dir: join(d.userData, 'recordings'),
    agent: link.agent,
    onGone: link.onGone,
    onEvent: link.onEvent,
    settings: d.settings,
    shortcuts: globalShortcut,
    beep: () => shell.beep(),
    log: d.log,
    now: Date.now
  })
  const { forget, ...ask } = sharing(link)
  const api = createSlowApi({
    link: ask,
    browsers: () => browserAddons({ local: process.env.LOCALAPPDATA ?? '', roaming: process.env.APPDATA ?? '' }),
    // With fast startup „Zamknij” only puts the core of Windows to sleep, and the time it counts goes on: its log knows better.
    measure: (sample, lastStart) => createMeasure({ file: join(d.userData, 'measurements.json'), sample, bootedAt: async () => Math.max(Date.now() - uptime() * 1000, (await lastStart()) ?? 0), now: Date.now, log: d.log }),
    now: Date.now
  })
  const diagnosis = createDiagnosis({
    link: ask,
    startup: api.startup,
    seenFile: join(d.userData, 'startup-seen.json'),
    disksFile: join(d.userData, 'disk-health.json'),
    open: (address) => shell.openExternal(address),
    now: Date.now,
    log: d.log
  })
  // Not in the way of the window that is just opening.
  const first = setTimeout(() => void api.catchUp(), 60_000)
  first.unref()
  const { catchUp: _catchUp, dispose, ...calls } = api
  const { dispose: stop, ...recording } = recorder
  return {
    ...calls,
    ...diagnosis,
    ...createSystem({ link: ask, service: calls, file: join(d.userData, 'display-changes.json'), now: Date.now, log: d.log }),
    ...createBootRun({ dir: join(d.userData, 'boot-run'), link, log: d.log }),
    ...recording,
    forget,
    dispose: async () => {
      clearTimeout(first)
      dispose()
      await stop()
    }
  }
}
