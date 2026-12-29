// adapted from RD tests/update/install.spec.ts @ 36452d6
/**
 * Windows CI: the installer on a clean machine. What it puts there, who the installed app says it is, what the
 * uninstaller leaves – and the service of the helper, which goes with the app but never at an update.
 */
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { PutItem } from '../../src/shared/quarantine'
import { Agent } from '../windows/tools'
import { APP_EXE, CURRENT, FROM, PRODUCT, SERVICE, dump, install, installed, launch, localData, powershell, processes, productionData, result, service, stopAll, uninstall, uninstallAsking } from './util'

test.skip(process.platform !== 'win32' || !existsSync(FROM), 'tylko Windows w CI: potrzebny release/RegulatedSpace-Setup.exe')
test.describe.configure({ mode: 'serial' })

const helperFolder = () => join(powershell('[Environment]::GetFolderPath("ProgramFiles")'), PRODUCT)

/** The folder of the quarantine on the disk of `quarantined`, once a test has made it. */
let quarantine = ''

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await dump(info.title)
  await stopAll()
})
test.afterAll(async () => {
  // The uninstaller takes the service too; one left by a failed test must not reach the next step of the job.
  await uninstall()
  if (service()) for (const what of ['stop', 'delete']) spawnSync('sc.exe', [what, SERVICE], { stdio: 'ignore' })
  // Only what these tests have put there: the disk of the machine had none before.
  if (quarantine) rmSync(quarantine, { recursive: true, force: true })
})

test('instalacja cicha: pliki, jeden skrót w menu Start, bez drugiej kopii instalatora', async () => {
  const dir = await install()
  for (const f of ['rs-installed', 'app.asar', 'helper/rs-agent.exe', 'helper/rs-setup.exe', 'licencje/PresentMon.txt']) expect(existsSync(join(dir, 'resources', f)), f).toBe(true)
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

test('konto ze zmienną, która wstrzykuje kod do programów .NET: deinstalator nie prosi o zgodę i mówi dlaczego', async () => {
  const dir = await install()
  await withHelper(dir)
  // It loads nothing: there is no such profiler, and nothing switches profiling on. The default value has an empty name.
  powershell(`Set-Item 'HKCU:\\Environment' 'x'; Set-ItemProperty 'HKCU:\\Environment' COR_PROFILER '{00000000-0000-0000-0000-000000000000}'`)
  try {
    const said = await uninstallAsking('OK', 'OK')
    expect(said[1]!.text).toContain('Zmienna środowiskowa COR_PROFILER tego konta wstrzykuje obcy kod')
    expect(said[1]!.text).not.toContain('zgody')
    expect(installed()).toBeNull()
    expect(service()).not.toBeNull()
  } finally {
    powershell(`Remove-ItemProperty 'HKCU:\\Environment' COR_PROFILER; (Get-Item 'HKCU:\\').OpenSubKey('Environment', $true).DeleteValue('')`)
  }
  // Without it everything goes, as it says.
  await install()
  expect(await uninstall()).toBe(true)
  await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
})

/** A file of the user put into the quarantine by the installed app. */
async function quarantined(dir: string): Promise<{ path: string; id: string; item: string }> {
  const folder = join(localData(), 'rs-test-kwarantanna')
  const path = join(folder, 'plik.txt')
  mkdirSync(folder, { recursive: true })
  writeFileSync(path, 'mój plik')
  const root = `${path.slice(0, 3)}$RegulatedSpace.Quarantine`
  expect(existsSync(root), 'na dysku maszyny jest już kwarantanna').toBe(false)
  const agent = Agent.at(join(dir, 'resources', 'helper', 'rs-agent.exe'))
  const { items } = (await agent.service('files.measure', { paths: [path] })) as unknown as { items: PutItem[] }
  await agent.close()
  const { record, seq, bytes, files, stamp } = items[0]!
  const { app, page } = await launch(dir)
  quarantine = root
  const r = await page.evaluate((i) => window.rs.bin.putMeasured([i], 'Test'), { path, record, seq, bytes, files, stamp } as PutItem)
  await app.close()
  expect(r).toMatchObject({ ok: true, value: [{ path, id: expect.any(String) }] })
  expect(existsSync(path)).toBe(false)
  const id = (r as { value: { id: string }[] }).value[0]!.id
  return { path, id, item: join(root, id, 'item') }
}

test('z plikami w kwarantannie: tryb cichy odinstalowuje program, a pomocnik i pliki zostają', async () => {
  const dir = await install()
  await withHelper(dir)
  const lying = await quarantined(dir)
  expect(await uninstall()).toBe(true)
  expect(installed()).toBeNull()
  expect(service()).not.toBeNull()
  expect(readFileSync(lying.item, 'utf8')).toBe('mój plik')

  // Installed again, the app gives the file back, and then the uninstaller has nothing to ask about.
  const again = await launch(await install())
  const r = await again.page.evaluate((id) => window.rs.bin.restore([id]), lying.id)
  await again.app.close()
  expect(r).toMatchObject({ ok: true, value: [{ path: lying.path }] })
  expect(readFileSync(lying.path, 'utf8')).toBe('mój plik')
  expect(existsSync(quarantine)).toBe(false)
  expect(await uninstallAsking('OK')).toHaveLength(1)
  expect(installed()).toBeNull()
  await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
})

test('z plikami w kwarantannie odinstalowanie pyta; „Nie” niczego nie rusza, „Tak” zostawia pomocnika i pliki', async () => {
  const dir = await install()
  await withHelper(dir)
  const lying = await quarantined(dir)
  const files = (): string[] => readdirSync(dir, { recursive: true }).map(String).sort()
  const before = files()

  const no = await uninstallAsking('OK', 'NIE')
  expect(no[1]).toEqual({ text: 'W kwarantannie leżą pliki. Bez programu nie da się ich przywrócić ani usunąć. Najpierw przywróć je albo usuń na ekranie „Kwarantanna”. Mimo to odinstalować program?', enter: 'NIE' })
  expect(installed()).toEqual({ dir, version: CURRENT })
  expect(files()).toEqual(before)
  expect(service()).not.toBeNull()
  expect(readFileSync(lying.item, 'utf8')).toBe('mój plik')

  const yes = await uninstallAsking('OK', 'TAK', 'OK')
  expect(yes[2]!.text).toContain(`w kwarantannie leżą pliki (dysk ${lying.path.slice(0, 2)})`)
  expect(yes[2]!.text).not.toContain('zgody')
  expect(installed()).toBeNull()
  expect(existsSync(join(dir, APP_EXE))).toBe(false)
  expect(service()).not.toBeNull()
  expect(readFileSync(lying.item, 'utf8')).toBe('mój plik')

  const again = await launch(await install())
  expect(await again.page.evaluate((id) => window.rs.bin.restore([id]), lying.id)).toMatchObject({ ok: true, value: [{ path: lying.path }] })
  await again.app.close()
  rmSync(join(localData(), 'rs-test-kwarantanna'), { recursive: true })
  expect(await uninstall()).toBe(true)
  await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
})
