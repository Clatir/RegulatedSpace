# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: update\install.spec.ts >> odinstalowanie programu usuwa też usługę pomocnika i jej folder w Program Files
- Location: tests\update\install.spec.ts:99:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1   | // adapted from RD tests/update/install.spec.ts @ 36452d6
  2   | /**
  3   |  * Windows CI: the installer on a clean machine. What it puts there, who the installed app says it is, what the
  4   |  * uninstaller leaves – and the service of the helper, which goes with the app but never at an update.
  5   |  */
  6   | import { spawnSync } from 'node:child_process'
  7   | import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs'
  8   | import { join } from 'node:path'
  9   | import { expect, test } from '@playwright/test'
  10  | import { APP_EXE, CURRENT, FROM, PRODUCT, SERVICE, dump, install, installed, launch, localData, powershell, processes, productionData, result, service, stopAll, uninstall } from './util'
  11  | 
  12  | test.skip(process.platform !== 'win32' || !existsSync(FROM), 'tylko Windows w CI: potrzebny release/RegulatedSpace-Setup.exe')
  13  | test.describe.configure({ mode: 'serial' })
  14  | 
  15  | const helperFolder = () => join(powershell('[Environment]::GetFolderPath("ProgramFiles")'), PRODUCT)
  16  | 
  17  | test.afterEach(async ({}, info) => {
  18  |   if (info.status !== info.expectedStatus) await dump(info.title)
  19  |   await stopAll()
  20  | })
  21  | test.afterAll(async () => {
  22  |   // A service left by a failed test must not reach the next job's steps.
  23  |   if (service()) spawnSync('sc.exe', ['delete', SERVICE], { stdio: 'ignore' })
  24  |   await uninstall()
  25  | })
  26  | 
  27  | test('instalacja cicha: pliki, jeden skrót w menu Start, bez drugiej kopii instalatora', async () => {
  28  |   const dir = await install()
  29  |   for (const f of ['rs-installed', 'app.asar', 'helper/rs-agent.exe', 'helper/rs-setup.exe']) expect(existsSync(join(dir, 'resources', f)), f).toBe(true)
  30  |   // For this user only, never in Program Files.
  31  |   expect(dir.toLowerCase().startsWith(localData().toLowerCase())).toBe(true)
  32  |   expect(readdirSync(powershell("[Environment]::GetFolderPath('Programs')")).filter((n) => /Regulated/i.test(n))).toEqual([`${PRODUCT}.lnk`])
  33  |   expect(readdirSync(powershell("[Environment]::GetFolderPath('Desktop')")).filter((n) => /Regulated/i.test(n))).toEqual([`${PRODUCT}.lnk`])
  34  |   expect(readdirSync(localData()).filter((n) => /regulated-?space/i.test(n))).toEqual([])
  35  |   // The installer starts nothing by itself in the silent mode, and leaves the service alone.
  36  |   expect(processes()).toEqual([])
  37  |   expect(service()).toBeNull()
  38  | })
  39  | 
  40  | test('zainstalowany program to tożsamość produkcyjna', async () => {
  41  |   const { app, page } = await launch(installed()!.dir)
  42  |   const own = await app.evaluate(({ app: a }) => ({ name: a.getName(), userData: a.getPath('userData') }))
  43  |   const info = await page.evaluate(() => window.rs.app.info())
  44  |   await page.screenshot({ path: result('okno.png') })
  45  |   await app.close()
  46  |   expect(own).toEqual({ name: PRODUCT, userData: productionData() })
  47  |   expect(info).toMatchObject({ version: CURRENT, name: PRODUCT, installed: true })
  48  | })
  49  | 
  50  | test('ta sama kopia bez znacznika instalatora: tożsamość deweloperska, a z RS_USER_DATA testowa', async () => {
  51  |   const dir = installed()!.dir
  52  |   const marker = join(dir, 'resources', 'rs-installed')
  53  |   renameSync(marker, `${marker}.obok`)
  54  |   try {
  55  |     const dev = await launch(dir)
  56  |     expect(await dev.app.evaluate(({ app: a }) => a.getName())).toBe(`${PRODUCT} Dev`)
  57  |     await dev.app.close()
  58  |     const folder = join(process.env.RUNNER_TEMP ?? process.env.TEMP!, 'rs-test-dane')
  59  |     const own = await launch(dir, { RS_USER_DATA: folder })
  60  |     expect(await own.app.evaluate(({ app: a }) => ({ name: a.getName(), userData: a.getPath('userData') }))).toEqual({ name: `${PRODUCT} Test`, userData: folder })
  61  |     await own.app.close()
  62  |   } finally {
  63  |     renameSync(`${marker}.obok`, marker)
  64  |   }
  65  | })
  66  | 
  67  | test('instalator uruchomiony przy działającym programie zamyka go i kończy pracę', async () => {
  68  |   const dir = installed()!.dir
  69  |   await launch(dir)
  70  |   expect(processes().length).toBeGreaterThan(0)
  71  |   const r = spawnSync(FROM, ['/S'], { stdio: 'ignore', timeout: 300_000 })
  72  |   expect(r.status).toBe(0)
  73  |   await expect.poll(processes, { timeout: 30_000 }).toEqual([])
  74  |   expect(existsSync(join(dir, APP_EXE))).toBe(true)
  75  |   expect(existsSync(join(dir, 'resources', 'rs-installed'))).toBe(true)
  76  | })
  77  | 
  78  | test('odinstalowanie: nie zostaje program, skróty ani wpis; ustawienia zostają', async () => {
  79  |   const dir = installed()!.dir
  80  |   mkdirSync(join(productionData(), 'updates', '9.9.9'), { recursive: true })
  81  |   expect(await uninstall()).toBe(true)
  82  |   expect(installed()).toBeNull()
  83  |   expect(existsSync(dir)).toBe(false)
  84  |   for (const place of ['Programs', 'Desktop']) expect(readdirSync(powershell(`[Environment]::GetFolderPath('${place}')`)).filter((n) => /Regulated/i.test(n))).toEqual([])
  85  |   expect(existsSync(productionData())).toBe(true)
  86  |   expect(existsSync(join(productionData(), 'updates', '9.9.9'))).toBe(false)
  87  | })
  88  | 
  89  | /** The service put in by the app itself, as the user would: its button asks Windows for consent (the CI agrees by itself). */
  90  | async function withHelper(dir: string): Promise<void> {
  91  |   const { app, page } = await launch(dir)
  92  |   const r = await page.evaluate(() => window.rs.helper.install())
  93  |   await app.close()
  94  |   expect(r).toMatchObject({ ok: true })
  95  |   expect(service()).not.toBeNull()
> 96  |   expect(existsSync(join(helperFolder(), 'rs-setup.exe'))).toBe(true)
      |                                                            ^ Error: expect(received).toBe(expected) // Object.is equality
  97  | }
  98  | 
  99  | test('odinstalowanie programu usuwa też usługę pomocnika i jej folder w Program Files', async () => {
  100 |   await withHelper(await install())
  101 |   // An installation over it (an update does the same) leaves the service.
  102 |   expect(spawnSync(FROM, ['/S'], { stdio: 'ignore', timeout: 300_000 }).status).toBe(0)
  103 |   expect(service()).not.toBeNull()
  104 |   expect(await uninstall()).toBe(true)
  105 |   await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
  106 |   await expect.poll(() => existsSync(helperFolder()), { timeout: 30_000 }).toBe(false)
  107 | })
  108 | 
  109 | test('gdy usługi nie da się usunąć, program i tak się odinstalowuje', async () => {
  110 |   await withHelper(await install())
  111 |   // As after a refused consent: the setup of the service never runs.
  112 |   const setup = join(helperFolder(), 'rs-setup.exe')
  113 |   renameSync(setup, `${setup}.obok`)
  114 |   try {
  115 |     expect(await uninstall()).toBe(true)
  116 |     expect(installed()).toBeNull()
  117 |     expect(service()).not.toBeNull()
  118 |   } finally {
  119 |     renameSync(`${setup}.obok`, setup)
  120 |     spawnSync(setup, ['remove'], { stdio: 'ignore', timeout: 120_000 })
  121 |   }
  122 |   await expect.poll(() => service(), { timeout: 30_000 }).toBeNull()
  123 | })
  124 | 
```