// adapted from RD tests/update/util.ts @ 36452d6
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, promises as fs, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import type { RsApi } from '../../src/shared/api'

declare global {
  interface Window {
    rs: RsApi
  }
}

export const PRODUCT = 'RegulatedSpace'
export const APP_EXE = `${PRODUCT}.exe`
export const SETUP = 'RegulatedSpace-Setup.exe'
/** nsis.guid of electron-builder.cjs: the uninstall entry is named by it. */
export const GUID = '6E75BA91-33EF-4354-9C84-99104F99902B'
export const SERVICE = 'RegulatedSpaceHelper'
export const CURRENT = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version
export const FROM = join(resolve(process.env.RS_UPDATE_FROM ?? 'release'), SETUP)

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Pictures and logs of the run; the workflow puts them on the branch ci-wyniki. */
export const RESULTS = join('wyniki', process.env.RS_REPORT ?? 'windows')
export function result(name: string): string {
  mkdirSync(RESULTS, { recursive: true })
  return join(RESULTS, name)
}

/** Output of a Windows PowerShell command, UTF-8 without BOM (PowerShell 5.1 writes the OEM code page otherwise). */
export function powershell(script: string): string {
  const utf8 = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; '
  // Its own modules only: those of the runner's PowerShell 7 break Windows PowerShell, and the runner's many others are
  // all read at the first command of every new process (over half a minute each time).
  const own = "$env:PSModulePath = $PSHOME + '\\Modules'; "
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'))
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', own + utf8 + script], { encoding: 'utf8', env })
  return (r.stdout ?? '').trim()
}

let appData = ''
/** The folder of the installed app's data: %APPDATA%\RegulatedSpace. */
export const productionData = () => join((appData ||= powershell('[Environment]::GetFolderPath("ApplicationData")')), PRODUCT)
export const localData = () => powershell('[Environment]::GetFolderPath("LocalApplicationData")')

/** The user's installation, from its uninstall entry. */
export function installed(): { dir: string; version: string } | null {
  const out = powershell(
    `$k = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${GUID}' -ErrorAction SilentlyContinue; $l = Get-ItemProperty 'HKCU:\\Software\\${GUID}' -ErrorAction SilentlyContinue; if ($k) { $k.DisplayVersion + '|' + $l.InstallLocation }`
  )
  const [version, dir] = out.split('|')
  return version && dir ? { version: version.trim(), dir: dir.trim() } : null
}

/** Everything that runs from the installation: the app and its agent. */
export function processes(): string[] {
  const out = powershell(`Get-Process -Name '${PRODUCT}','rs-agent' -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessName + '|' + $_.Id + '|' + $_.Path }`)
  return out ? out.split(/\r?\n/) : []
}

/** Ends the app, its agent and an installer or uninstaller left by a failed test (force), never throws. */
export async function stopAll(): Promise<void> {
  for (const name of [APP_EXE, 'rs-agent.exe', SETUP, `Uninstall ${PRODUCT}.exe`, 'Au_.exe', 'Un_A.exe']) spawnSync('taskkill', ['/F', '/T', '/IM', name], { stdio: 'ignore' })
  for (let i = 0; i < 40 && processes().length; i++) await sleep(250)
}

/** The state of a service: „Running”, „Stopped”, null = there is none. */
export const service = (name = SERVICE): string | null => powershell(`(Get-Service -Name '${name}' -ErrorAction SilentlyContinue).Status`) || null

/**
 * Uninstalls the app silently (the uninstall entry's quiet command) and waits for its end: the NSIS uninstaller copies
 * itself to %TEMP% and goes on after its first process ended. False = it did not finish.
 */
export async function uninstall(ms = 180_000): Promise<boolean> {
  const out = powershell(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${GUID}' -ErrorAction SilentlyContinue).QuietUninstallString`)
  if (!out) return true
  const dir = installed()?.dir
  const m = /^"([^"]+)"\s*(.*)$/.exec(out)
  if (!m) throw new Error(`nieczytelny wpis odinstalowania: ${out}`)
  spawnSync(m[1]!, m[2]!.split(/\s+/).filter(Boolean), { stdio: 'ignore', timeout: 300_000 })
  for (let t = 0; t < ms; t += 500) {
    if (!installed() && !(dir && existsSync(dir))) return true
    await sleep(500)
  }
  return false
}

/** What a message box said and which of its buttons Enter would have pressed. */
export interface Box {
  text: string
  enter: string
}

