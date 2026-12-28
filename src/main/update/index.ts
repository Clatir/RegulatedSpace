/**
 * The updates of the app: the only part of it that uses the network. `src/main/index.ts` calls `registerUpdates` once the
 * app is ready and connects the returned functions with `window.rs.updates`.
 */
import { net } from 'electron'
import { join } from 'node:path'
import type { Outcome, UpdateStatus } from '@shared/api'
import { startInstaller } from './apply'
import type { FetchLike } from './download'
import { updateFeed } from './feed'
import { Updater } from './updater'

export interface UpdateDeps {
  version: string
  identity: { kind: 'production' | 'development' | 'test'; installed: boolean }
  userData: string
  settings: {
    enabled: () => boolean
    /** Called after every change of the settings. */
    onChange: (cb: () => void) => void
  }
  log: (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) => void
  /** To the window (`updates.onStatus`). */
  send: (status: UpdateStatus) => void
  /** Ends the app the ordinary way; the installer already waits for that. */
  quit: () => void
}

export interface Updates {
  status: () => Promise<UpdateStatus>
  check: () => Promise<UpdateStatus>
  download: () => Promise<UpdateStatus>
  install: () => Promise<Outcome>
  /** Before the app ends: stops a download under way. */
  stop: () => void
}

/** Without cookies and without a copy in the browser's cache: the installer has about 100 MB. */
const fetchFile: FetchLike = (url, init) => net.fetch(url, { ...init, credentials: 'omit', cache: 'no-store' } as RequestInit)

export function registerUpdates(d: UpdateDeps): Updates {
  const feed = updateFeed(d.identity.kind, process.env)
  // A copy that no installer made (development, win-unpacked) has nothing to update; a test gives it a feed.
  const active = d.identity.kind === 'production' || feed != null
  const enabled = () => active && d.settings.enabled()
  const updater = new Updater({
    version: d.version,
    updatesDir: join(d.userData, 'updates'),
    installed: d.identity.installed,
    fetch: fetchFile,
    feed,
    startInstaller,
    quit: d.quit,
    log: d.log,
    onStatus: d.send
  })
  const ready = updater.init(enabled()).then(() => {
    updater.setEnabled(enabled())
    void updater.auto()
  })
  ready.catch((e: unknown) => d.log('error', 'aktualizacje: start nie udał się', e))
  d.settings.onChange(() => void ready.then(() => updater.setEnabled(enabled())))
  return {
    status: async () => {
      await ready
      return updater.status()
    },
    check: async () => {
      await ready
      return updater.check()
    },
    download: async () => {
      await ready
      return updater.download()
    },
    install: async () => {
      await ready
      return updater.install()
    },
    stop: () => updater.stop()
  }
}
