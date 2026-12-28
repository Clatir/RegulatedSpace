/**
 * The updates of the app: the only part of it that uses the network. `src/main/features.ts` puts the result in place of
 * its stand-in for updates – the functions are those of `window.rs.updates`.
 */
import { app, net } from 'electron'
import { join } from 'node:path'
import type { RsApi, Settings, UpdateStatus } from '@shared/api'
import { startInstaller } from './apply'
import type { FetchLike } from './download'
import { updateFeed } from './feed'
import { Updater } from './updater'

export interface UpdateDeps {
  identity: { kind: 'production' | 'development' | 'test'; installed: boolean }
  /** The folder of app data. */
  userData: string
  settings: { get: () => Settings; onChange: (cb: (s: Settings) => void) => unknown }
  log: (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) => void
  /** Ends the app the ordinary way; the installer already waits for that. */
  quit: () => void
  /** What the end of the program would cut short. */
  busy: () => { what: string }[]
}

/** Without cookies and without a copy in the browser's cache: the installer has about 100 MB. */
const fetchFile: FetchLike = (url, init) => net.fetch(url, { ...init, credentials: 'omit', cache: 'no-store' } as RequestInit)

export function registerUpdates(d: UpdateDeps): RsApi['updates'] & { dispose: () => Promise<void> } {
  const feed = updateFeed(d.identity.kind, process.env)
  // A copy that no installer made (development, win-unpacked) has nothing to update; a test gives it a feed.
  const active = d.identity.kind === 'production' || feed != null
  const enabled = () => active && d.settings.get().updates.enabled
  const listeners = new Set<(s: UpdateStatus) => void>()
  const updater = new Updater({
    version: app.getVersion(),
    updatesDir: join(d.userData, 'updates'),
    installed: d.identity.installed,
    fetch: fetchFile,
    feed,
    startInstaller,
    quit: d.quit,
    busy: d.busy,
    log: d.log,
    onStatus: (s) => listeners.forEach((cb) => cb(s))
  })
  const ready = updater
    .init(enabled())
    .then(() => {
      updater.setEnabled(enabled())
      void updater.auto()
    })
    .catch((e: unknown) => d.log('error', 'aktualizacje: start nie udał się', e))
  d.settings.onChange(() => void ready.then(() => updater.setEnabled(enabled())))
  return {
    status: () => ready.then(() => updater.status()),
    check: () => ready.then(() => updater.check()),
    download: () => ready.then(() => updater.download()),
    install: () => ready.then(() => updater.install()),
    onStatus: (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    dispose: () => updater.stop()
  }
}