/**
 * Uninstalls as a person does from the settings of Windows: with the message boxes, answered here one after another. Comes
 * back with what they said once the uninstaller has ended, which it does not while a box still waits.
 */
export async function uninstallAsking(...answers: ('OK' | 'TAK' | 'NIE')[]): Promise<Box[]> {
  const out = powershell(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${GUID}').UninstallString`)
  const m = /^"([^"]+)"\s*(.*)$/.exec(out)
  if (!m) throw new Error(`nieczytelny wpis odinstalowania: ${out}`)
  const hand = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join('tests', 'update', 'okna.ps1'), '-Odpowiedzi', answers.join(',')], { stdio: ['ignore', 'pipe', 'inherit'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath')) })
  let said = ''
  hand.stdout.setEncoding('utf8').on('data', (t: string) => (said += t))
  const ended = new Promise<number | null>((done) => hand.once('close', done))
  spawn(m[1]!, m[2]!.split(/\s+/).filter(Boolean), { stdio: 'ignore' })
  const code = await ended
  if (code !== 0) throw new Error(`okna odinstalowania: ${said}`)
  // The uninstaller works from its copy in %TEMP%, so its own process says nothing about the end.
  const working = (): string => powershell(`(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*\\~nsu*' -or $_.Name -like 'Uninstall ${PRODUCT}*' } | ForEach-Object { $_.Name }) -join ' '`)
  for (let i = 0; i < 60; i++) {
    if (!working()) return said.trim().split(/\r?\n/).map((l) => JSON.parse(l) as Box)
    await sleep(1000)
  }
  throw new Error(`odinstalowanie nadal trwa: ${working()}; okna: ${said}`)
}

/** A fresh installation of this version, with nothing of earlier tests in the app's data. */
export async function install(from = FROM, version = CURRENT): Promise<string> {
  await stopAll()
  expect(await uninstall(), 'odinstalowanie poprzedniej kopii').toBe(true)
  rmSync(productionData(), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  const r = spawnSync(from, ['/S'], { stdio: 'ignore', timeout: 600_000 })
  expect(r.status, 'kod instalatora').toBe(0)
  await expect.poll(() => installed()?.version, { timeout: 120_000 }).toBe(version)
  return installed()!.dir
}

/** The app started from an installation, its window ready. */
export async function launch(dir: string, env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({ executablePath: join(dir, APP_EXE), env: { ...(process.env as Record<string, string>), ...env } })
  const page = await app.firstWindow()
  await page.waitForFunction(() => 'rs' in window)
  return { app, page }
}

/**
 * The end of the app's process – call it before what ends the app. Playwright's „close” comes only once every copy of the
 * app's pipes is closed, and an installer started detached may hold one.
 */
export function processEnd(app: ElectronApplication, ms: number): Promise<void> {
  const p = app.process()
  return new Promise((done, reject) => {
    if (p.exitCode != null || p.signalCode != null) return done()
    const t = setTimeout(() => reject(new Error(`program nie zakończył się w ${ms / 1000} s`)), ms)
    p.once('exit', () => {
      clearTimeout(t)
      done()
    })
  })
}

/** The whole screen as it is now (the installer's window is not the app's); a failure is only a missing picture. */
export function screen(name: string): void {
  powershell(
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save('${resolve(result(`${name}.png`))}')`
  )
}

/** Everything that explains a failure, into the log of the job and the results. */
export async function dump(title: string): Promise<void> {
  const data = productionData()
  const lines = [`===== ${title}`, `instalacja: ${JSON.stringify(installed())}`, `usługa: ${service()}`, `procesy: ${processes().join('; ') || 'brak'}`]
  const logs = join(data, 'logs')
  for (const name of existsSync(logs) ? await fs.readdir(logs) : []) lines.push(`--- logs/${name}`, (await fs.readFile(join(logs, name), 'utf8').catch(() => '')).split('\n').slice(-80).join('\n'))
  lines.push('--- dane programu', powershell(`Get-ChildItem -Recurse -File '${data}\\updates' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName + ' ' + $_.Length }`))
  const dir = installed()?.dir
  if (dir) lines.push('--- folder programu', powershell(`Get-ChildItem '${dir}','${dir}\\resources','${dir}\\resources\\helper' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName + ' ' + $_.Length }`))
  console.log(lines.join('\n'))
  await fs.appendFile(result('blad.txt'), `${lines.join('\n')}\n\n`)
  screen(`blad-${title.replace(/[^\p{L}\d]+/gu, '-').slice(0, 60)}`)
}
