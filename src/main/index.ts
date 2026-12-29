// adapted from RD src/main/index.ts @ 36452d6
/**
 * The main process, loaded by start.ts once the identity of this run is fixed: one window, one copy of the program, and
 * nothing left running after the window is closed. It only joins the modules together.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, Menu, app, dialog, ipcMain, session, shell } from 'electron'
import { CH, type Channel } from '@shared/channels'
import { busyNow, createFeatures, type Features } from './features'
import { identity } from './identity'
import { registerApp } from './ipc/app'
import { createHandle } from './ipc/handle'
import { registerBin } from './ipc/bin'
import { registerDoubles } from './ipc/doubles'
import { registerHelper } from './ipc/helper'
import { registerScan } from './ipc/scan'
import { registerSettings } from './ipc/settings'
import { registerSlow } from './ipc/slow'
import { registerUpdates } from './ipc/updates'
import { flushLog, initLog, log } from './log'
import { SettingsStore } from './settings'
import { readPlace, writePlace } from './windowPlace'
import { createMainWindow } from './windows/mainWindow'
import { createZoom } from './windows/zoom'

/** How long the end of the program waits for the parts to close what they started. */
const DISPOSE_LIMIT_MS = 5000
/** A page that dies again sooner than this is left as it is. */
const RELOAD_PAUSE_MS = 60_000

let win: BrowserWindow | null = null
let features: Features | null = null
let settings: SettingsStore | null = null
let disposed = false
/** Someone started the program while this one was ending: it is opened again once everything is closed. */
let wanted = false

