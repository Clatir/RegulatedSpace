// adapted from RD tests/update/update-paths.spec.ts @ 36452d6
/**
 * Windows CI: the installed app updates itself from version N to N+1 – its own code, the real installer, releases from a
 * server on this computer – and does not when the sum is wrong or the updates are switched off.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { fakeRelease, type FakeRelease } from '../helpers/fakeRelease'
import { APP_EXE, CURRENT, SETUP, dump, install, installed, launch, processEnd, processes, productionData, screen, service, sleep, stopAll, uninstall } from './util'

const NEXT = process.env.RS_UPDATE_TO_VERSION ?? ''
const NEXT_SETUP = join(resolve(process.env.RS_UPDATE_TO ?? 'release-next'), SETUP)

test.skip(process.platform !== 'win32' || !NEXT, 'tylko Windows w CI: potrzebna następna wersja w release-next (ci.yml)')
// Each test starts from a fresh installation: one failure does not skip the rest.
test.describe.configure({ mode: 'default' })

let github: FakeRelease
test.beforeAll(async () => {
  github = await fakeRelease(NEXT, readFileSync(NEXT_SETUP))
})
test.beforeEach(() => {
  github.fault = {}
  github.hits.length = 0
})
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    console.log(`zapytania: ${github.hits.map((h) => h.url).join(', ') || 'żadnych'}`)
    await dump(info.title)
  }
  await stopAll()
})
test.afterAll(async () => {
  await uninstall()
  await github?.close()
})

const feed = () => ({ RS_UPDATE_FEED: github.base })
const updates = () => join(productionData(), 'updates')

test('„Zainstaluj”: program się zamyka, instalator podmienia go i otwiera nową wersję', async () => {
  const dir = await install()
  const { app, page } = await launch(dir, feed())
  await page.evaluate(() => window.rs.settings.set({ keep: ['C:\\Dane\\Test'] }))
  expect(await page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'available', version: NEXT })
  // Nothing is fetched before the click.
  expect(github.hits.filter((h) => h.url.endsWith('.exe'))).toEqual([])
  expect(await page.evaluate(() => window.rs.updates.download())).toMatchObject({ state: 'ready', version: NEXT })
  expect(installed()?.version).toBe(CURRENT)

  const ended = processEnd(app, 60_000)
  await page.evaluate(() => window.rs.updates.install()).catch(() => undefined)
  await ended
  await sleep(2000)
  screen('instalator')
  await expect.poll(() => installed()?.version, { timeout: 300_000, intervals: [1000] }).toBe(NEXT)
  // Opened by the installer, not by the test.
  await expect.poll(() => processes().some((p) => p.toLowerCase().endsWith(join(dir, APP_EXE).toLowerCase())), { timeout: 120_000, intervals: [1000] }).toBe(true)
  await sleep(5000)
  screen('nowa-wersja')
  await stopAll()

  const next = await launch(dir, feed())
  expect(await next.page.evaluate(() => window.rs.app.info())).toMatchObject({ version: NEXT, installed: true })
  expect((await next.page.evaluate(() => window.rs.settings.get())).keep).toEqual(['C:\\Dane\\Test'])
  expect(await next.page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'current' })
  // The installer of the update is not kept on the disk.
  await expect.poll(() => existsSync(join(updates(), NEXT)), { timeout: 30_000 }).toBe(false)
  await next.app.close()
  expect(service()).toBeNull()
})

test('zła suma kontrolna: nic się nie instaluje, plik znika', async () => {
  github.fault = { wrongSum: true }
  const { app, page } = await launch(await install(), feed())
  const status = await page.evaluate(() => window.rs.updates.download())
  expect(status).toMatchObject({ state: 'failed', error: expect.stringContaining('inną sumę kontrolną') })
  expect(await page.evaluate(() => window.rs.updates.install())).toMatchObject({ ok: false })
  expect(readdirSync(join(updates(), NEXT))).toEqual([])
  await sleep(3000)
  expect(processes().length).toBeGreaterThan(0)
  expect(installed()?.version).toBe(CURRENT)
  await app.close()
})

test('aktualizacje wyłączone: program nie pyta serwera ani przy starcie, ani po kliknięciu', async () => {
  const dir = await install()
  const first = await launch(dir)
  await first.page.evaluate(() => window.rs.settings.set({ updates: { enabled: false } }))
  await first.app.close()
  const { app, page } = await launch(dir, feed())
  await sleep(5000)
  expect(await page.evaluate(() => window.rs.updates.check())).toMatchObject({ state: 'off' })
  expect(github.hits).toEqual([])
  // Switched on, the same copy does ask: the silence above was the switch.
  await page.evaluate(() => window.rs.settings.set({ updates: { enabled: true } }))
  await expect.poll(() => page.evaluate(() => window.rs.updates.check()), { timeout: 30_000 }).toMatchObject({ state: 'available', version: NEXT })
  expect(github.hits.length).toBeGreaterThan(0)
  await app.close()
})
