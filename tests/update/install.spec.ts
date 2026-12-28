// adapted from RD tests/update/install.spec.ts @ 36452d6
/**
 * Windows CI: the installer on a clean machine. What it puts there, who the installed app says it is, what the
 * uninstaller leaves – and the service of the helper, which goes with the app but never at an update.
 */
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { APP_EXE, CURRENT, FROM, PRODUCT, SERVICE, dump, install, installed, launch, localData, powershell, processes, productionData, result, service, stopAll, uninstall } from './util'

test.skip(process.platform !== 'win32' || !existsSync(FROM), 'tylko Windows w CI: potrzebny release/RegulatedSpace-Setup.exe')
test.describe.configure({ mode: 'serial' })

const helperFolder = () => join(powershell('[Environment]::GetFolderPath("ProgramFiles")'), PRODUCT)

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await dump(info.title)
  await stopAll()
})
test.afterAll(async () => {
  // The uninstaller takes the service too; one left by a failed test must not reach the next step of the job.
  await uninstall()
  if (service()) for (const what of ['stop', 'delete']) spawnSync('sc.exe', [what, SERVICE], { stdio: 'ignore' })
})

test('instalacja cicha: pliki, jeden skrót w menu Start, bez drugiej kopii instalatora', async () => {
  const dir = await install()
  for (const f of ['rs-installed', 'app.asar', 'helper/rs-agent.exe', 'helper/rs-setup.exe']) expect(existsSync(join(dir, 'resources', f)), f).toBe(true)
  // For this user only, never in Program Files.
  expect(dir.toLowerCase().startsWith(localData().toLowerCase())).toBe(true)
  expect(readdirSync(powershell("[Environment]::GetFolderPath('Programs')")).filter((n) => /Regulated/i.test(n))).toEqual([`${PRODUCT}.lnk`])
  expect(readdirSync(powershell("[Environment]::GetFolderPath('Desktop')")).filter((n) => /Regulated/i.test(n))).toEqual([`${PRODUCT}.lnk`])
  expect(readdirSync(localData()).filter((n) => /regulated-?space/i.test(n))).toEqual([])
  // The installer starts nothing by itself in the silent mode, and leaves the service alone.
  expect(processes()).toEqual([])
  expect(service()).toBeNull()
})

test('gdy znacznika nie da się zapisać, instalator kończy się błędem i nie zostawia programu, który udaje inny', async () => {
  const dir = installed()!.dir
  expect(await uninstall()).toBe(true)
  // A folder in the place of the file: no try can write it.
  const marker = join(dir, 'resources', 'rs-installed')
  mkdirSync(marker, { recursive: true })
  expect(spawnSync(FROM, ['/S'], { stdio: 'ignore', timeout: 300_000 }).status).toBe(2)
  expect(existsSync(join(dir, APP_EXE))).toBe(false)
  rmSync(marker, { recursive: true })
  expect(spawnSync(FROM, ['/S'], { stdio: 'ignore', timeout: 300_000 }).status).toBe(0)
  expect(existsSync(join(dir, APP_EXE))).toBe(true)
  expect(statSync(marker).isFile()).toBe(true)
})

test('zainstalowany program to tożsamość produkcyjna', async () => {
  const { app, page } = await launch(installed()!.dir)
  const own = await app.evaluate(({ app: a }) => ({ name: a.getName(), userData: a.getPath('userData') }))
  const info = await page.evaluate(() => window.rs.app.info())
  await page.screenshot({ path: result('okno.png') })
  await app.close()
  expect(own).toEqual({ name: PRODUCT, userData: productionData() })
  expect(info).toMatchObject({ version: CURRENT, name: PRODUCT, installed: true })
})

