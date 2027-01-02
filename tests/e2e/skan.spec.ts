/**
 * The disk page and „Do zrobienia” against the stand-in agent: a scan from the click to its result and everything that
 * can go wrong on the way. The scanned disk is the made-up one of tests/helpers/sampleScan.ts.
 */
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { formatDate, formatDateTime, formatExactBytes, formatSize } from '../../src/shared/format'
import { buildScan } from '../helpers/rsscan'
import { otherVolumes, sampleScan, type SampleOptions } from '../helpers/sampleScan'
import { closeWindow, launch, test } from './app'

/** The stand-in agent gives back whatever lies in `file` when a scan ends. */
function disk(options: Omit<SampleOptions, 'now'> = {}) {
  const now = Date.now()
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-scan-')), 'scan.rss')
  const sample = sampleScan({ now, ...options })
  writeFileSync(file, sample.bytes)
  return {
    volume: sample.volume,
    finishedAt: sample.finishedAt,
    env: { RS_FAKE_SCAN: file, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]) },
    /** From now on a scan finds the same disk nine days later. */
    later: () => writeFileSync(file, sampleScan({ now, newer: true }).bytes)
  }
}

const row = (table: Locator, name: string): Locator => table.getByTestId('table-row').filter({ has: table.page().getByTestId('row-name').getByText(name, { exact: true }) })
const sizeIn = (table: Locator, name: string): Promise<string> => row(table, name).getByTestId('row-size').innerText()
const view = (page: Page, name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).click()
const toasts = (page: Page): Locator => page.getByTestId('toast')

async function open(table: Locator, ...folders: string[]): Promise<void> {
  for (const name of folders) await row(table, name).getByTestId('tree-toggle').click()
}

async function scan(page: Page, scans = 1): Promise<void> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(scans, { timeout: 30_000 })
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
}

