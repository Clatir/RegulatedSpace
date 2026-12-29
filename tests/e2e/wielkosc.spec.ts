/** The size of the interface (D52): its keys and its row in the settings, kept over a restart, and every page still usable at 200%. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { closeWindow, launch, test } from './app'

/** The content of the smallest window (`MIN_WINDOW`), and of the first one a person sees. */
const SMALLEST = { width: 944, height: 600 }
const USUAL = { width: 1280, height: 800 }

/** Taken by the window itself: Playwright's own picture cuts an enlarged page. */
const shot = async (app: ElectronApplication, name: string): Promise<void> => {
  if (!process.env.RS_SHOTS) return
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(`${process.env.RS_SHOTS}/${name}.png`, Buffer.from(png, 'base64'))
}

const resize = (app: ElectronApplication, size: { width: number; height: number }): Promise<void> =>
  app.evaluate(({ BrowserWindow }, s) => {
    const w = BrowserWindow.getAllWindows()[0]!
    // Here a window has no frame, so its content could not be as small as in Windows.
    w.setMinimumSize(1, 1)
    w.setContentSize(s.width, s.height)
  }, size)
const factor = (app: ElectronApplication): Promise<number> => app.evaluate(({ BrowserWindow }) => Math.round(BrowserWindow.getAllWindows()[0]!.webContents.getZoomFactor() * 1000) / 1000)

type Modifier = 'control' | 'alt' | 'shift'
/** As Windows sends a key. Playwright's own keys go straight to the page and never pass the main process. */
const press = (app: ElectronApplication, keyCode: string, modifiers: Modifier[] = ['control']): Promise<void> =>
  app.evaluate(({ BrowserWindow }, k) => {
    const c = BrowserWindow.getAllWindows()[0]!.webContents
    for (const type of ['rawKeyDown', 'keyUp'] as const) c.sendInputEvent({ type, ...k })
  }, { keyCode, modifiers })

/** A computer with something on every page. */
function computer(): Record<string, string> {
  const sample = sampleScan({ now: Date.now(), browser: true })
  const file = join(mkdtempSync(join(tmpdir(), 'rs-wielkosc-')), 'c.rss')
  writeFileSync(file, sample.bytes)
  return { RS_FAKE_SCAN: file, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]), RS_FAKE_PROGRAMS: '1', RS_FAKE_QUARANTINE: '1', RS_FAKE_MANY: '1', USERPROFILE: 'C:\\Users\\Test', LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }
}

async function scanned(page: Page): Promise<void> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
}

/** What a person at this page cannot press, not even after scrolling to it, and what makes the page wider than the window. */
const outOfReach = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) out.push(`strona szersza o ${document.documentElement.scrollWidth - innerWidth} px`)
    const dialog = document.querySelector('[role="dialog"]')
    for (const el of (dialog ?? document).querySelectorAll<HTMLElement>('button, input, select, [role="grid"], [role="treegrid"], [role="application"]')) {
      if (el.closest('[data-testid="toast"]') || !el.getClientRects().length) continue
      const list = el.matches('[role]:not(button):not(input)')
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const r = el.getBoundingClientRect()
      const name = `${el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent}: ${Math.round(r.left)}–${Math.round(r.right)} × ${Math.round(r.top)}–${Math.round(r.bottom)}`
      if (r.left < -1 || r.right > innerWidth + 1) out.push(name)
      else if (list) {
        // Room for its header and two rows at least.
        const seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)
        if (seen < 90) out.push(`za niska: ${name}`)
      } else {
        const at = document.elementsFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).find((x) => !x.closest('[data-testid="toast"]'))
        if (!at || !(el.contains(at) || at.contains(el) || at.closest('label')?.contains(el))) out.push(`zasłonięte: ${name}`)
      }
    }
    for (const s of document.querySelectorAll('*')) if (s.scrollTop && !s.matches('[role="grid"], [role="treegrid"]')) s.scrollTop = 0
    return out
  })