function showWindow(): void {
  if (disposed) wanted = true
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** The user has agreed to break off what is going on, or Windows itself is closing. */
let leaving = false
let asking = false

function mayClose(): boolean {
  const going = features && !leaving ? busyNow(features) : []
  if (!going.length || !win) return true
  if (asking) return false
  asking = true
  void dialog
    .showMessageBox(win, {
      type: 'question',
      title: identity.name,
      message: going.map((b) => b.what).join(' '),
      detail: going.map((b) => b.loss).join(' '),
      buttons: ['Zostań', 'Zamknij i przerwij'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    })
    .then(({ response }) => {
      if (response !== 1) return
      leaving = true
      win?.close()
    })
    .catch((e: unknown) => log('error', 'pytanie przed zamknięciem nie udało się', e))
    .finally(() => (asking = false))
  return false
}

function send(channel: Channel, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

async function main(): Promise<void> {
  const userData = app.getPath('userData')
  const logsDir = initLog(userData)
  process.on('uncaughtException', (e) => log('error', 'nieobsłużony wyjątek w procesie głównym', e))
  process.on('unhandledRejection', (reason) => log('error', 'nieobsłużone odrzucenie w procesie głównym', reason))
  let reloadedAt = 0
  app.on('render-process-gone', (_e, contents, details) => {
    log('error', 'proces okna zakończył się', details)
    if (details.reason === 'clean-exit' || contents.isDestroyed()) return
    // An empty window helps nobody: the page is loaded again, but not over and over.
    if (Date.now() - reloadedAt < RELOAD_PAUSE_MS) return
    reloadedAt = Date.now()
    contents.reload()
  })
  app.on('second-instance', showWindow)
  // Nothing works in the background: the window closed is the program ended.
  app.on('window-all-closed', () => app.quit())

  await app.whenReady()
  log('info', `start v${app.getVersion()} (${identity.kind}) Electron ${process.versions.electron}`)
  Menu.setApplicationMenu(null)
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  // Switched off in the window it still fetches dictionaries from the network; the network is for updates only.
  session.defaultSession.setSpellCheckerEnabled(false)

  settings = new SettingsStore(join(userData, 'settings.json'), log)
  const helperDir = app.isPackaged ? join(process.resourcesPath, 'helper') : join(app.getAppPath(), 'build', 'helper')
  features = createFeatures({
    identity,
    userData,
    helperDir,
    agentPath: (!identity.installed && process.env.RS_AGENT_PATH) || join(helperDir, 'rs-agent.exe'),
    settings,
    log,
    // The installer is already waiting: a question now would only end with it killing the program.
    quit: () => {
      leaving = true
      app.quit()
    },
    pickFolder: async () => {
      const options = { title: 'Dokąd przenieść', buttonLabel: 'Wybierz ten folder', properties: ['openDirectory', 'createDirectory', 'dontAddToRecent'] as const }
      const r = win ? await dialog.showOpenDialog(win, { ...options, properties: [...options.properties] }) : null
      return r?.filePaths[0] ?? null
    },
    windowHandle: () => (process.platform === 'win32' && win && !win.isDestroyed() ? win.getNativeWindowHandle().readBigUInt64LE().toString() : null)
  })

  const handle = createHandle({
    ipcMain,
    isOurs: (e) => !!win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame,
    log: (message, detail) => log('warn', message, detail)
  })
  const placeFile = join(userData, 'window.json')
  registerApp({
    handle,
    info: { version: app.getVersion(), name: identity.name, installed: identity.installed, platform: process.platform, usedBefore: existsSync(placeFile) },
    logsDir,
    openPath: (path) => shell.openPath(path),
    pickSave: async (name) => {
      const o = { title: 'Zapisz listę', defaultPath: join(app.getPath('documents'), name), filters: [{ name: 'Lista CSV', extensions: ['csv'] }] }
      const r = win && !win.isDestroyed() ? await dialog.showSaveDialog(win, o) : await dialog.showSaveDialog(o)
      return r.canceled || !r.filePath ? null : r.filePath
    }
  })
  registerSettings({ handle, send, settings })
  registerHelper({ handle, send, helper: features.helper })
  registerUpdates({ handle, send, updates: features.updates })
  registerScan({ handle, send, scan: features.scan })
  registerSlow({ handle, send, slow: features.slow })
  registerBin({ handle, send, bin: features.bin, programs: features.programs, clean: features.clean, files: features.files })
  registerDoubles({ handle, send, doubles: features.doubles })

  win = createMainWindow({
    preload: join(__dirname, '../preload/index.js'),
    title: identity.name,
    icon: app.isPackaged ? undefined : join(app.getAppPath(), 'resources', 'icon.png'),
    saved: readPlace(placeFile),
    devUrl: (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) || null,
    page: join(__dirname, '../renderer/index.html'),
    zoom: createZoom({ settings, tell: (s) => send(CH.settingsChanged, s), log: (message, detail) => log('warn', message, detail) }),
    savePlace: (place) => writePlace(placeFile, place),
    mayClose,
    log: (message, detail) => log('warn', message, detail)
  })
  win.on('session-end', () => void (leaving = true))
  win.on('closed', () => void (win = null))
}

app.on('will-quit', (e) => {
  if (disposed) return
  disposed = true
  const end = (): void => {
    log('info', 'koniec pracy')
    flushLog()
    if (wanted) app.relaunch()
  }
  const parts = features ? [features.programs, features.slow, features.helper, features.updates, features.scan] : []
  const closing = parts.flatMap((part) => (part.dispose ? [async () => part.dispose?.()] : []))
  const store = settings
  // A setting changed a moment before the window was closed.
  if (store) closing.push(() => store.flush())
  if (!closing.length) return end()
  e.preventDefault()
  const limit = new Promise<void>((done) => setTimeout(done, DISPOSE_LIMIT_MS))
  void Promise.race([Promise.allSettled(closing.map((close) => close())), limit]).then(() => {
    end()
    // Asked for within the same turn as the prevented end, a second end is lost and the program stays without a window.
    setImmediate(() => app.quit())
  })
})

// One copy per identity (the lock belongs to the folder of app data): a second start only shows the running window.
if (app.requestSingleInstanceLock()) void main().catch((e: unknown) => (log('error', 'start się nie powiódł', e), app.exit(1)))
else app.quit()
