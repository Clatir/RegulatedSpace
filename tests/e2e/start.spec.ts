import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { fakeRelease } from '../helpers/fakeRelease'
import { closeWindow, launch, launchSecondCopy, newUserData, test } from './app'

test('okno się otwiera, menu prowadzi po stronach, w konsoli nie ma błędów', async () => {
  const { app, page, errors } = await launch()
  await expect(page.getByTestId('nav-todo')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do zrobienia')

  // The start page leads to the disk: without a scan its first item begins one.
  await page.getByTestId('todo-item').first().click()
  await expect(page.getByTestId('page-disk')).toBeVisible()
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('settings-about')).toBeVisible()
  await expect(page.getByTestId('app-version')).toHaveText(/^\d+\.\d+\.\d+/)

  await page.keyboard.press('Control+1')
  await expect(page.getByTestId('page-todo')).toBeVisible()
  await page.keyboard.press('Control+2')
  await expect(page.getByTestId('page-disk')).toBeVisible()
  await page.keyboard.press('Control+Comma')
  await expect(page.getByTestId('page-settings')).toBeVisible()
  await page.getByTestId('nav-todo').focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('nav-disk')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('page-disk')).toBeVisible()

  // The window asks before it closes on a scan.
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('strona nie ma dostępu do Node i nie da się jej wyprowadzić gdzie indziej', async () => {
  const { app, page, errors } = await launch()
  expect(await page.evaluate(() => [typeof (window as { require?: unknown }).require, typeof (window as { process?: unknown }).process, Object.keys(window.rs)])).toEqual([
    'undefined',
    'undefined',
    ['app', 'settings', 'helper', 'updates', 'scan', 'slow', 'bin', 'doubles', 'clean', 'files', 'programs']
  ])
  const before = page.url()
  expect(await page.evaluate(() => window.open('https://example.invalid/') === null)).toBe(true)
  await page.evaluate(() => void (location.href = 'https://example.invalid/'))
  await page.waitForTimeout(500)
  expect(page.url()).toBe(before)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  // Chromium fetches dictionaries by itself, and the network is for updates only.
  expect(await app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled())).toBe(false)
  // A call with arguments of the wrong shape is refused by the main process.
  await expect(page.evaluate(() => window.rs.settings.set({ keep: 5 } as never))).rejects.toThrow('Nieprawidłowe polecenie.')
  expect(errors).toEqual([])
  await app.close()
})

test('ustawienia i lista „nie ruszać” zostają po ponownym starcie; usunięcie z listy można cofnąć', async () => {
  const userData = newUserData()
  mkdirSync(userData, { recursive: true })
  const keep = ['C:\\Users\\Test\\Wideo', 'D:\\Archiwum\\Zdjęcia rodzinne', 'D:\\Maszyny']
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ updates: { enabled: true }, keep }))

  const first = await launch({ userData })
  await first.page.keyboard.press('Control+Comma')
  const rows = first.page.getByTestId('keep-row')
  await expect(rows).toHaveCount(3)

  await rows.nth(1).getByRole('button').click()
  await expect(rows).toHaveCount(2)
  await expect(first.page.getByTestId('toast')).toContainText(keep[1]!)
  await first.page.getByTestId('toast-action').click()
  await expect(rows).toHaveText(keep.map((p) => new RegExp(p.replace(/\\/g, '\\\\'))))
  // The same with Ctrl+Z.
  await rows.nth(0).getByRole('button').click()
  await expect(rows).toHaveCount(2)
  await first.page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(3)
  await rows.nth(2).getByRole('button').click()
  await expect(rows).toHaveCount(2)

  const toggle = first.page.getByTestId('updates-enabled')
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(first.page.getByTestId('updates-state')).toContainText('nie łączy się z siecią')
  expect(first.errors).toEqual([])
  await closeWindow(first.app)

  const second = await launch({ userData })
  await second.page.keyboard.press('Control+Comma')
  await expect(second.page.getByTestId('updates-enabled')).toHaveAttribute('aria-checked', 'false')
  await expect(second.page.getByTestId('keep-row')).toHaveCount(2)
  expect(JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))).toMatchObject({ updates: { enabled: false }, keep: keep.slice(0, 2) })
  expect(second.errors).toEqual([])
  await second.app.close()
})