/** Every page with its tabs and views; `look` gets each once it is drawn. */
async function everywhere(page: Page, look: (name: string) => Promise<void>): Promise<void> {
  const quiet = async (name: string): Promise<void> => {
    await page.waitForTimeout(350)
    await look(name)
  }
  const pages = await page.getByTestId('side-menu').getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('data-testid')!).filter((id) => id?.startsWith('nav-')))
  expect(pages.length).toBeGreaterThanOrEqual(8)
  for (const id of pages) {
    await page.getByTestId(id).click()
    const tabs = page.getByTestId({ 'nav-slow': 'slow-tabs', 'nav-quarantine': 'bin-tabs', 'nav-disk': 'views' }[id] ?? 'nie ma takich')
    const count = (await tabs.count()) ? await tabs.getByRole('radio').count() : 0
    if (!count) {
      if (id === 'nav-programs') await page.getByTestId('table-row').first().click()
      await quiet(id.slice(4))
    }
    for (let i = 0; i < count; i++) {
      await tabs.getByRole('radio').nth(i).click()
      const row = page.locator('[data-testid="table-row"]').first()
      if (await row.isVisible().catch(() => false)) await row.click()
      await quiet(`${id.slice(4)}-${i + 1}`)
    }
  }
}

for (const [name, size] of [['najmniejsze', SMALLEST], ['zwykłe', USUAL]] as const)
  test(`okno ${name}: na każdym ekranie wszystko da się nacisnąć przy każdej wielkości`, async () => {
    test.setTimeout(300_000)
    const { app, page } = await launch({ env: computer() })
    await resize(app, size)
    await scanned(page)
    for (const [percent, presses] of [[80, '--'], [125, '0=='], [150, '='], [200, '==']] as const) {
      for (const key of presses) await press(app, key)
      await expect.poll(() => factor(app)).toBe(percent / 100)
      await everywhere(page, async (where) => {
        await shot(app, `${name === 'zwykłe' ? 'z' : 'n'}-${percent}-${where}`)
        expect.soft(await outOfReach(page), `${percent}% ${where}`).toEqual([])
      })
    }
    await app.close()
  })

const ratio = (page: Page): Promise<number> => page.evaluate(() => Math.round(devicePixelRatio * 1000) / 1000)

