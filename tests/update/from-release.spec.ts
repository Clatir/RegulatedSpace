/**
 * Windows CI: the way a user's computer really goes – a version published on GitHub is installed with its helper and used,
 * then its own code updates it to this one. Settings, the history of scans and the changes of the system stay.
 * RS_RELEASED=<version>, its installer in wydane\ (ci.yml, scripts/wydana-wersja.sh).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { fakeRelease, type FakeRelease } from '../helpers/fakeRelease'
import type { Change } from '../../src/shared/slow'
import { CURRENT, FROM, SERVICE, SETUP, dump, install, installed, launch, powershell, processEnd, screen, service, sleep, stopAll, uninstall } from './util'

const RELEASED = process.env.RS_RELEASED ?? ''
const OLD_SETUP = join(resolve('wydane'), SETUP)
const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const ENTRY = 'RS Test Autostart'
/** Delayed by the old version, so its task lies in the folder that version made. */
const LATE = 'RS Test Opozniony'

test.skip(process.platform !== 'win32' || !RELEASED || !existsSync(OLD_SETUP) || !existsSync(FROM), 'tylko Windows w CI: potrzebna wydana wersja w wydane i ta w release')
test.describe.configure({ mode: 'serial' })

let github: FakeRelease
test.beforeAll(async () => {
  github = await fakeRelease(CURRENT, readFileSync(FROM))
})
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await dump(info.title)
  await stopAll()
})
test.afterAll(async () => {
  powershell(`Remove-ItemProperty -LiteralPath '${RUN}' -Name '${ENTRY}','${LATE}' -ErrorAction SilentlyContinue; Get-ScheduledTask -TaskPath '\\RegulatedSpace\\' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false`)
  await uninstall()
  if (service()) for (const what of ['stop', 'delete']) spawnSync('sc.exe', [what, SERVICE], { stdio: 'ignore' })
  await github?.close()
})

/** The program of the test in the autostart of Windows, as the app itself reads it; its name there is the one its file gives. */
const entry = (page: Page, name = ENTRY) =>
  page.evaluate(async (id) => {
    const r = await window.rs.slow.startup()
    if (!r.ok) throw new Error(r.error)
    return r.value.entries.find((e) => e.id === id)
  }, `run-user:${name}`)

/** The names of the tasks in the folder of the helper. */
const tasks = (): string[] => powershell(`Get-ScheduledTask -TaskPath '\\RegulatedSpace\\' -ErrorAction SilentlyContinue | ForEach-Object { $_.TaskName }`).split(/\r?\n/).filter(Boolean)

const changes = (page: Page): Promise<Change[]> =>
  page.evaluate(async () => {
    const r = await window.rs.slow.changes()
    if (!r.ok) throw new Error(r.error)
    return r.value.entries
  })