test('uszkodzony plik ustawień nie zatrzymuje startu i nie włącza sieci', async () => {
  const userData = newUserData()
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'settings.json'), '{ to nie jest JSON')
  const release = await fakeRelease('9.9.9')
  const { app, page, errors } = await launch({ userData, env: { RS_UPDATE_FEED: release.base } })
  await page.keyboard.press('Control+Comma')
  const network = page.getByTestId('updates-enabled')
  await expect(network).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('updates-lost')).toBeVisible()
  await expect(page.getByTestId('keep-damaged')).toBeVisible()
  expect(readFileSync(join(userData, 'settings.uszkodzone.json'), 'utf8')).toBe('{ to nie jest JSON')
  expect(release.hits).toEqual([])
  await network.click()
  await expect(network).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('updates-lost')).toHaveCount(0)
  await expect.poll(() => release.hits.length).toBeGreaterThan(0)
  expect(errors).toEqual([])
  await app.close()
  await release.close()
})

test('nowa wersja jest widoczna w menu, zanim ktoś zajrzy do ustawień', async () => {
  const release = await fakeRelease('9.9.9')
  const { app, page } = await launch({ env: { RS_UPDATE_FEED: release.base } })
  await expect(page.getByTestId('nav-settings').getByTestId('nav-update')).toContainText('9.9.9')
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('updates-state')).toHaveText('Jest nowsza wersja 9.9.9.')
  await app.close()
  await release.close()
})

test('strona, która padła, wczytuje się ponownie', async () => {
  // No agent: on Linux one started in the same moment can inherit the page's connection, and then nobody sees the page end.
  const { app, page } = await launch({ env: { RS_AGENT_PATH: '/brak/agenta.mjs' } })
  await page.getByTestId('nav-settings').click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.forcefullyCrashRenderer())
  // A question put to the page while it is dying is never answered, so each has its own limit.
  const back = () =>
    app.evaluate(({ BrowserWindow }) =>
      Promise.race([
        BrowserWindow.getAllWindows()[0]!
          .webContents.executeJavaScript(`document.querySelector('[data-testid="side-menu"]') !== null`)
          .catch(() => false),
        new Promise((done) => setTimeout(() => done(false), 1000))
      ])
    )
  await expect.poll(back, { timeout: 30_000 }).toBe(true)
  await app.close()
})

test('„Otwórz folder z logami” otwiera folder logów programu', async () => {
  const { app, page, userData, errors } = await launch()
  // Nothing really opens: the test records what would.
  await app.evaluate(({ shell }) => {
    shell.openPath = async (path: string) => {
      ;(globalThis as { opened?: string }).opened = path
      return ''
    }
  })
  await page.keyboard.press('Control+Comma')
  await page.getByTestId('open-logs').click()
  await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string }).opened)).toBe(join(userData, 'logs'))
  expect(existsSync(join(userData, 'logs', 'main.log'))).toBe(true)
  // What goes wrong in the window is written there too.
  await page.evaluate(() => console.error('próbny błąd okna'))
  await expect.poll(() => readFileSync(join(userData, 'logs', 'main.log'), 'utf8')).toContain('próbny błąd okna')
  errors.length = 0
  await app.close()
})

test('druga kopia pokazuje pierwsze okno i sama się kończy', async () => {
  const { app, page, userData } = await launch()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.minimize())
  await app.evaluate(({ app: electronApp }) => {
    electronApp.once('second-instance', () => ((globalThis as { second?: boolean }).second = true))
  })
  expect(await launchSecondCopy(userData)).toBe(0)
  await expect.poll(() => app.evaluate(() => (globalThis as { second?: boolean }).second)).toBe(true)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => [w.isVisible(), w.isMinimized()]))).toEqual([[true, false]])
  await expect(page.getByTestId('side-menu')).toBeVisible()
  await app.close()
})

test('zamknięcie okna kończy program, a następny start pamięta rozmiar i położenie', async () => {
  const userData = newUserData()
  const first = await launch({ userData })
  const bounds = { x: 40, y: 30, width: 1010, height: 690 }
  await first.app.evaluate(({ BrowserWindow }, b) => BrowserWindow.getAllWindows()[0]!.setBounds(b), bounds)
  await expect.poll(() => first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getBounds())).toEqual(bounds)
  expect(await closeWindow(first.app)).toBe(0)
  expect(readFileSync(join(userData, 'logs', 'main.log'), 'utf8')).toContain('koniec pracy')

  const second = await launch({ userData })
  expect(await second.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getBounds())).toEqual(bounds)
  await second.app.close()
})