test('klawisze zmieniają wielkość z każdego pola, AltGr pisze, a kółko z Ctrl nic nie robi', async () => {
  const { app, page } = await launch({ env: { RS_FAKE_PROGRAMS: '1' } })
  await page.getByTestId('nav-programs').click()
  const field = page.getByTestId('programs-search')
  await field.fill('gra')
  await field.focus()
  await press(app, '=')
  await expect.poll(() => ratio(page)).toBe(1.1)
  await expect(page.getByTestId('toast')).toHaveText(/Wielkość interfejsu: 110%\./)
  await press(app, 'Plus', ['control', 'shift'])
  await expect.poll(() => ratio(page)).toBe(1.25)
  // One message for a few presses, and the field has what was typed in it and nothing more.
  await expect(page.getByTestId('toast')).toHaveCount(1)
  await expect(page.getByTestId('toast')).toContainText('125%')
  await expect(field).toHaveValue('gra')
  await expect(field).toBeFocused()

  // AltGr is Ctrl+Alt: the size stays as it is.
  for (const key of ['=', '-', '0']) await press(app, key, ['control', 'alt'])
  await field.hover()
  await app.evaluate(({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows()[0]!.webContents
    for (const deltaY of [120, 120, -120]) c.sendInputEvent({ type: 'mouseWheel', x: 300, y: 200, deltaX: 0, deltaY, canScroll: true, modifiers: ['control'] })
  })
  await page.waitForTimeout(400)
  expect(await ratio(page)).toBe(1.25)

  await press(app, '-')
  await expect.poll(() => ratio(page)).toBe(1.1)
  await press(app, '0')
  await expect.poll(() => ratio(page)).toBe(1)
  // The ends of the scale hold.
  for (let i = 0; i < 9; i++) await press(app, '-')
  await expect.poll(() => ratio(page)).toBe(0.8)
  await page.waitForTimeout(300)
  expect(await ratio(page)).toBe(0.8)
  await app.close()
})

test('Ustawienia mają tę samą wielkość co klawisze, a po ponownym otwarciu okno od razu jest w niej', async () => {
  const { app, page, userData } = await launch()
  await page.getByTestId('nav-settings').click()
  const value = page.getByTestId('zoom-value')
  await expect(value).toHaveText('100%')
  await press(app, '=')
  await expect(value).toHaveText('110%')
  // The number is in sight here, so no message says it once more.
  await expect(page.getByTestId('toast')).toHaveCount(0)
  await page.getByTestId('zoom-in').click()
  await expect(value).toHaveText('125%')
  await page.getByTestId('zoom-in').click()
  await page.getByTestId('zoom-out').click()
  await page.getByTestId('zoom-in').click()
  await expect(value).toHaveText('150%')
  await expect.poll(() => ratio(page)).toBe(1.5)
  await page.getByTestId('settings-zoom').scrollIntoViewIfNeeded()
  await shot(app, 'ustawienia-150')
  // The page loaded anew keeps it.
  await page.reload()
  await expect.poll(() => ratio(page)).toBe(1.5)
  await closeWindow(app)

  const again = await launch({ userData })
  // Asked at once and without waiting for a change: the page is loaded in this size.
  expect(await ratio(again.page)).toBe(1.5)
  await again.page.getByTestId('nav-settings').click()
  await again.page.getByTestId('zoom-reset').click()
  await expect(again.page.getByTestId('zoom-value')).toHaveText('100%')
  await expect.poll(() => ratio(again.page)).toBe(1)
  await again.app.close()
})

test('mapa jest ostra i przyjmuje kliknięcie w dobrym miejscu przy każdej wielkości', async () => {
  test.setTimeout(120_000)
  const { app, page } = await launch({ env: computer() })
  await resize(app, USUAL)
  await scanned(page)
  await page.getByTestId('views').getByRole('radio', { name: 'Mapa' }).click()
  const canvas = page.getByTestId('map-canvas')
  await expect(canvas).not.toHaveAttribute('data-tiles', '0')
  // 80% to 200%, with the map open all the time.
  await press(app, '-')
  await press(app, '-')
  for (const percent of [80, 90, 100, 110, 125, 150, 175, 200]) {
    if (percent > 80) await press(app, '=')
    await expect.poll(() => ratio(page), { message: `${percent}%` }).toBe(percent / 100)
    const sharp = (): Promise<number> => canvas.evaluate((c: HTMLCanvasElement) => Math.max(Math.abs(c.width - c.clientWidth * devicePixelRatio), Math.abs(c.height - c.clientHeight * devicePixelRatio)))
    await expect.poll(sharp, { message: `ostrość przy ${percent}%` }).toBeLessThanOrEqual(1.5)
    await page.waitForTimeout(250)
    await canvas.evaluate((c) => c.scrollIntoView({ block: 'end' }))
    const target = await page.evaluate(async () => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="map-canvas"]')!
      const id = Number(document.querySelector<HTMLSelectElement>('[data-testid="scan-history"]')!.value) || document.querySelector<HTMLSelectElement>('[data-testid="scan-history"]')!.value
      const r = c.getBoundingClientRect()
      const rs = (globalThis as unknown as { rs: { scan: { map(id: unknown, node: number, w: number, h: number): Promise<{ id: number; dir: boolean; path: string; x: number; y: number; w: number; h: number }[]> } } }).rs
      const tiles = (await rs.scan.map(id, 0, c.clientWidth, c.clientHeight)).filter((t) => t.id > 0 && !t.dir && t.w > 24 && t.h > 14)
        // A message can lie over a corner of the map.
        .filter((t) => document.elementFromPoint(r.left + t.x + t.w / 2, r.top + t.y + t.h / 2) === c)
      const t = tiles.sort((a, b) => b.x + b.y - (a.x + a.y))[0]!
      return { path: t.path, x: r.left + t.x + t.w / 2, y: r.top + t.y + t.h / 2 }
    })
    // Where the mouse is on the window itself, not where the page thinks it is.
    await app.evaluate(({ BrowserWindow }, p) => {
      const c = BrowserWindow.getAllWindows()[0]!.webContents
      c.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y })
      for (const type of ['mouseDown', 'mouseUp'] as const) c.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1 })
    }, { x: Math.round((target.x * percent) / 100), y: Math.round((target.y * percent) / 100) })
    await expect(page.getByTestId('detail-path'), `${percent}%`).toContainText(target.path.split('\\').at(-1)!)
    if (percent === 125 || percent === 200) await shot(app, `mapa-${percent}`)
  }
  await app.close()
})