test('skan od kliknięcia do wyniku, a ta sama rzecz ma tę samą liczbę w czterech widokach', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SILENT: JSON.stringify([{ path: 'E:\\', detail: 'Dysk nie odpowiada albo jest zablokowany.' }]) } })
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('disk-C')).toContainText('Jeszcze nie skanowany')
  await expect(page.getByTestId('disk-silent')).toHaveText('E:\\ – nie da się teraz zeskanować. Dysk nie odpowiada albo jest zablokowany.')
  await expect(page.getByTestId('disk-N')).toContainText('Widać tylko to, do czego masz dostęp.')
  await scan(page)

  await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny')
  await expect(page.getByTestId('sum-windows')).toHaveText(formatSize(d.volume.usedBytes))
  await expect(page.getByTestId('scan-counts')).toContainText('plików w')
  await expect(page.getByTestId('sum-windows')).toHaveAttribute('title', formatExactBytes(d.volume.usedBytes))
  await page.getByTestId('held-open').click()
  await expect(page.getByTestId('held-dialog')).toContainText('Tu tylko do obejrzenia')
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/trzyma-windows.png` })
  await page.getByRole('button', { name: 'Pokaż w folderach: Pamięć zapasowa', exact: true }).click()
  await expect(page.getByTestId('detail-path')).toHaveText('C:\\pagefile.sys')
  await page.getByTestId('terms-open').click()
  await expect(page.getByTestId('terms-dialog')).toContainText('Niewyjaśnione')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('disk-C')).toContainText('Ostatni skan:')

  // Folders: from the largest, the rows that are not files below them.
  const folders = page.getByTestId('folders-table')
  await expect(folders.getByTestId('table-row').first()).toContainText('Users')
  await open(folders, 'Users', 'Test')
  const videos = await sizeIn(folders, 'Videos')
  await open(folders, 'Videos')
  const film = await sizeIn(folders, 'Wakacje nad morzem.mp4')
  expect(film).toBe(formatSize(14.2 * 1024 ** 3))

  // The keyboard: ← closes and goes up, → opens, Enter opens and closes a folder.
  await row(folders, 'Videos').click()
  await page.keyboard.press('ArrowLeft')
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos\\Nagrania')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')
  await page.keyboard.press('Enter')
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveCount(0)

  // The largest files.
  await view(page, 'Największe pliki')
  const largest = page.getByTestId('largest-table')
  expect(await sizeIn(largest, 'Wakacje nad morzem.mp4')).toBe(film)
  await expect(row(largest, 'Wakacje nad morzem.mp4')).toContainText('C:\\Users\\Test\\Videos')
  // Windows does not write down openings on this made-up computer: no column for them.
  await expect(largest.getByRole('columnheader', { name: 'Otwarty' })).toHaveCount(0)

  // Kinds: the whole folder of films is one of the largest places, and the rows add up to the files of the disk.
  await view(page, 'Rodzaje')
  const kinds = page.getByTestId('kinds-table')
  await row(kinds, 'Filmy i nagrania').click()
  await page.keyboard.press('ArrowRight')
  expect(await sizeIn(kinds, 'C:\\Users\\Test\\Videos')).toBe(videos)
  await expect(page.getByTestId('kinds-total')).toHaveText(`Razem pliki na dysku: ${await page.getByTestId('sum-files').innerText()}`)

  // A type of file inside the kind leads to all its files, with the same number.
  const movs = await sizeIn(kinds, 'Pliki .mov')
  await row(kinds, 'Pliki .mov').dblclick()
  await expect(page.getByTestId('search-text')).toHaveValue('*.mov')
  await expect(page.getByTestId('search-sum')).toContainText(`razem na dysku ${movs}`)
  await view(page, 'Rodzaje')

  // The map: the chosen place is shown on it, and Enter goes into it.
  await row(kinds, 'C:\\Users\\Test\\Videos').click({ button: 'right' })
  await page.getByTestId('menu-map').click()
  await expect(page.getByTestId('map-canvas')).not.toHaveAttribute('data-tiles', '0')
  await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Test', exact: true })).toHaveAttribute('aria-current', 'location')
  await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')
  await expect(page.getByTestId('detail-facts')).toContainText(`na dysku ${videos}`)
  await expect(page.getByTestId('detail-facts')).not.toContainText('rozmiar')
  await expect(page.getByTestId('map-legend')).toContainText('Filmy, nagrania, muzyka')
  await page.getByTestId('map').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Videos', exact: true })).toHaveAttribute('aria-current', 'location')
  await expect(page.getByTestId('map-trail')).toContainText(videos)
  // The arrows choose a tile, Backspace goes back up.
  await expect(page.getByTestId('map-canvas')).not.toHaveAttribute('data-tiles', '0')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('detail-path')).toContainText('C:\\Users\\Test\\Videos\\')
  await page.keyboard.press('Backspace')
  await expect(page.getByTestId('detail-path')).toHaveText('C:\\Users\\Test\\Videos')

  // The pointer: a tip with the path, a click chooses, a double click goes deeper.
  const canvas = page.getByTestId('map-canvas')
  await expect(canvas).not.toHaveAttribute('data-tiles', '0')
  await canvas.hover({ position: { x: 30, y: 60 } })
  await expect(page.getByTestId('map-tip')).toContainText('C:\\Users\\Test\\')
  await canvas.dblclick({ position: { x: 30, y: 60 } })
  await expect(page.getByTestId('map-up')).toBeEnabled()
  await expect(page.getByTestId('map-trail').getByRole('button', { name: 'Nagrania', exact: true })).toHaveAttribute('aria-current', 'location')

  // The view and the place stay over a change of page.
  const where = await page.getByTestId('map-trail').innerText()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('map-trail')).toHaveText(where.replace(/\n+/g, ''), { useInnerText: false })

  // Back to the folders: the chosen place is opened there and brought into view.
  await view(page, 'Największe pliki')
  await row(largest, 'Wakacje nad morzem.mp4').click({ button: 'right' })
  await page.getByTestId('menu-folders').click()
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toHaveAttribute('aria-selected', 'true')
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toBeInViewport()
  expect(await sizeIn(folders, 'Wakacje nad morzem.mp4')).toBe(film)

  expect(errors).toEqual([])
  await app.close()
})

test('folder z tysiącami pozycji dociąga kolejne strony; pliki z wieloma nazwami, kopiowanie i otwieranie', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: d.env })
  await scan(page)
  const folders = page.getByTestId('folders-table')
  await open(folders, 'Users', 'Test', 'Pictures', 'Aparat 2025')
  await expect(row(folders, 'Aparat 2025')).toContainText('1 900')
  // The files of the last folder come after the click; there is nowhere to scroll to before.
  await expect.poll(async () => Number(await folders.getAttribute('aria-rowcount'))).toBeGreaterThan(1900)
  // With the animations of Windows off a list is as high as its rows at once, not a frame later: a scroll would be cut meanwhile.
  expect(
    await folders.evaluate((el) => {
      const rows = el.lastElementChild as HTMLElement
      const was = rows.style.height
      rows.style.height = '100px'
      const low = rows.offsetHeight
      rows.style.height = was
      return { low, high: rows.offsetHeight > 60_000 }
    })
  ).toEqual({ low: 100, high: true })
  await folders.evaluate((el) => (el.scrollTop = 32 * 1000))
  await expect(folders.getByTestId('row-name').filter({ hasText: /^IMG_\d+\.jpg$/ }).first()).toBeVisible()
  await expect(folders.getByText('Wczytuję…')).toHaveCount(0)

  await view(page, 'Rodzaje')
  await view(page, 'Foldery')
  // The list comes back where it was.
  await expect.poll(() => folders.evaluate((el) => el.scrollTop)).toBeGreaterThan(30_000)

  await folders.evaluate((el) => (el.scrollTop = 0))
  await open(folders, 'Aparat 2025', 'Users', 'Windows', 'System32')
  const main = folders.getByTestId('table-row').filter({ hasText: 'ta sama treść pod 1 inną nazwą' }).first()
  await main.click()
  const path = await page.getByTestId('detail-path').innerText()
  expect(path).toMatch(/^C:\\Windows\\System32\\skladnik\d+\.dll$/)
  await page.getByTestId('detail-more').click()
  await page.getByTestId('menu-names').click()
  const names = page.getByTestId('names-row')
  await expect(names).toHaveCount(2)
  await expect(names.nth(1)).toContainText('C:\\Windows\\WinSxS\\')
  await page.keyboard.press('Escape')

  // The menu of the keyboard, and the path on the clipboard.
  await folders.focus()
  await page.keyboard.press('Shift+F10')
  await page.getByTestId('menu-copy').click()
  await expect(toasts(page).filter({ hasText: 'Skopiowano ścieżkę.' })).toBeVisible()
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(path)

  // The place of the made-up disk is not on this computer: said plainly, nothing is opened or run.
  await page.getByTestId('detail-reveal').click()
  await expect(toasts(page).filter({ hasText: 'Tego miejsca już nie ma na dysku' })).toBeVisible()

  expect(errors).toEqual([])
  await app.close()
})

test('skan niepełny mówi dlaczego i pokazuje pominięte miejsca', async () => {
  const d = disk({ incomplete: true, lastAccess: true })
  const { app, page, errors } = await launch({ env: d.env })
  await scan(page)
  await expect(page.getByTestId('scan-state')).toHaveText('! Skan niepełny')
  await expect(page.getByTestId('scan-reasons')).toContainText('1 folder bez prawa odczytu.')
  await page.getByTestId('skipped-open').click()
  await expect(page.getByTestId('skipped-dialog')).toContainText('C:\\Program Files\\WindowsApps')
  await expect(page.getByTestId('skipped-dialog')).toContainText('brak prawa odczytu')
  await page.keyboard.press('Escape')

  // A folder that could not be read takes „nie wiadomo”, not 0 B.
  const folders = page.getByTestId('folders-table')
  await open(folders, 'Program Files')
  await expect(row(folders, 'WindowsApps')).toContainText('nieodczytany')
  expect(await sizeIn(folders, 'WindowsApps')).toBe('nie wiadomo')
  // This computer writes openings down: the list of files has their column.
  await view(page, 'Największe pliki')
  await expect(page.getByTestId('largest-table').getByRole('columnheader', { name: 'Otwarty' })).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('postęp przeżywa zmianę strony i ponowne wczytanie okna; „Przerwij” niczego nie zapisuje', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_MS: '24000' } })
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-phase')).toHaveText('Czytam spis plików', { timeout: 15_000 })
  await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeDisabled()
  await page.getByTestId('nav-todo').click()
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  await page.reload()
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('scan-progress')).toContainText('Skan dysku C:')

  await page.getByTestId('scan-cancel').click()
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  await expect(page.getByTestId('disk-C')).toContainText('Jeszcze nie skanowany')
  await expect(page.getByTestId('summary')).toHaveCount(0)
  await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeEnabled()
  expect(errors).toEqual([])
  await app.close()
})

test('postęp mówi, co wiadomo: liczba znalezionych bez procentu, sprawdzanie zmian i przerywanie od razu po kliknięciu', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_MS: '6000', RS_FAKE_SCAN_CHANGES: '1', RS_FAKE_CANCEL_MS: '1500' } })
  const line = page.getByTestId('scan-progress')
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(line.getByTestId('scan-phase')).toHaveText('Sprawdzam zmiany z ostatnich minut', { timeout: 15_000 })
  // How long it takes is not known yet.
  await expect(line.getByTestId('scan-amount')).toHaveCount(0)
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'skan-zmiany.png') })
  await expect(line.getByTestId('scan-amount')).toHaveText('100%')
  await line.getByTestId('scan-cancel').click()
  await expect(line.getByTestId('scan-phase')).toHaveText('Przerywam skan…', { timeout: 1000 })
  await expect(line.getByTestId('scan-cancel')).toBeDisabled()
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'skan-przerywam.png') })
  await expect(line).toHaveCount(0)
  await page.getByTestId('disk-N').getByTestId('scan-start').click()
  await expect(line.getByTestId('scan-amount')).toHaveText(/^znaleziono \d+\s\d{3}\splików i folderów$/, { timeout: 15_000 })
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'skan-znaleziono.png') })
  // The window asks before it closes on a scan.
  await line.getByTestId('scan-cancel').click()
  await expect(line).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('kilka dysków naraz: wybór, postęp i „Przerwij” każdego z osobna, a każdy ma swój wynik', async () => {
  const d = disk()
  const [data] = otherVolumes()
  const second = join(mkdtempSync(join(tmpdir(), 'rs-e2e-scan-')), 'dane.rss')
  writeFileSync(second, buildScan({ tree: { Filmy: { 'film.mkv': 604 * 1024 ** 3 } }, header: { volume: { letter: 'D', path: 'D:\\', label: 'Dane', serial: 'TEST-D', system: false, totalBytes: data!.totalBytes }, windows: { usedBefore: 604 * 1024 ** 3, usedAfter: 604 * 1024 ** 3, freeAfter: 327 * 1024 ** 3 } } }))
  const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_D: second, RS_FAKE_SCAN_MS: '4000' } })
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('scan-several').click()
  const dialog = page.getByTestId('scan-several-dialog')
  // The internal ones are ticked; a network disk takes long and waits for a tick of its own.
  await expect(dialog.getByTestId('scan-several-C')).toBeChecked()
  await expect(dialog.getByTestId('scan-several-D')).toBeChecked()
  await expect(dialog.getByTestId('scan-several-N')).not.toBeChecked()
  await dialog.getByTestId('scan-several-N').check()
  await page.getByTestId('scan-several-start').click()
  const of = (letter: string) => page.getByTestId(`scan-progress-${letter}:\\`)
  await expect(of('C').getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  await expect(of('D').getByTestId('scan-phase')).toHaveText('Czytam spis plików')
  await expect(of('N').getByTestId('scan-phase')).toHaveText('Czeka na inny dysk')
  await expect(page.getByTestId('disk-D').getByTestId('scan-start')).toBeDisabled()
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'dysk-kilka.png') })
  await of('N').getByTestId('scan-cancel').click()
  await expect(of('N')).toHaveCount(0)
  await expect(of('C')).toBeVisible()
  await expect(page.getByTestId('scan-progress')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByTestId('disk-C')).toContainText('Ostatni skan:')
  await expect(page.getByTestId('disk-D')).toContainText('Ostatni skan:')
  await expect(page.getByTestId('disk-N')).toContainText('Jeszcze nie skanowany')
  await page.getByTestId('disk-D').click()
  await expect(page.getByTestId('sum-windows')).toHaveText(formatSize(604 * 1024 ** 3))
  await page.getByTestId('disk-C').click()
  await expect(page.getByTestId('sum-windows')).toHaveText(formatSize(d.volume.usedBytes))
  expect(errors).toEqual([])
  await app.close()
})

test('zamknięcie okna w trakcie skanu pyta raz i nie przerywa skanu bez zgody', async () => {
  const d = disk()
  const { app, page } = await launch({ env: { ...d.env, RS_FAKE_SCAN_MS: '24000' } })
  await app.evaluate(({ dialog }) => {
    const test = globalThis as unknown as { asked: unknown[]; answer: number }
    test.asked = []
    test.answer = 0
    dialog.showMessageBox = ((_win: unknown, options: unknown) => (test.asked.push(options), new Promise((done) => setTimeout(() => done({ response: test.answer, checkboxChecked: false }), 300)))) as never
  })
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-phase')).toHaveText('Czytam spis plików', { timeout: 15_000 })
  await app.evaluate(({ BrowserWindow }) => [1, 2].forEach(() => BrowserWindow.getAllWindows()[0]!.close()))
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { asked: unknown[] }).asked)).toEqual([
    expect.objectContaining({ message: 'Trwa skan dysku C:.', buttons: ['Zostań', 'Zamknij i przerwij'], defaultId: 0, cancelId: 0 })
  ])
  await page.waitForTimeout(500)
  await expect(page.getByTestId('scan-progress')).toContainText('Skan dysku C:')
  await app.evaluate(() => void ((globalThis as unknown as { answer: number }).answer = 1))
  expect(await closeWindow(app)).toBe(0)
})

test('zapisany skan, którego opisu nie da się odczytać: liczba, miejsce i „Usuń z historii”', async () => {
  const d = disk()
  const first = await launch({ env: d.env })
  await scan(first.page)
  await first.app.close()
  const dir = join(first.userData, 'scans')
  writeFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('.json'))!), '{')
  const { app, page, errors } = await launch({ userData: first.userData, env: d.env })
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('scans-damaged')).toContainText('Nie da się odczytać 1 zapisanego skanu, bo jego plik jest uszkodzony.')
  await page.getByTestId('scans-damaged-remove').click()
  await page.getByTestId('scans-damaged-confirm').click()
  await expect(page.getByTestId('scans-damaged')).toHaveCount(0)
  expect(readdirSync(dir)).toEqual([])
  expect(errors).toEqual([])
  await app.close()
})

test('bez pomocnika: jasne zdanie i przycisk, a odmowa w oknie Windowsa to nie błąd', async () => {
  const d = disk()
  const refused = await launch({ env: { ...d.env, RS_FAKE_HELPER: 'missing', RS_FAKE_CONSENT: 'deny' } })
  const { page } = refused
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('helper-banner')).toContainText('Pomocnik nie jest zainstalowany.')
  await expect(page.getByTestId('helper-banner')).toContainText('Windows zapyta raz o zgodę')
  await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeDisabled()
  // A network folder is walked without the helper.
  await expect(page.getByTestId('disk-N').getByTestId('scan-start')).toBeEnabled()
  await page.getByTestId('disk-helper-install').click()
  await expect(toasts(page).filter({ hasText: 'Nie wyrażono zgody' })).toBeVisible()
  await expect(toasts(page)).not.toContainText('Błąd')
  await expect(page.getByTestId('helper-banner')).toBeVisible()
  expect(refused.errors).toEqual([])
  await refused.app.close()

  const agreed = await launch({ env: { ...d.env, RS_FAKE_HELPER: 'missing' } })
  await agreed.page.getByTestId('nav-disk').click()
  await agreed.page.getByTestId('disk-helper-install').click()
  await expect(agreed.page.getByTestId('helper-banner')).toHaveCount(0)
  await expect(agreed.page.getByTestId('disk-C').getByTestId('scan-start')).toBeEnabled()
  expect(agreed.errors).toEqual([])
  await agreed.app.close()
})

test('nieudany skan zostaje powiedziany i można go powtórzyć', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: { ...d.env, RS_FAKE_SCAN_FAIL: 'blad' } })
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  const failed = page.getByTestId('scan-failed')
  await expect(failed).toContainText('Skan dysku C: się nie udał.')
  await expect(failed).toContainText('Nie udało się przeskanować dysku.')
  await failed.getByRole('button', { name: 'Spróbuj ponownie' }).click()
  await expect(failed).toContainText('się nie udał')
  await failed.getByRole('button', { name: 'Zamknij' }).click()
  await expect(failed).toHaveCount(0)
  await expect(page.getByTestId('disk-C')).toContainText('Jeszcze nie skanowany')
  expect(errors).toEqual([])
  await app.close()
})

test('wynik, którego nie da się otworzyć: ponowienie, pytanie przed usunięciem i pozycja w „Do zrobienia”', async () => {
  const d = disk()
  const first = await launch({ env: d.env })
  await scan(first.page)
  await first.app.close()
  const dir = join(first.userData, 'scans')
  const file = join(dir, readdirSync(dir).find((f) => f.endsWith('.rss.zst'))!)
  const good = readFileSync(file)
  writeFileSync(file, good.subarray(0, 100))

  const { app, page } = await launch({ userData: first.userData, env: d.env })
  await expect(page.getByTestId('todo-item').filter({ hasText: 'Nie udało się otworzyć skanu dysku C:' })).toBeVisible()
  await page.getByTestId('nav-disk').click()
  const lost = page.getByTestId('load-error')
  await expect(lost).toContainText('Nie udało się otworzyć wyniku skanu.')
  await lost.getByTestId('scan-remove').click()
  await page.getByTestId('scan-remove-dialog').getByRole('button', { name: 'Anuluj' }).click()
  expect(readdirSync(dir).filter((f) => f.endsWith('.rss.zst'))).toHaveLength(1)
  writeFileSync(file, good)
  await lost.getByTestId('load-again').click()
  await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny')
  await expect(page.getByTestId('folders-table').getByTestId('table-row').first()).toContainText('Users')
  await app.close()
})

test('bez programu pomocniczego dysk z historii nie jest „niepodłączony”, tylko nie wiadomo', async () => {
  const d = disk()
  const first = await launch({ env: d.env })
  await scan(first.page)
  await first.app.close()
  const { app, page } = await launch({ userData: first.userData, env: { ...d.env, RS_AGENT_PATH: join(first.userData, 'brak.mjs') } })
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('volumes-error')).toBeVisible()
  await expect(page.getByTestId('disk-C')).toContainText('Nie wiadomo, czy jest podłączony')
  await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny')
  await app.close()
})

test('„nie ruszać” z „Cofnij”', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: d.env })
  await scan(page)
  const folders = page.getByTestId('folders-table')
  await open(folders, 'Users', 'Test')
  await row(folders, 'Videos').click()
  await page.getByTestId('detail-keep').click()
  await expect(row(folders, 'Videos')).toContainText('nie ruszać')
  await expect(toasts(page).filter({ hasText: 'Oznaczono „nie ruszać”: C:\\Users\\Test\\Videos' })).toBeVisible()
  expect((await page.evaluate(() => window.rs.settings.get())).keep).toEqual(['C:\\Users\\Test\\Videos'])
  // What lies inside is kept too; taking the mark off there names the folder that has it.
  await open(folders, 'Videos')
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toContainText('nie ruszać')
  await row(folders, 'Wakacje nad morzem.mp4').click({ button: 'right' })
  await expect(page.getByTestId('menu-keep')).toHaveText('Zdejmij oznaczenie')
  await page.getByTestId('menu-keep').click()
  await expect(toasts(page).filter({ hasText: 'Oznaczony jest folder wyżej: C:\\Users\\Test\\Videos' })).toBeVisible()

  await page.getByTestId('toast-action').click()
  await expect(row(folders, 'Videos')).not.toContainText('nie ruszać')
  await expect.poll(() => page.evaluate(async () => (await window.rs.settings.get()).keep)).toEqual([])

  // Again, and back with Ctrl+Z; a removal on the settings page is seen here too.
  await row(folders, 'Videos').click()
  await page.getByTestId('detail-keep').click()
  await expect(page.getByTestId('detail-keep')).toHaveText('Zdejmij oznaczenie')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('detail-keep')).toHaveText('Nie ruszać')
  await page.getByTestId('detail-keep').click()
  await expect(row(folders, 'Videos')).toContainText('nie ruszać')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('keep-row').getByRole('button').click()
  await page.getByTestId('nav-disk').click()
  await expect(row(folders, 'Videos')).not.toContainText('nie ruszać')
  expect(errors).toEqual([])
  await app.close()
})

test('„Największe pliki”: End wybiera ostatni, a „nie ruszać” zostawia listę na miejscu', async () => {
  const d = disk()
  const { app, page } = await launch({ env: d.env })
  await scan(page)
  await view(page, 'Największe pliki')
  const table = page.getByTestId('largest-table')
  await table.getByTestId('table-row').first().click()
  await table.focus()
  await page.keyboard.press('End')
  const chosen = table.locator('[aria-selected="true"]')
  await expect(chosen).toBeInViewport()
  const name = await chosen.getByTestId('row-name').innerText()
  await expect(page.getByTestId('detail-path')).toContainText(name)
  const place = await table.evaluate((el) => el.scrollTop)
  expect(place).toBeGreaterThan(10_000)
  await page.getByTestId('detail-keep').click()
  await expect(chosen).toContainText('nie ruszać')
  await expect(chosen).toBeInViewport()
  // The bar below may have grown by a line; the row stays above it.
  expect(Math.abs((await table.evaluate((el) => el.scrollTop)) - place)).toBeLessThan(44)
  await app.close()
})

test('historia skanów i „Co przybyło”', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: d.env })
  await scan(page)
  // Nine days old, and Windows has said today's number since: a line of two points, with nothing to compare yet.
  await view(page, 'Co przybyło')
  await expect(page.getByTestId('growth-total')).toHaveCount(0)
  await expect(page.getByTestId('usage-chart')).toBeVisible()
  const first = await page.getByTestId('sum-windows').innerText()
  d.later()
  await scan(page, 2)
  await expect(page.getByTestId('sum-windows')).not.toHaveText(first)

  await view(page, 'Co przybyło')
  await expect(page.getByTestId('growth-total')).toContainText('zajęte miejsce: +')
  // The line of the disk's fullness ends with the number of the newest scan or of today.
  await page.getByTestId('usage-chart').focus()
  await page.keyboard.press('Home')
  await expect(page.getByTestId('usage-tip')).toContainText(first)
  await page.keyboard.press('End')
  await expect(page.getByTestId('usage-tip')).toContainText('· od')
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/zajetosc.png` })
  // The scan before is nine days old, so it is the one of a week ago too, and its date is said.
  await expect(page.getByRole('radio', { name: 'Od ostatniego skanu', exact: true })).toBeChecked()
  await view(page, 'W tym tygodniu')
  await expect(page.getByRole('radio', { name: 'W tym tygodniu', exact: true })).toBeChecked()
  await expect(page.getByTestId('growth-total')).toContainText(`Od ${formatDateTime(d.finishedAt)}`)
  if (process.env.RS_SHOTS) {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${process.env.RS_SHOTS}/co-przybylo-tydzien.png` })
  }
  const growth = page.getByTestId('growth-table')
  await expect(row(growth, 'Latarnia na krańcu')).toContainText('nowe')
  await expect(row(growth, 'Koncert z balkonu.mp4')).toContainText('usunięte')
  await expect(row(growth, 'Koncert z balkonu.mp4').getByTestId('row-change')).toHaveText(`−${formatSize(6.3 * 1024 ** 3)}`)
  // A place that is gone can only have its path copied.
  await row(growth, 'Koncert z balkonu.mp4').click({ button: 'right' })
  await expect(page.getByRole('menuitem')).toHaveText(['Kopiuj ścieżkę'])
  await page.keyboard.press('Escape')
  await row(growth, 'Latarnia na krańcu').dblclick()
  await expect(row(page.getByTestId('folders-table'), 'Latarnia na krańcu')).toHaveAttribute('aria-selected', 'true')

  // The older scan has nothing to be compared with: only the line of the disk is left.
  await page.getByTestId('scan-history').selectOption({ index: 1 })
  await expect(page.getByTestId('sum-windows')).toHaveText(first)
  await view(page, 'Co przybyło')
  await expect(page.getByTestId('view-growth')).toContainText('Nie ma wcześniejszego skanu tego dysku, z którym można porównać ten. To, co urosło w tym tygodniu, pokaże skan zrobiony od')
  await expect(page.getByTestId('usage-chart')).toBeVisible()

  await page.getByTestId('scan-remove').click()
  await expect(page.getByTestId('scan-remove-dialog')).toContainText('Pliki na dysku zostają bez zmian.')
  await page.getByTestId('scan-remove-confirm').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1)
  await expect(page.getByTestId('sum-windows')).not.toHaveText(first)
  expect(errors).toEqual([])
  await app.close()
})

test('„Do zrobienia” prowadzi do właściwego dysku i miejsca', async () => {
  const d = disk()
  const { app, page, errors } = await launch({ env: d.env })
  const items = page.getByTestId('todo-item')
  await expect(items.filter({ hasText: 'Zeskanuj dysk C:' })).toContainText(formatSize(d.volume.usedBytes))
  await expect(items.first()).toContainText('Zeskanuj dysk C:')
  // A network disk is only shown: hours are begun where their cost is told.
  await items.filter({ hasText: 'Zeskanuj dysk N:' }).click()
  await expect(page.getByTestId('disk-N').getByRole('button', { pressed: true })).toBeVisible()
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  await page.getByTestId('nav-todo').click()
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'do-zrobienia-start.png') })
  await items.filter({ hasText: 'Zeskanuj dysk C:' }).click()
  await expect(page.getByTestId('disk-C').getByRole('button', { pressed: true }).first()).toBeVisible()
  await expect(page.getByTestId('sum-windows')).toBeVisible({ timeout: 30_000 })

  await page.getByTestId('nav-todo').click()
  await expect(page.getByTestId('todo-miejsce')).toBeVisible()
  await expect(page.getByTestId('todo-szybkosc')).toBeVisible()
  const bin = items.filter({ hasText: 'Kosz na dysku C:' })
  await expect(bin).toContainText('C:\\$Recycle.Bin')
  await expect(bin).toContainText(`według skanu z ${formatDate(d.finishedAt)}`)
  await expect(bin).not.toContainText('teraz')
  const amount = await bin.getByTestId('todo-amount').innerText()
  // Another disk is on view: the item brings its own back.
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-D').click()
  await page.getByTestId('nav-todo').click()
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'do-zrobienia-po-skanie.png') })
  await bin.click()
  await expect(page.getByTestId('page-clean')).toBeVisible()
  await expect(page.getByTestId('clean-recycle-bin')).toBeInViewport()
  await expect(page.getByTestId('clean-recycle-bin')).toContainText('Plików z Kosza nie będzie można przywrócić.')
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'do-zrobienia-kosz.png') })
  // The folder of all bins has the same number on the disk page, and a way from there too.
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByRole('button', { pressed: false }).first().click()
  const folders = page.getByTestId('folders-table')
  await row(folders, '$Recycle.Bin').click()
  expect(await sizeIn(folders, '$Recycle.Bin')).toBe(amount)
  await expect(page.getByTestId('detail-remove')).toBeDisabled()
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'dysk-kosz.png') })
  await page.getByTestId('detail-clean').click()
  await expect(page.getByTestId('clean-recycle-bin')).toBeInViewport()
  expect(errors).toEqual([])
  await app.close()
})

test('w niskim oknie karty dysków zwijają się po skanie, a tabela ma co najmniej 10 wierszy', async () => {
  // The incomplete scan has the tallest summary: its reasons take lines of their own.
  const d = disk({ incomplete: true })
  const { app, page, errors } = await launch({ env: d.env })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-disk').click()
  // Before there is a result the cards are whole.
  await expect(page.getByTestId('disk-C')).toContainText('Jeszcze nie skanowany')
  await scan(page)
  const folders = page.getByTestId('folders-table')
  await open(folders, 'Users', 'Test')
  const whole = () =>
    folders.evaluate((box) => {
      const bottom = box.getBoundingClientRect().bottom + 0.5
      return [...box.querySelectorAll('[data-testid="table-row"]')].filter((r) => r.getBoundingClientRect().bottom <= bottom).length
    })
  await expect.poll(whole).toBeGreaterThanOrEqual(10)

  // The other disks are still there to choose, and a disk without a result gets its whole cards back.
  await expect(page.getByTestId('disk-C').getByTestId('scan-start')).toBeEnabled()
  await page.getByTestId('disk-D').getByRole('button').first().click()
  await expect(page.getByTestId('disk-D')).toContainText('Jeszcze nie skanowany')
  await page.getByTestId('disk-C').getByRole('button').first().click()
  await expect(folders).toBeVisible()

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 800))
  await expect(page.getByTestId('disk-C')).toContainText('Ostatni skan:')
  expect(errors).toEqual([])
  await app.close()
})