test('ta sama kopia bez znacznika instalatora: tożsamość deweloperska, a z RS_USER_DATA testowa', async () => {
  const dir = installed()!.dir
  const marker = join(dir, 'resources', 'rs-installed')
  renameSync(marker, `${marker}.obok`)
  try {
    const dev = await launch(dir)
    expect(await dev.app.evaluate(({ app: a }) => a.getName())).toBe(`${PRODUCT} Dev`)
    await dev.app.close()
    const folder = join(process.env.RUNNER_TEMP ?? process.env.TEMP!, 'rs-test-dane')
    const own = await launch(dir, { RS_USER_DATA: folder })
    expect(await own.app.evaluate(({ app: a }) => ({ name: a.getName(), userData: a.getPath('userData') }))).toEqual({ name: `${PRODUCT} Test`, userData: folder })
    await own.app.close()
  } finally {
    renameSync(`${marker}.obok`, marker)
  }
})

test('instalator uruchomiony przy działającym programie zamyka go i kończy pracę', async () => {
  const dir = installed()!.dir
  await launch(dir)
  expect(processes().length).toBeGreaterThan(0)
  // Not spawnSync: Playwright holds the app's pipes, and a blocked test could not let go of them.
  const started = Date.now()
  const code = await new Promise((done) => spawn(FROM, ['/S'], { stdio: 'ignore' }).once('exit', done))
  expect(code).toBe(0)
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(`instalator przy działającym programie: ${seconds} s`)
  expect(seconds).toBeLessThan(60)
  await expect.poll(processes, { timeout: 30_000 }).toEqual([])
  expect(existsSync(join(dir, APP_EXE))).toBe(true)
  expect(existsSync(join(dir, 'resources', 'rs-installed'))).toBe(true)
})

test('odinstalowanie: nie zostaje program, skróty ani wpis; ustawienia zostają', async () => {
  const dir = installed()!.dir
  mkdirSync(join(productionData(), 'updates', '9.9.9'), { recursive: true })
  expect(await uninstall()).toBe(true)
  expect(installed()).toBeNull()
  expect(existsSync(dir)).toBe(false)
  for (const place of ['Programs', 'Desktop']) expect(readdirSync(powershell(`[Environment]::GetFolderPath('${place}')`)).filter((n) => /Regulated/i.test(n))).toEqual([])
  expect(existsSync(productionData())).toBe(true)
  expect(existsSync(join(productionData(), 'updates', '9.9.9'))).toBe(false)
})

/** The service put in by the app itself, as the user would: its button asks Windows for consent (the CI agrees by itself). */
async function withHelper(dir: string): Promise<void> {
  const { app, page } = await launch(dir)
  const r = await page.evaluate(() => window.rs.helper.install())
  await app.close()
  expect(r).toMatchObject({ ok: true })
  expect(service()).not.toBeNull()
  expect(existsSync(join(helperFolder(), 'rs-service.exe'))).toBe(true)
}

test('odinstalowanie programu usuwa też usługę pomocnika i jej folder w Program Files', async () => {
  await withHelper(await install())
  // An installation over it (an update does the same) leaves the service.
  expect(spawnSync(FROM, ['/S'], { stdio: 'ignore', timeout: 300_000 }).status).toBe(0)
  expect(service()).not.toBeNull()
  expect(await uninstall()).toBe(true)
  await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
  await expect.poll(() => existsSync(helperFolder()), { timeout: 30_000 }).toBe(false)
})

test('gdy usługi nie da się usunąć, program i tak się odinstalowuje', async () => {
  const dir = await install()
  await withHelper(dir)
  // As after a refused consent: the setup of the service never runs.
  const setup = join(dir, 'resources', 'helper', 'rs-setup.exe')
  const aside = join(process.env.RUNNER_TEMP ?? process.env.TEMP!, 'rs-setup.exe')
  copyFileSync(setup, aside)
  rmSync(setup)
  try {
    expect(await uninstall()).toBe(true)
    expect(installed()).toBeNull()
    expect(service()).not.toBeNull()
  } finally {
    spawnSync(aside, ['remove'], { stdio: 'ignore', timeout: 120_000 })
  }
  await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
})
