# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: update\update.spec.ts >> „Zainstaluj”: program się zamyka, instalator podmienia go i otwiera nową wersję
- Location: tests\update\update.spec.ts:42:1

# Error details

```
Error: expect(received).toBeNull()

Received: "Running"
```

# Test source

```ts
  1   | // adapted from RD tests/update/update-paths.spec.ts @ 36452d6
  2   | /**
  3   |  * Windows CI: the installed app updates itself from version N to N+1 – its own code, the real installer, releases from a
  4   |  * server on this computer – and does not when the sum is wrong or the updates are switched off.
  5   |  */
  6   | import { existsSync, readFileSync, readdirSync } from 'node:fs'
  7   | import { join, resolve } from 'node:path'
  8   | import { expect, test } from '@playwright/test'
  9   | import { fakeRelease, type FakeRelease } from '../helpers/fakeRelease'
  10  | import { APP_EXE, CURRENT, SETUP, dump, install, installed, launch, processEnd, processes, productionData, screen, service, sleep, stopAll, uninstall } from './util'
  11  | 
  12  | const NEXT = process.env.RS_UPDATE_TO_VERSION ?? ''
  13  | const NEXT_SETUP = join(resolve(process.env.RS_UPDATE_TO ?? 'release-next'), SETUP)
  14  | 
  15  | test.skip(process.platform !== 'win32' || !NEXT, 'tylko Windows w CI: potrzebna następna wersja w release-next (ci.yml)')
  16  | // Each test starts from a fresh installation: one failure does not skip the rest.
  17  | test.describe.configure({ mode: 'default' })
  18  | 
  19  | let github: FakeRelease
  20  | test.beforeAll(async () => {
  21  |   github = await fakeRelease(NEXT, readFileSync(NEXT_SETUP))
  22  | })
  23  | test.beforeEach(() => {
  24  |   github.fault = {}
  25  |   github.hits.length = 0
  26  | })
  27  | test.afterEach(async ({}, info) => {
  28  |   if (info.status !== info.expectedStatus) {
  29  |     console.log(`zapytania: ${github.hits.map((h) => h.url).join(', ') || 'żadnych'}`)
  30  |     await dump(info.title)
  31  |   }
  32  |   await stopAll()
  33  | })
  34  | test.afterAll(async () => {
  35  |   await uninstall()
  36  |   await github?.close()
  37  | })
  38  | 
  39  | const feed = () => ({ RS_UPDATE_FEED: github.base })
  40  | const updates = () => join(productionData(), 'updates')
  41  | 
  42  | test('„Zainstaluj”: program się zamyka, instalator podmienia go i otwiera nową wersję', async () => {
  43  |   const dir = await install()
  44  |   const { app, page } = await launch(dir, feed())
  45  |   await page.evaluate(() => window.rs.settings.set({ keep: ['C:\\Dane\\Test'] }))
  46  |   expect(await page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'available', version: NEXT })
  47  |   // Nothing is fetched before the click.
  48  |   expect(github.hits.filter((h) => h.url.endsWith('.exe'))).toEqual([])
  49  |   expect(await page.evaluate(() => window.rs.updates.download())).toMatchObject({ state: 'ready', version: NEXT })
  50  |   expect(installed()?.version).toBe(CURRENT)
  51  | 
  52  |   const ended = processEnd(app, 60_000)
  53  |   await page.evaluate(() => window.rs.updates.install()).catch(() => undefined)
  54  |   await ended
  55  |   await sleep(2000)
  56  |   screen('instalator')
  57  |   await expect.poll(() => installed()?.version, { timeout: 300_000, intervals: [1000] }).toBe(NEXT)
  58  |   // Opened by the installer, not by the test.
  59  |   await expect.poll(() => processes().some((p) => p.toLowerCase().endsWith(join(dir, APP_EXE).toLowerCase())), { timeout: 120_000, intervals: [1000] }).toBe(true)
  60  |   await sleep(5000)
  61  |   screen('nowa-wersja')
  62  |   await stopAll()
  63  | 
  64  |   const next = await launch(dir, feed())
  65  |   expect(await next.page.evaluate(() => window.rs.app.info())).toMatchObject({ version: NEXT, installed: true })
  66  |   expect((await next.page.evaluate(() => window.rs.settings.get())).keep).toEqual(['C:\\Dane\\Test'])
  67  |   expect(await next.page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'current' })
  68  |   // The installer of the update is not kept on the disk.
  69  |   await expect.poll(() => existsSync(join(updates(), NEXT)), { timeout: 30_000 }).toBe(false)
  70  |   await next.app.close()
> 71  |   expect(service()).toBeNull()
      |                     ^ Error: expect(received).toBeNull()
  72  | })
  73  | 
  74  | test('zła suma kontrolna: nic się nie instaluje, plik znika', async () => {
  75  |   github.fault = { wrongSum: true }
  76  |   const { app, page } = await launch(await install(), feed())
  77  |   const status = await page.evaluate(() => window.rs.updates.download())
  78  |   expect(status).toMatchObject({ state: 'failed', error: expect.stringContaining('inną sumę kontrolną') })
  79  |   expect(await page.evaluate(() => window.rs.updates.install())).toMatchObject({ ok: false })
  80  |   expect(readdirSync(join(updates(), NEXT))).toEqual([])
  81  |   await sleep(3000)
  82  |   expect(processes().length).toBeGreaterThan(0)
  83  |   expect(installed()?.version).toBe(CURRENT)
  84  |   await app.close()
  85  | })
  86  | 
  87  | test('aktualizacje wyłączone: program nie pyta serwera ani przy starcie, ani po kliknięciu', async () => {
  88  |   const dir = await install()
  89  |   const first = await launch(dir)
  90  |   await first.page.evaluate(() => window.rs.settings.set({ updates: { enabled: false } }))
  91  |   await first.app.close()
  92  |   const { app, page } = await launch(dir, feed())
  93  |   await sleep(5000)
  94  |   expect(await page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'off' })
  95  |   expect(github.hits).toEqual([])
  96  |   // Switched on, the same copy does ask: the silence above was the switch.
  97  |   await page.evaluate(() => window.rs.settings.set({ updates: { enabled: true } }))
  98  |   await expect.poll(() => page.evaluate(() => window.rs.updates.check()), { timeout: 30_000 }).toMatchObject({ state: 'available', version: NEXT })
  99  |   expect(github.hits.length).toBeGreaterThan(0)
  100 |   await app.close()
  101 | })
  102 | 
```