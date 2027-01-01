/** „Usuń” on the disk page: to the quarantine and back, for good with Windows' consent, and what cannot go. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { formatSize } from '../../src/shared/format'
import type { ScanVolume } from '../../src/shared/scanFormat'
import { buildScan } from '../helpers/rsscan'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { launch, test } from './app'

/** A picture for a look by eye, only when asked for: RS_SHOTS=<folder>. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}

function disk(): Record<string, string> {
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-scan-')), 'scan.rss')
  const sample = sampleScan({ now: Date.now() })
  writeFileSync(file, sample.bytes)
  return { RS_FAKE_SCAN: file, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]) }
}

const row = (table: Locator, name: string): Locator => table.getByTestId('table-row').filter({ has: table.page().getByTestId('row-name').getByText(name, { exact: true }) })
const toasts = (page: Page): Locator => page.getByTestId('toast').filter({ hasNotText: 'jest gotowy' })
const dialog = (page: Page): Locator => page.getByTestId('remove-dialog')

async function open(table: Locator, ...folders: string[]): Promise<void> {
  for (const name of folders) await row(table, name).getByTestId('tree-toggle').click()
}

async function scanned(page: Page): Promise<Locator> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  const folders = page.getByTestId('folders-table')
  await open(folders, 'Users', 'Test')
  return folders
}

const FILM = 'C:\\Users\\Test\\Videos\\Wakacje nad morzem.mp4'
const size = formatSize(14.2 * 1024 ** 3)

test('plik do kwarantanny: okno z liczbami, oznaczenie w wynikach i „Cofnij”', async () => {
  const { app, page, errors } = await launch({ env: disk() })
  const folders = await scanned(page)
  await open(folders, 'Videos')
  const film = row(folders, 'Wakacje nad morzem.mp4')
  await film.click()
  await page.getByTestId('detail-remove').click()
  await expect(dialog(page).getByTestId('remove-sum')).toHaveText(`Liczba plików: 1. Rozmiar na dysku: ${size}.`)
  await expect(dialog(page).getByTestId('path-row')).toContainText(FILM)
  await expect(dialog(page).getByTestId('remove-move')).toHaveText(`Przenieś do kwarantanny: ${size}`)
  await expect(dialog(page).getByTestId('remove-move')).toBeFocused()
  await expect(dialog(page).getByTestId('remove-erase')).toHaveText(`Usuń trwale: ${size}`)
  await expect(dialog(page)).toContainText('Miejsce wróci dopiero po opróżnieniu kwarantanny.')
  await expect(dialog(page)).toContainText('Windows zapyta o zgodę.')

  // Esc takes nothing away.
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(film).not.toContainText('w kwarantannie')

  // The same from the keyboard alone: Delete, then Enter on the chosen button.
  await film.click()
  await page.keyboard.press('Delete')
  await expect(dialog(page).getByTestId('remove-move')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(toasts(page)).toContainText(`Przeniesiono do kwarantanny: „Wakacje nad morzem.mp4”, ${size}.`)
  await expect(film).toContainText('w kwarantannie')
  await expect(page.getByTestId('detail-remove')).toBeDisabled()
  await expect(page.getByTestId('detail-block')).toContainText('w kwarantannie')

  await toasts(page).getByTestId('toast-action').click()
  await expect(film).not.toContainText('w kwarantannie')
  await expect(page.getByTestId('detail-remove')).toBeEnabled()
  expect(errors).toEqual([])
  await app.close()
})

test('o pliku, którego los jest nieznany, okno nie mówi, że nie udało się go usunąć', async () => {
  const { app, page, errors } = await launch({ env: { ...disk(), RS_FAKE_LOST: 'Wakacje' } })
  const folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(dialog(page).getByRole('heading')).toHaveText('Sprawdź, gdzie to teraz leży')
  await expect(dialog(page).getByTestId('unsure-paths')).toContainText(FILM)
  await expect(dialog(page).getByTestId('remove-refused')).toHaveCount(0)
  await shot(page, 'skan-nie-wiadomo')
  expect(errors).toEqual([])
  await app.close()
})

test('kilka naraz: Ctrl i Shift, trwale tylko za zgodą Windowsa', async () => {
  const env = disk()
  const denied = await launch({ env: { ...env, RS_FAKE_CONSENT: 'deny' } })
  let { page } = denied
  let folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await row(folders, 'Nagrania').click({ modifiers: ['Control'] })
  await expect(page.getByTestId('marked-sum')).toContainText('Zaznaczone: 2 pozycje')
  await expect(folders).toHaveAttribute('aria-multiselectable', 'true')
  await shot(page, 'dysk-zaznaczone')
  await page.keyboard.press('Delete')
  await expect(dialog(page).getByTestId('path-row')).toHaveCount(2)
  await shot(page, 'dysk-usun-okno')
  await dialog(page).getByTestId('remove-erase').click()
  await expect(dialog(page).getByTestId('remove-error')).toContainText('zgod')
  await shot(page, 'dysk-usun-bez-zgody')
  await dialog(page).getByRole('button', { name: 'Zamknij' }).click()
  await expect(row(folders, 'Nagrania')).not.toContainText('w kwarantannie')
  expect(denied.errors).toEqual([])
  await denied.app.close()

  const allowed = await launch({ env })
  page = allowed.page
  folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByTestId('marked-sum')).toContainText('Zaznaczone: 2 pozycje')
  await page.getByTestId('marked-remove').click()
  await dialog(page).getByTestId('remove-erase').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(toasts(page)).toContainText('Usunięto trwale:')
  await expect(page.getByTestId('marked-sum')).toHaveCount(0)
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toContainText('usunięte')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await expect(page.getByTestId('detail-remove')).toBeDisabled()
  await expect(page.getByTestId('detail-block')).toContainText('Usunięte trwale po tym skanie. Nowy skan pokaże obecny stan.')
  expect(allowed.errors).toEqual([])
  await allowed.app.close()
})

test('usunięte trwale znika z „Do zrobienia”, a skan sprzed usunięcia o tym mówi', async () => {
  const { app, page, errors } = await launch({ env: disk() })
  await scanned(page)
  await page.getByTestId('nav-todo').click()
  const old = page.getByTestId('todo-item').filter({ hasText: 'Windows.old' })
  // From the list it goes to the cleaning, where Windows itself removes it; the disk page can do it too.
  await old.click()
  await expect(page.getByTestId('clean-windows-old')).toBeInViewport()
  await page.getByTestId('nav-disk').click()
  await row(page.getByTestId('folders-table'), 'Windows.old').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-erase').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByTestId('detail-block')).toContainText('Usunięte trwale po tym skanie.')
  await shot(page, 'dysk-usuniete')
  await page.getByTestId('nav-todo').click()
  await expect(page.getByTestId('todo-item').first()).toBeVisible()
  await expect(old).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('usunięte tylko w części: okno mówi, co zniknęło, a co leży w kwarantannie', async () => {
  const { app, page } = await launch({ env: { ...disk(), RS_FAKE_CONSENT: 'part' } })
  const folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await row(folders, 'Nagrania').click({ modifiers: ['Control'] })
  await page.keyboard.press('Delete')
  await dialog(page).getByTestId('remove-erase').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByTestId('purge-dialog').getByRole('heading')).toHaveText('Nie wszystko udało się usunąć')
  await expect(page.getByTestId('purge-gone')).toContainText('Usunięto trwale: 1 plik')
  await expect(page.getByTestId('purge-sum')).toContainText(/^W kwarantannie zostało: 1\spozycja\./)
  await expect(page.getByTestId('purge-paths')).toContainText('Plik jest używany przez inny program.')
  await shot(page, 'dysk-usun-czesc')
  await page.getByTestId('purge-close').click()
  await expect(row(folders, 'Wakacje nad morzem.mp4')).toContainText('usunięte')
  await expect(row(folders, 'Nagrania')).toContainText('w kwarantannie')
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-table').getByTestId('table-row')).toHaveCount(1)
  await app.close()
})

test('usuwanie, które się nie zaczęło: nic nie wraca samo, a okno pyta jeszcze raz albo odkłada na miejsce', async () => {
  const { app, page, errors } = await launch({ env: { ...disk(), RS_FAKE_CONSENT: 'busy' } })
  const folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Nagrania').click()
  const erase = async () => {
    await page.getByTestId('detail-remove').click()
    await dialog(page).getByTestId('remove-erase').click()
  }
  await erase()
  const asks = page.getByTestId('purge-dialog')
  await expect(asks.getByRole('heading')).toHaveText('Nie usunięto: pliki czekają w kwarantannie')
  await expect(page.getByTestId('purge-error')).toContainText('Pliki leżą teraz w kwarantannie.')
  await expect(row(folders, 'Nagrania')).toContainText('w kwarantannie')
  await shot(page, 'dysk-usun-czeka')
  await page.getByTestId('purge-back').click()
  await expect(toasts(page).last()).toContainText('Przywrócono: 1 pozycja.')
  await expect(row(folders, 'Nagrania')).not.toContainText('w kwarantannie')
  await erase()
  await expect(toasts(page).last()).toContainText('Usunięto trwale:')
  await expect(row(folders, 'Nagrania')).toContainText('usunięte')
  expect(errors).toEqual([])
  await app.close()
})

test('„Cofnij” czegoś, czego już nie ma w kwarantannie, mówi o tym na tej samej stronie', async () => {
  const { app, page, errors } = await launch({ env: disk() })
  const folders = await scanned(page)
  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click()
  await row(folders, 'Nagrania').click({ modifiers: ['Control'] })
  await page.keyboard.press('Delete')
  await dialog(page).getByTestId('remove-move').click()
  await page.getByTestId('nav-quarantine').click()
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-restore').click()
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  await page.getByTestId('nav-disk').click()
  await toasts(page).getByRole('button', { name: 'Cofnij' }).click()
  const said = page.getByTestId('stayed-dialog')
  await expect(said).toContainText('Tego nie ma już w kwarantannie')
  await expect(said.getByTestId('stayed-gone').getByTestId('path-row')).toHaveCount(2)
  await expect(said).toContainText(FILM)
  await shot(page, 'cofnij-nic-nie-wraca')
  await page.keyboard.press('Enter')
  await expect(said).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('czego nie da się usunąć: powód przy przycisku, w menu i przy ścieżce', async () => {
  const { app, page, errors } = await launch({ env: { ...disk(), RS_FAKE_IN_USE: 'Wakacje', RS_FAKE_SHARED: 'Koncert' } })
  const folders = await scanned(page)

  await row(folders, 'Windows').click()
  await expect(page.getByTestId('detail-remove')).toBeDisabled()
  await expect(page.getByTestId('detail-block')).toContainText('Nie można usunąć.')
  await shot(page, 'dysk-nie-mozna')
  await row(folders, 'Windows').click({ button: 'right' })
  await expect(page.getByTestId('menu-remove')).toBeDisabled()
  await page.keyboard.press('Escape')
  await row(folders, 'Windows').click()
  await page.keyboard.press('Delete')
  await expect(dialog(page)).toHaveCount(0)
  await expect(toasts(page).last()).toContainText('Nie można usunąć C:\\Windows.')

  await open(folders, 'Videos')
  await row(folders, 'Wakacje nad morzem.mp4').click({ button: 'right' })
  await page.getByTestId('menu-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(dialog(page).getByTestId('remove-refused')).toContainText(FILM)
  await expect(dialog(page).getByTestId('remove-refused')).toContainText('Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz. Trzyma to program: Odtwarzacz.')
  await shot(page, 'dysk-odmowa')
  await dialog(page).getByRole('button', { name: 'Zamknij' }).click()

  await row(folders, 'Koncert z balkonu.mp4').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(toasts(page).last()).toContainText('które mają jeszcze inne nazwy, nie wróci')
  expect(errors).toEqual([])
  await app.close()
})

test('folder, którego plik ma nazwę także poza nim, i kwarantanna na tym samym dysku', async () => {
  const GB = 1024 ** 3
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-scan-')), 'scan.rss')
  const film = { alloc: 6 * GB, link: 'film' }
  const now = Date.now()
  const tree = {
    '$RegulatedSpace.Quarantine': { '{0a1b2c}': { 'item.mkv': 9 * GB, 'meta.json': 4096 } },
    '$Recycle.Bin': { 'S-1-5-21-1001': { 'stary.mkv': GB } },
    Users: { Test: { Videos: { Seriale: { 'odcinek.mkv': { ...film }, 'inny.mkv': 2 * GB }, 'Biblioteka na filmy': { 'odcinek.mkv': { ...film } } } } }
  }
  const env = disk()
  const [volume] = JSON.parse(env.RS_FAKE_VOLUMES!) as [ScanVolume]
  writeFileSync(file, buildScan({ tree, header: { startedAt: now - 60_000, finishedAt: now, volume } }))
  const { app, page, errors } = await launch({ env: { ...env, RS_FAKE_SCAN: file } })
  const folders = await scanned(page)
  await page.getByRole('radio', { name: 'Rodzaje' }).click()
  const kinds = page.getByTestId('kinds-table')
  await expect(row(kinds, 'Kwarantanna').getByTestId('row-size')).toHaveText('9,0 GB')
  await expect(row(kinds, 'Kosz').getByTestId('row-size')).toHaveText('1,0 GB')
  await expect(row(kinds, 'Filmy i nagrania').getByTestId('row-size')).toHaveText('8,0 GB')
  await shot(page, 'dysk-rodzaje-kwarantanna')
  await page.getByRole('radio', { name: 'Największe pliki' }).click()
  await expect(page.getByTestId('largest-table').getByTestId('table-row').first()).toContainText('Część kwarantanny.')
  await shot(page, 'dysk-najwieksze-kwarantanna')
  await page.getByRole('radio', { name: 'Foldery' }).click()

  await open(folders, 'Videos')
  await row(folders, 'Seriale').click()
  await page.getByTestId('detail-remove').click()
  await expect(dialog(page).getByTestId('path-row')).toContainText('6,0 GB nie wróci, dopóki one zostają')
  await expect(dialog(page).getByTestId('remove-erase')).toHaveText('Usuń trwale: 8,0 GB')
  await shot(page, 'dysk-usun-inne-nazwy')
  await dialog(page).getByTestId('remove-erase').click()
  await expect(toasts(page).last()).toContainText('które mają jeszcze inne nazwy, nie wróci')
  expect(errors).toEqual([])
  await app.close()
})