test('okna z pytaniami mieszczą się przy 200% w najmniejszym oknie, z przyciskami na widoku', async () => {
  test.setTimeout(240_000)
  const { app, page } = await launch({ env: computer() })
  await resize(app, SMALLEST)
  await scanned(page)
  for (let i = 0; i < 5; i++) await press(app, '=')
  await expect.poll(() => factor(app)).toBe(2)
  const seen: string[] = []
  await everywhere(page, async (where) => {
    if (where === 'programs') for (const box of (await page.getByTestId('program-tick').all()).slice(0, 5)) if (await box.isEnabled()) await box.click()
    if (where === 'clean') await page.locator('main input[type=checkbox]:enabled').nth(1).check()
    // By the custom of this program a button with „…” asks first. The one that saves a list opens a window of Windows.
    const names = await page.locator('main button:enabled').evaluateAll((all) => all.map((b) => b.textContent!.trim()).filter((t) => (t.endsWith('…') && t.length > 1 && !t.startsWith('Zapisz')) || t === 'Skąd te liczby'))
    for (const name of new Set(names)) {
      await page.locator('main').getByRole('button', { name, exact: true }).first().click()
      const dialog = page.getByRole('dialog')
      if (!(await dialog.first().waitFor({ timeout: 1500 }).then(() => true, () => false))) continue
      await page.waitForTimeout(200)
      const title = await dialog.first().getByRole('heading').first().innerText()
      if (!seen.includes(title)) {
        seen.push(title)
        await shot(app, `okno-${seen.length}`)
        const low = await dialog.first().evaluate((d) => {
          const r = d.getBoundingClientRect()
          return r.top < 0 || r.bottom > innerHeight ? `${Math.round(r.top)}–${Math.round(r.bottom)} z ${innerHeight}` : ''
        })
        expect.soft(low, `${where}: ${title}`).toBe('')
        expect.soft(await outOfReach(page), `${where}: ${title}`).toEqual([])
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
  })
  for (const one of ['Skąd te liczby', 'Usunąć ten skan', 'Usunąć „', 'Odinstalować „', 'Odinstalować po kolei', 'Opróżnić']) expect(seen.join(' | ')).toContain(one)
  if (process.env.RS_SHOTS) console.log(seen.join(' | '))
  await app.close()
})

test('przy 200% „Na żywo” z danymi się mieści, wykres nagrania pokazuje miejsce pod myszą, a wiersz ustawień jest czytelny', async () => {
  test.setTimeout(120_000)
  const { app, page } = await launch({ env: computer() })
  await resize(app, SMALLEST)
  for (let i = 0; i < 5; i++) await press(app, '=')
  await expect.poll(() => factor(app)).toBe(2)
  await page.getByTestId('nav-slow').click()
  const tab = (name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).click()
  await tab('Na żywo')
  await page.getByTestId('live-table').getByTestId('table-row').first().click({ timeout: 30_000 })
  await shot(app, 'dane-na-zywo')
  expect(await outOfReach(page)).toEqual([])

  await tab('Nagrywanie')
  await page.getByTestId('record-toggle').click()
  await expect(page.getByTestId('record-state')).toContainText('Nagrywa od')
  await page.getByTestId('record-mark').click()
  const chart = page.getByTestId('recording-chart')
  await expect(chart.locator('[data-line]')).not.toHaveCount(0)
  expect(await outOfReach(page)).toEqual([])
  // The name of a line and its scale, on one level, do not run into each other.
  const over = await chart.evaluate((c) => {
    const all = Array.from(c.querySelectorAll('g')).map((g) => Array.from(g.querySelectorAll('text')).map((t) => t.getBoundingClientRect()))
    return all.filter(([name, scale]) => name!.right > scale!.left).length
  })
  expect.soft(over, 'napisy wykresu na sobie').toBe(0)
  // A window that records asks before it closes.
  await page.getByTestId('record-toggle').click()
  await chart.evaluate((c) => c.scrollIntoView({ block: 'start' }))
  const r = await chart.evaluate((c) => {
    const b = c.getBoundingClientRect()
    return { left: b.left, width: b.width, right: b.right, y: Math.max(b.top, 60) + 20 }
  })
  expect(r.right).toBeLessThanOrEqual(472)
  await app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type: 'mouseMove', ...p }), { x: Math.round((r.left + r.width * 0.3) * 2), y: Math.round(r.y * 2) })
  await expect(page.getByTestId('recording-tip')).toBeVisible()
  const line = Number(await chart.locator('svg > line').last().getAttribute('x1'))
  expect(Math.abs(line - r.width * 0.3)).toBeLessThan(12)
  await shot(app, 'dane-nagranie')

  await page.getByTestId('nav-settings').click()
  const row = page.getByTestId('settings-zoom')
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot(app, 'dane-ustawienia')
  // The name in one line: not squeezed to a word a line by the buttons beside it.
  expect((await row.getByText('Wielkość interfejsu', { exact: true }).evaluate((e) => e.getClientRects()[0]!.height))).toBeLessThan(24)
  await app.close()
})

