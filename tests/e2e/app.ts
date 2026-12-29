// adapted from RD tests/e2e/app.ts @ 36452d6
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'

export interface Launched {
  app: ElectronApplication
  page: Page
  userData: string
  /** Uncaught renderer errors and console.error messages. */
  errors: string[]
}

const opened: Launched[] = []

/** Every test ends with a look at what the windows it opened complained about. A test that breaks one on purpose empties `errors`. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({}, use) => {
      opened.length = 0
      await use()
      expect(opened.flatMap((o) => o.errors), 'błędy w oknie').toEqual([])
    },
    { auto: true }
  ]
})

export const FAKE_AGENT = resolve('tests/fakes/fake-agent.mjs')

/** A packed app (Windows CI) instead of Electron with this folder's `out/`. */
const EXECUTABLE = process.env.RS_E2E_EXECUTABLE || null

export const WINDOW_TITLE = EXECUTABLE ? /^RegulatedSpace( Test)?$/ : /^RegulatedSpace Test$/

export const newUserData = (): string => join(mkdtempSync(join(tmpdir(), 'rs-e2e-')), 'userData')

/** RS_USER_DATA makes a run without the installation marker the test identity; the agent is the stand-in. */
function environment(userData: string, extra: Record<string, string>): Record<string, string> {
  const env = {
    ...process.env,
    RS_USER_DATA: userData,
    ...(process.env.RS_E2E_REAL_HELPER === '1' ? {} : { RS_AGENT_PATH: FAKE_AGENT }),
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    ...extra
  } as Record<string, string>
  delete env.ELECTRON_RENDERER_URL
  return env
}

const appArgs = (): string[] => [...(EXECUTABLE ? [] : [resolve('.')]), ...(process.platform === 'win32' ? [] : ['--no-sandbox'])]

/**
 * About one start in a hundred on a busy Linux machine leaves a window that is shown and never draws a frame, so no click in it
 * is ever „stable”. Never seen in 1000 starts of the program alone, nor on Windows. Said aloud, with what brought it back.
 */
async function drawing(app: ElectronApplication, page: Page): Promise<boolean> {
  const frames = (): Promise<boolean> =>
    page.evaluate(() => new Promise<boolean>((done) => {
      setTimeout(() => done(false), 5000)
      requestAnimationFrame(() => requestAnimationFrame(() => done(true)))
    }))
  if (await frames()) return true
  const state = await page.evaluate(() => `${document.visibilityState}, ${document.hasFocus() ? 'z fokusem' : 'bez fokusu'}`)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.invalidate())
  let helped = (await frames()) && 'pomogło odświeżenie'
  if (helped) return (console.warn(`OKNO NIE RYSOWAŁO (${state}): ${helped}`), true)
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]!
    w.hide()
    w.show()
  })
  helped = (await frames()) && 'pomogło ponowne pokazanie'
  console.warn(`OKNO NIE RYSOWAŁO (${state}): ${helped || 'nic nie pomogło'}`)
  return !!helped
}

export async function launch(opts: { userData?: string; env?: Record<string, string> } = {}, again = process.platform === 'linux'): Promise<Launched> {
  const userData = opts.userData ?? newUserData()
  const app = await electron.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: appArgs(), env: environment(userData, opts.env ?? {}) })
  const page = await app.firstWindow()
  // A click that cannot happen names its element after this long, and not at the end of the test with no word of the step.
  page.setDefaultTimeout(20_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.getTitle())), { timeout: 30_000 })
    .toEqual([expect.stringMatching(WINDOW_TITLE)])
  // The window shows at its first painting, which can be an empty one: keys pressed before the page is drawn are lost.
  await page.getByTestId('side-menu').waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const run = { app, page, userData, errors }
  opened.push(run)
  // Started once more, on Linux only: a fault of the program's own would come back.
  if (!(await drawing(app, page)) && again) {
    await app.close()
    return launch({ ...opts, userData }, false)
  }
  return run
}

/** Closes the window as a person does and waits until the program's process is gone. */
export async function closeWindow(app: ElectronApplication): Promise<number | null> {
  const process_ = app.process()
  const exited = new Promise<number | null>((done) => (process_.exitCode !== null ? done(process_.exitCode) : process_.once('exit', done)))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close()).catch(() => undefined)
  return exited
}

/**
 * A second copy on the same folder of app data, started as a plain process: it has no window of its own and ends.
 * Resolves with its exit code.
 */
export function launchSecondCopy(userData: string): Promise<number | null> {
  const program = EXECUTABLE ?? (createRequire(resolve('package.json'))('electron') as string)
  const child = spawn(program, appArgs(), { env: environment(userData, {}), stdio: 'ignore' })
  return new Promise<number | null>((done, fail) => {
    const timer = setTimeout(() => {
      child.kill()
      fail(new Error('Druga kopia nie zakończyła się.'))
    }, 30_000)
    child.once('exit', (code) => {
      clearTimeout(timer)
      done(code)
    })
    child.once('error', (e) => {
      clearTimeout(timer)
      fail(e)
    })
  })
}