test(`${RELEASED || 'wydana wersja'} → ta wersja: ustawienia, skany i zmiany zostają, a pomocnik dostaje nową wersję`, async () => {
  test.setTimeout(20 * 60_000)
  const withChanges = RELEASED !== '0.1.0'
  // A fresh account has no such key yet; New-Item on one that is there would empty it.
  powershell(`if (-not (Test-Path '${RUN}')) { New-Item -Path '${RUN}' -Force | Out-Null }; Set-ItemProperty -LiteralPath '${RUN}' -Name '${ENTRY}' -Value '"${process.execPath}" --version'`)
  expect(powershell(`(Get-ItemProperty -LiteralPath '${RUN}').'${ENTRY}'`)).toContain('--version')
  const dir = await install(OLD_SETUP, RELEASED)
  const old = await launch(dir, { RS_UPDATE_FEED: github.base })
  expect(await old.page.evaluate(() => window.rs.app.info())).toMatchObject({ version: RELEASED, installed: true })
  await old.page.evaluate(() => window.rs.settings.set({ keep: ['C:\\Dane\\Test'] }))
  expect(await old.page.evaluate(() => window.rs.helper.install())).toMatchObject({ ok: true })
  const disk = await old.page.evaluate(async () => {
    const r = await window.rs.scan.volumes()
    return r.ok ? r.value.find((v) => v.letter === 'C')?.path : r.error
  })
  const scan = await old.page.evaluate((path) => window.rs.scan.start(path!), disk)
  if (!scan.ok) throw new Error(scan.error)
  let change: Change | undefined, late: Change | undefined
  if (withChanges) {
    const own = await entry(old.page)
    expect(own).toMatchObject({ enabled: true })
    const r = await old.page.evaluate((id) => window.rs.slow.setStartup(id, { state: 'off' }, true), own!.id)
    if (!r.ok) throw new Error(r.error)
    change = r.value
    powershell(`Set-ItemProperty -LiteralPath '${RUN}' -Name '${LATE}' -Value '"${process.execPath}" --version'`)
    const d = await old.page.evaluate((id) => window.rs.slow.setStartup(id, { state: 'delay', minutes: 5 }, true), (await entry(old.page, LATE))!.id)
    if (!d.ok) throw new Error(d.error)
    late = d.value
    expect(tasks()).toHaveLength(1)
  }

  expect(await old.page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'available', version: CURRENT })
  expect(await old.page.evaluate(() => window.rs.updates.download())).toMatchObject({ state: 'ready', version: CURRENT })
  const ended = processEnd(old.app, 60_000)
  await old.page.evaluate(() => window.rs.updates.install()).catch(() => undefined)
  await ended
  await expect.poll(() => installed()?.version, { timeout: 300_000, intervals: [1000] }).toBe(CURRENT)
  await sleep(8000)
  screen(`po-aktualizacji-z-${RELEASED}`)
  await stopAll()

  const { app, page } = await launch(dir, { RS_UPDATE_FEED: github.base })
  expect(await page.evaluate(() => window.rs.app.info())).toMatchObject({ version: CURRENT, installed: true })
  const settings = await page.evaluate(() => window.rs.settings.get())
  expect(settings.keep).toEqual(['C:\\Dane\\Test'])
  expect(settings.problem).toBeUndefined()

  // The scan of the old version is there with the same numbers, and it opens.
  expect(await page.evaluate(() => window.rs.scan.damaged())).toEqual([])
  const kept = (await page.evaluate(() => window.rs.scan.list())).find((s) => s.id === scan.value.id)
  expect(kept).toMatchObject({ files: scan.value.files, folders: scan.value.folders, volume: { letter: 'C' } })
  expect(kept!.balance.usedByWindows).toBe(scan.value.balance.usedByWindows)
  expect((await page.evaluate((id) => window.rs.scan.kinds(id), scan.value.id)).length).toBeGreaterThan(3)

  // The helper is behind, says so, and one click brings it up.
  await expect.poll(() => page.evaluate(() => window.rs.helper.status()), { timeout: 60_000 }).toMatchObject({ helper: { state: 'outdated', installed: RELEASED, bundled: CURRENT } })
  screen(`pomocnik-do-aktualizacji-z-${RELEASED}`)
  expect(await page.evaluate(() => window.rs.helper.install())).toMatchObject({ ok: true })
  await expect.poll(() => page.evaluate(() => window.rs.helper.status()), { timeout: 60_000 }).toMatchObject({ helper: { state: 'ready', installed: CURRENT } })
  // Beside the service, also where the released helper had none (D55).
  const presentMon = JSON.parse(readFileSync(resolve('helper/presentmon.json'), 'utf8')) as { file: string }
  expect(existsSync(join('C:\\Program Files\\RegulatedSpace', presentMon.file))).toBe(true)

  // What the old version switched off is still known, and can still be undone.
  if (change) {
    expect(await entry(page)).toMatchObject({ enabled: false })
    expect((await changes(page)).find((c) => c.id === change.id)).toMatchObject({ name: change.name, state: 'active' })
    expect(await page.evaluate((id) => window.rs.slow.undo(id), change.id)).toMatchObject({ ok: true })
    expect(await entry(page)).toMatchObject({ enabled: true })
  }

  // The delayed one still starts, also once this version has put its own beside it, and each can be undone.
  if (late) {
    const [task] = tasks()
    const own = await page.evaluate((id) => window.rs.slow.setStartup(id, { state: 'delay', minutes: 5 }, true), `run-user:${ENTRY}`)
    if (!own.ok) throw new Error(own.error)
    expect(tasks()).toHaveLength(2)
    const known = (await changes(page)).find((c) => c.id === late.id)
    expect(known).toMatchObject({ state: 'active' })
    expect(known!.trouble).toBeUndefined()
    const code = powershell(`$t = @{ TaskPath = '\\RegulatedSpace\\'; TaskName = '${task}' }; Start-ScheduledTask @t; for ($i = 0; $i -lt 60 -and (Get-ScheduledTaskInfo @t).LastTaskResult -ne 0; $i++) { Start-Sleep -Milliseconds 500 }; (Get-ScheduledTaskInfo @t).LastTaskResult`)
    expect(code).toBe('0')
    for (const id of [late.id, own.value.id]) expect(await page.evaluate((i) => window.rs.slow.undo(i), id)).toMatchObject({ ok: true })
    expect(await entry(page, LATE)).toMatchObject({ enabled: true })
    expect(tasks()).toEqual([])
  }

  // A new scan compares with the old one.
  const now = await page.evaluate((path) => window.rs.scan.start(path!), disk)
  if (!now.ok) throw new Error(now.error)
  const growth = await page.evaluate(([a, b]) => window.rs.scan.growth(a!, b!), [now.value.id, scan.value.id])
  console.log(`${RELEASED}: ${scan.value.files} plików, po aktualizacji ${now.value.files}; porównanie: ${JSON.stringify(growth).length} znaków`)
  await app.close()
})