test('kolejka przy otwartej bibliotece i jej wynik mieszczą się przy 200% w najmniejszym oknie', async () => {
  const { app, page } = await launch({ env: { ...computer(), RS_FAKE_UNINSTALL: 'stays' } })
  await resize(app, SMALLEST)
  await page.getByTestId('nav-programs').click()
  for (const name of ['Gwiezdny Szlak', 'Pakiet Biurowy']) await page.getByTestId('table-row').filter({ hasText: name }).getByTestId('program-tick').click()
  for (let i = 0; i < 5; i++) await press(app, '=')
  await expect.poll(() => factor(app)).toBe(2)
  await page.getByTestId('programs-queue').click()
  await page.getByTestId('queue-confirm').click()
  // On view without scrolling, wherever the list was left.
  await expect(page.getByTestId('queue-next')).toBeInViewport({ ratio: 1 })
  await shot(app, 'kolejka-200-biblioteka')
  // The look below scrolls to each button, and a list that was left lower hides its rows under its header.
  await page.getByTestId('programs-table').evaluate((t) => (t.scrollTop = 0))
  expect.soft(await outOfReach(page)).toEqual([])
  await page.getByTestId('queue-next').click()
  await expect(page.getByTestId('finished-dialog')).toBeVisible()
  await page.waitForTimeout(200)
  await shot(app, 'kolejka-200-wynik')
  expect.soft(await outOfReach(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('queue-last')).toBeVisible()
  await shot(app, 'kolejka-200-ostatni')
  await page.getByTestId('programs-table').evaluate((t) => (t.scrollTop = 0))
  expect.soft(await outOfReach(page)).toEqual([])
  await app.close()
})
