// adapted from RD src/main/windows/mainWindow.ts @ 36452d6
/** The one window of the program. Closing it ends the program (no tray, nothing left running). */
import { BrowserWindow, screen } from 'electron'
import { minimumSize, windowBounds } from '@shared/bounds'
import { THEME_TOKENS } from '@shared/theme'
import type { WindowPlace } from '../windowPlace'
import { keepOnPage } from './navigation'
import type { Zoom } from './zoom'

export interface MainWindowDeps {
  preload: string
  title: string
  /** Shown on the taskbar in a development run; the installed program takes the exe's icon. */
  icon?: string
  saved: WindowPlace | null
  /** The dev server's address in a development run; null = the built page. */
  devUrl: string | null
  /** The built page. */
  page: string
  zoom: Zoom
  savePlace: (place: WindowPlace) => void
  /** false = the window stays: something is going on and the user is being asked. */
  mayClose: () => boolean
  log: (message: string, detail?: unknown) => void
}

/** How long a loaded page may wait for its first painting before the window is shown anyway. */
const SHOW_LIMIT_MS = 3000

export function createMainWindow(d: MainWindowDeps): BrowserWindow {
  const primary = screen.getPrimaryDisplay().workArea
  const bounds = windowBounds(
    d.saved,
    screen.getAllDisplays().map((x) => x.workArea),
    primary
  )
  const min = minimumSize(primary)
  const win = new BrowserWindow({
    ...bounds,
    minWidth: min.width,
    minHeight: min.height,
    show: false,
    backgroundColor: THEME_TOKENS.bg,
    title: d.title,
    icon: d.icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: d.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // From the first painting on: set later, the page would be seen changing its size.
      zoomFactor: d.zoom.factor(),
      spellcheck: false,
      webviewTag: false
    }
  })
  keepOnPage(win.webContents, d.devUrl)
  d.zoom.attach(win.webContents)
  // An error of the page (a failed drawing, a rejected call) is in the log of the program too.
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') d.log(`błąd w oknie: ${e.message}`)
  })
  win.webContents.on('preload-error', (_e, path, error) => d.log(`nie udało się wczytać ${path}`, error))
  // The window keeps its own title (the identity's name), not the page's.
  win.on('page-title-updated', (e) => e.preventDefault())
  let shown = false
  const show = (): void => {
    if (shown || win.isDestroyed()) return
    shown = true
    if (d.saved?.maximized) win.maximize()
    win.show()
  }
  win.once('ready-to-show', show)
  // Under a heavy load the first painting has been seen not to be reported at all; a window nobody sees is the worst start.
  win.webContents.once('did-finish-load', () => void setTimeout(show, SHOW_LIMIT_MS))
  win.on('close', (e) => {
    if (!d.mayClose()) return e.preventDefault()
    try {
      d.savePlace({ ...win.getNormalBounds(), maximized: win.isMaximized() })
    } catch (e) {
      d.log('nie udało się zapisać położenia okna', e)
    }
  })
  void (d.devUrl ? win.loadURL(d.devUrl) : win.loadFile(d.page)).catch((e: unknown) => d.log('nie udało się wczytać okna', e))
  return win
}
