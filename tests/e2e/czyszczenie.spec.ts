/** „Czyszczenie”: the numbers of the scan, the ticks, an open program, the consent of Windows, and the way back. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { pathOf } from '../../src/scan/scan'
import { ScanView } from '../../src/scan/view'
import { F } from '../../src/shared/scanFormat'
import { buildScan } from '../helpers/rsscan'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { launch, test } from './app'
import { toastsBesideWindow, TWO_LOST, twoErrors } from './toasts'

/** A picture for a look by eye, only when asked for: RS_SHOTS=<folder>. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}
/** The same view at 150%, taken by the window itself: Playwright's own picture cuts an enlarged page. */
const shotBig = async (app: ElectronApplication, page: Page, name: string): Promise<void> => {
  const zoom = (by: number): Promise<void> => app.evaluate(({ BrowserWindow }, z) => BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(z), by)
  if (!process.env.RS_SHOTS) return
  await zoom(1.5)
  await page.waitForTimeout(300)
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(`${process.env.RS_SHOTS}/${name}-150.png`, Buffer.from(png, 'base64'))
  await zoom(1)
}

const GB = 1024 ** 3
const DAY = 24 * 60 * 60_000
const LOCAL = 'C:\\Users\\Test\\AppData\\Local'
const DOWNLOADS = 'C:\\Users\\Test\\Downloads'
const CHROME = { pid: 4321, name: 'chrome', title: 'Strona startowa – Chrome', windows: 5 }
const plain = async (l: Locator): Promise<string> => (await l.innerText()).replace(/\u00a0/g, ' ')

type OnDisk = Record<string, { bytes: number; files: number; newest: number } | { error: string }>
/** What the disk says when it is measured: what the scan did, with whatever happened to it since. */
function diskNow(scan: Uint8Array, since: OnDisk): OnDisk {
  const v = new ScanView('x', scan)
  const out: OnDisk = {}
  const newest = new Float64Array(v.s.n)
  for (let k = v.s.n - 1; k > 0; k--) {
    const i = v.t.order[k]!
    newest[i] = Math.max(newest[i]!, v.s.mtime[i]!, v.s.ctime[i]!)
    const up = v.s.parent[i]!
    newest[up] = Math.max(newest[up]!, newest[i]!)
    const path = pathOf(v.s, i)
    if (path.startsWith('C:\\Users\\Test\\AppData') || path.startsWith(DOWNLOADS) || path.startsWith('C:\\Windows\\')) out[path] = { bytes: v.t.alloc[i]!, files: v.t.files[i]!, newest: newest[i]! * 1000 }
  }
  return { ...out, ...since }
}

/** The program with one scan of the made-up disk behind it, on „Czyszczenie”. */
async function cleaning(env: Record<string, string> = {}, since: OnDisk = {}, lastAccess = false) {
  const sample = sampleScan({ now: Date.now(), lastAccess })
  const dir = mkdtempSync(join(tmpdir(), 'rs-e2e-clean-'))
  const file = join(dir, 'c.rss')
  writeFileSync(file, sample.bytes)
  writeFileSync(join(dir, 'dysk.json'), JSON.stringify(diskNow(sample.bytes, since)))
  const launched = await launch({ env: { RS_FAKE_SCAN: file, RS_FAKE_FILES: join(dir, 'dysk.json'), RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]), ...env } })
  const { app, page } = launched
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('shelf-bezpieczne')).toBeVisible()
  return launched
}

test('liczby z kilku skanów: widać datę najstarszego i najnowszego', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'rs-e2e-clean-'))
  mkdirSync(join(userData, 'scans'))
  const bin = { '$Recycle.Bin': { 'S-1-5-21-1001': { '$RX1.iso': { alloc: GB, size: GB, mtime: 1 }, '$IX1.iso': { alloc: 4096, size: 100, mtime: 1 } } } }
  for (const [letter, days] of [['C', 1], ['D', 40]] as const) {
    const id = `${letter.toLowerCase()}0000000-0000-4000-8000-000000000000`
    const at = Date.now() - days * DAY
    const bytes = buildScan({ tree: bin, header: { startedAt: at, finishedAt: at, volume: { letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial: `TEST-${letter}`, clusterBytes: 4096, totalBytes: 500 * GB, kind: 'internal', system: letter === 'C' } } })
    writeFileSync(join(userData, 'scans', `${id}.rss.gz`), gzipSync(bytes))
    writeFileSync(join(userData, 'scans', `${id}.json`), JSON.stringify(new ScanView(id, bytes).summary()))
  }
  const { app, page, errors } = await launch({ userData })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('clean-scans')).toContainText(/Liczby są ze skanów od \d\d\.\d\d\.\d{4},\s\d\d:\d\d do \d\d\.\d\d\.\d{4},\s\d\d:\d\d/)
  await shot(page, 'czyszczenie-dwa-skany')
  await shotBig(app, page, 'czyszczenie-dwa-skany')
  expect(errors).toEqual([])
  await app.close()
})

test('przed pierwszym skanem prowadzi do „Dysku”', async () => {
  const { app, page, errors } = await launch()
  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('clean-no-scan')).toContainText('jeszcze żadnego nie było')
  await page.getByRole('button', { name: 'Przejdź do Dysku' }).click()
  await expect(page.getByTestId('disk-C')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('nic nie jest zaznaczone samo, liczby zgadzają się z „Dyskiem”, a pliki wracają po „Cofnij”', async () => {
  const { app, page, errors } = await cleaning()
  await expect(page.getByTestId('clean-chosen')).toHaveText('Zaznacz kategorie, które chcesz wyczyścić.')
  await expect(page.getByTestId('clean-go')).toBeDisabled()
  await expect(page.locator('[data-testid^="clean-"] input:checked')).toHaveCount(0)
  // Cookies, history and accounts are never ticked along with the rest (D36).
  await expect(page.getByTestId('clean-scans')).toBeVisible()
  await shotBig(app, page, 'czyszczenie-gora')
  await page.getByTestId('clean-all-safe').check()
  await expect(page.getByTestId('clean-temp-box')).toBeChecked()
  await expect(page.getByTestId('clean-chrome-cookies-box')).not.toBeChecked()
  // Where it lies is said before anything is opened (D9).
  await expect(page.getByTestId('clean-chrome-cache-where')).toContainText(`${LOCAL}\\Google\\Chrome\\User Data\\Default\\`)
  await expect(page.getByTestId('clean-temp-where')).toHaveText(/^C:\\Users\\Test\\AppData\\Local\\Temp [\d\s]+rzeczy w tym folderze i jeszcze 1\smiejsce$/)
  await expect(page.locator('[data-testid^="clean-details-"]')).toHaveCount(0)
  await shot(page, 'czyszczenie')
  await page.getByTestId('shelf-nie-ruszac').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('shelf-nie-ruszac').getByRole('checkbox')).toHaveCount(0)
  await shot(page, 'czyszczenie-nie-ruszac')
  await page.getByTestId('clean-all-safe').uncheck()

  const size = await plain(page.getByTestId('clean-chrome-cache-size'))
  expect(size).toBe('3,0 GB')
  await page.getByTestId('clean-chrome-cache-box').check()
  await page.getByTestId('clean-chrome-cache-more').click()
  await expect(page.getByTestId('clean-details-chrome-cache')).toContainText('support.google.com')
  await expect(page.getByTestId('clean-places')).toContainText('Cache_Data')
  await shot(page, 'czyszczenie-szczegoly')
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-back')).toContainText('Do kwarantanny trafi')
  await expect(page.getByTestId('clean-confirm-gone')).toHaveCount(0)
  await shot(page, 'czyszczenie-pytanie')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done')).toContainText('Do kwarantanny trafiło 3,0')
  await shot(page, 'czyszczenie-wynik')
  // What lies in the quarantine is no longer something to clean.
  await expect(page.getByTestId('clean-chrome-cache-box')).toHaveCount(0)
  await page.getByTestId('clean-undo').click()
  await expect(page.getByTestId('toast').last()).toContainText('Przywrócono')
  await expect(page.getByTestId('clean-chrome-cache-size')).toHaveText(/3,0\sGB/)
  expect(errors).toEqual([])
  await app.close()
})

test('pytanie mierzy miejsca na dysku od nowa: świeża liczba, a to, co zmieniło się po skanie, zostaje z powodem', async () => {
  const { app, page, errors } = await cleaning({}, { [`${LOCAL}\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data`]: { bytes: 4 * GB, files: 12, newest: Date.now() - 1000 }, 'C:\\Windows\\MEMORY.DMP': { bytes: 2 * GB, files: 1, newest: Date.now() - DAY }, 'C:\\Windows\\SoftwareDistribution\\Download\\aktualizacja_01.cab': { error: 'Plik jest otwarty.' } })
  await page.getByTestId('clean-chrome-cache-box').check()
  await page.getByTestId('clean-windows-update-box').check()
  await expect(page.getByTestId('clean-chrome-cache-size')).toHaveText(/3,0\sGB/)
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-rows')).toContainText(/4,0\sGB/)
  await expect(page.getByTestId('clean-confirm-dropped')).toContainText('aktualizacja_01.cab')
  await expect(page.getByTestId('clean-confirm-dropped')).toContainText('Plik jest otwarty.')
  await shot(page, 'czyszczenie-swiezo')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText(/Do kwarantanny: 12\splików, 4,0\sGB/)
  expect(errors).toEqual([])
  await app.close()
})

test('o rzeczy, której los jest nieznany, wynik nie mówi, że została na miejscu', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_LOST: 'Cache_Data' })
  await page.getByTestId('clean-chrome-cache-box').check()
  await page.getByTestId('clean-go').click()
  await page.getByTestId('clean-confirm-go').click()
  const done = page.getByTestId('clean-done')
  await expect(done.getByTestId('clean-done-unsure')).toContainText('Cache_Data')
  await expect(done).not.toContainText('na miejscu')
  await shot(page, 'czyszczenie-nie-wiadomo')
  await shotBig(app, page, 'czyszczenie-nie-wiadomo')
  expect(errors).toEqual([])
  await app.close()
})

test('pomocnik pada w połowie partii: okno mówi, że sprawdza, a potem co poszło i co zostało', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_DIES_MS: '5000' })
  await page.getByTestId('clean-temp-box').check()
  await page.getByTestId('clean-go').click()
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-progress')).toContainText('Pomocnik przerwał pracę. Trwa sprawdzanie, co już zostało zrobione.')
  await expect(page.getByTestId('clean-stop')).toBeEnabled()
  await shot(page, 'czyszczenie-czekanie')
  await shotBig(app, page, 'czyszczenie-czekanie')
  const done = page.getByTestId('clean-done')
  await expect(done.getByTestId('clean-done-rows')).toContainText('Do kwarantanny:', { timeout: 30_000 })
  await expect(done.getByTestId('clean-done-rows')).toContainText('Zostało na miejscu:')
  await expect(done.getByTestId('clean-done-unsure')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('pomocnik nie wraca: „Przerwij” kończy czekanie, a wynik liczy osobno to, o czym nie wiadomo', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_DIES_MS: '600000' })
  await page.getByTestId('clean-temp-box').check()
  await page.getByTestId('clean-go').click()
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-progress')).toContainText('Trwa sprawdzanie, co już zostało zrobione.')
  await page.getByTestId('clean-stop').click()
  const done = page.getByTestId('clean-done')
  // The first part was broken off; the others were never sent, so they did stay.
  const says = (await done.getByTestId('clean-done-rows').innerText()).replace(/\u00a0/g, ' ')
  const [, stayed, lost] = /Zostało na miejscu: (\d+) pozycji\. Nie wiadomo, gdzie leży: (\d+) pozycji\./.exec(says)!
  expect([Number(stayed) + Number(lost), Number(lost) < Number(stayed)]).toEqual([738, true])
  await expect(done.getByTestId('clean-done-lost')).toContainText(`Nie wiadomo, gdzie to leży: ${lost}\u00a0pozycji.`)
  await expect(done.getByTestId('clean-to-bin')).toBeVisible()
  await shot(page, 'czyszczenie-nie-wraca')
  await shotBig(app, page, 'czyszczenie-nie-wraca')
  expect(errors).toEqual([])
  await app.close()
})

test('dymki nie zasłaniają przycisków ani tytułu otwartego okna i dają się zamknąć myszą i klawiaturą', async () => {
  const { app, page, errors } = await cleaning({ ...TWO_LOST, RS_FAKE_DIES_MS: '600000' })
  await twoErrors(page)
  await page.getByTestId('nav-clean').click()
  await page.getByTestId('clean-all-safe').check()
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-go')).toBeEnabled()
  await toastsBesideWindow(app, page, 'dymek-pytanie')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-progress')).toContainText('Trwa sprawdzanie, co już zostało zrobione.')
  await page.getByTestId('clean-stop').click()
  await expect(page.getByTestId('clean-done')).toBeVisible()
  await expect(page.getByTestId('toast')).toHaveCount(2)
  await toastsBesideWindow(app, page, 'dymek-okno')
  await page.getByTestId('toast-close').last().click()
  await expect(page.getByTestId('toast')).toHaveCount(1)
  await expect(page.getByTestId('clean-done')).toBeFocused()
  // From the last button of the window Tab goes on to the messages and Shift+Tab comes back.
  await page.getByTestId('clean-to-bin').focus()
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('toast-close')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByTestId('clean-to-bin')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('toast')).toHaveCount(0)
  await expect(page.getByTestId('clean-done')).toBeFocused()
  expect(errors).toEqual([])
  await app.close()
})

test('długie liczenie przed pytaniem ma licznik i da się schować', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_MEASURE_MS: '2500' })
  await page.getByTestId('clean-chrome-cache-box').check()
  await page.getByTestId('clean-temp-box').check()
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-measuring')).toContainText(/Sprawdzam na dysku, ile tego jest teraz: \d+ z \d+\./)
  await shot(page, 'czyszczenie-liczenie')
  await page.getByTestId('clean-hide').click()
  await expect(page.getByTestId('clean-strip')).toContainText('Sprawdzam na dysku')
  await shot(page, 'czyszczenie-liczenie-schowane')
  await expect(page.getByTestId('clean-confirm-go')).toHaveText(/^Wyczyść: /, { timeout: 15_000 })
  await page.getByRole('button', { name: 'Anuluj' }).click()
  await expect(page.getByTestId('clean-confirm')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('Pobrane: nie da się zaznaczyć całości, a pytanie pokazuje każdy zaznaczony plik', async () => {
  const { app, page, errors } = await cleaning()
  await expect(page.getByTestId('clean-downloads-box')).toHaveCount(0)
  await page.getByTestId('clean-downloads-more').click()
  const list = page.getByTestId('clean-pick')
  await expect(list).toContainText('obraz systemu testowego.iso')
  await expect(list.locator('input:checked')).toHaveCount(0)
  await expect(page.getByTestId('clean-details-downloads')).toContainText('Nie wiadomo, kiedy te pliki były otwierane, więc wiek liczy się od ostatniej zmiany.')
  await expect(list).toContainText('zmienione')
  // 95 days old: gone from the list when the age is half a year, and its tick with it.
  await list.getByLabel('Zaznacz: kopia zdjęć od rodziny.zip').check()
  await expect(page.getByTestId('clean-downloads-picked')).toContainText(/1\spozycja, 4,9\sGB/)
  await expect(page.getByTestId('clean-days-value')).toHaveText(/90\sdni/)
  await page.getByTestId('clean-days').fill('180')
  await expect(list).not.toContainText('kopia zdjęć od rodziny.zip')
  await expect(page.getByTestId('clean-downloads-picked')).toHaveCount(0)
  await expect(page.getByTestId('clean-go')).toBeDisabled()
  await list.getByLabel('Zaznacz: instalator edytora.exe').check()
  await list.getByLabel('Zaznacz: sterowniki.zip').check()
  await page.getByTestId('clean-details-downloads').scrollIntoViewIfNeeded()
  await shot(page, 'czyszczenie-pobrane')
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-items').getByTestId('path-row')).toHaveCount(2)
  await expect(page.getByTestId('clean-confirm-items')).toContainText(`${DOWNLOADS}\\sterowniki.zip`)
  await shot(page, 'czyszczenie-pobrane-pytanie')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText(/Do kwarantanny: 2\spliki, 1,4\sGB/)
  await page.getByTestId('clean-done').getByRole('button', { name: 'Zamknij', exact: true }).click()
  await expect(list).not.toContainText('sterowniki.zip')
  // The age is kept as other filters are.
  await page.reload()
  await page.getByTestId('nav-clean').click()
  await page.getByTestId('clean-downloads-more').click()
  await expect(page.getByTestId('clean-days-value')).toHaveText(/180\sdni/)
  expect(errors).toEqual([])
  await app.close()
})

test('Pobrane na dysku, na którym Windows zapisuje otwarcia: data otwarcia', async () => {
  const { app, page } = await cleaning({}, {}, true)
  await page.getByTestId('clean-downloads-more').click()
  await expect(page.getByTestId('clean-details-downloads')).toContainText('Wiek liczy się od ostatniego otwarcia')
  await expect(page.getByTestId('clean-pick')).toContainText('otwarte')
  await app.close()
})

test('otwarty program: poza sumą, prośba o zamknięcie, potem osobne pytanie o wymuszenie', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_APPS: JSON.stringify([{ ...CHROME, stubborn: true }]) })
  await expect(page.getByTestId('clean-chrome-cache-running')).toContainText('Otwarty jest program: Chrome.')
  await page.getByTestId('clean-chrome-cache-box').check()
  await expect(page.getByTestId('clean-waiting')).toContainText('Pominięte teraz: Pamięć podręczna Chrome (otwarty jest program: Chrome).')
  await expect(page.getByTestId('clean-go')).toBeDisabled()
  await page.getByTestId('clean-windows-update-box').check()
  await expect(page.getByTestId('clean-chosen')).toContainText(/1\skategoria/)
  await shot(page, 'czyszczenie-otwarty')
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-rows').getByTestId('path-row')).toHaveCount(1)
  await page.getByTestId('clean-confirm').getByRole('button', { name: 'Anuluj' }).click()

  await expect(page.getByTestId('clean-chrome-cache-close')).toHaveText(/^Zamknij Chrome \(5\sokien\)$/)
  await page.getByTestId('clean-chrome-cache-close').click()
  await expect(page.getByTestId('clean-force')).toContainText('To, czego program nie zapisał, przepadnie.', { timeout: 15_000 })
  await shot(page, 'czyszczenie-wymus')
  await page.getByRole('button', { name: 'Zostaw go' }).click()
  await expect(page.getByTestId('clean-chrome-cache-running')).toBeVisible()
  await page.getByTestId('clean-chrome-cache-close').click()
  await page.getByTestId('clean-force-go').click({ timeout: 15_000 })
  await expect(page.getByTestId('toast').last()).toContainText('Program Chrome jest zamknięty.')
  await expect(page.getByTestId('clean-chrome-cache-running')).toHaveCount(0)
  await expect(page.getByTestId('clean-waiting')).toHaveCount(0)
  await expect(page.getByTestId('clean-chosen')).toContainText(/2\skategorie/)
  expect(errors).toEqual([])
  await app.close()
})

test('„Przerwij” zatrzymuje całe czyszczenie, także gdy pierwsza kategoria jest jedną rzeczą', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_BIN_MS: '1500' })
  for (const id of ['chrome-cache', 'windows-update', 'windows-old']) await page.getByTestId(`clean-${id}-box`).check()
  await page.getByTestId('clean-go').click()
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-progress')).toContainText('przenoszę do kwarantanny')
  await shot(page, 'czyszczenie-trwa')
  await page.getByTestId('clean-stop').click()
  const rows = page.getByTestId('clean-done-rows').getByTestId('path-row')
  await expect(rows).toHaveCount(3, { timeout: 20_000 })
  await expect(rows.filter({ hasText: 'Przerwano, zanim przyszła na to kolej.' })).toHaveCount(2)
  expect(errors).toEqual([])
  await app.close()
})

test('program chroniony nie ma przycisku zamknięcia, a „nie wiadomo, czy otwarty” też znaczy pominięcie', async () => {
  const guarded = await cleaning({ RS_FAKE_APPS: JSON.stringify([{ ...CHROME, guarded: true }]) })
  await expect(guarded.page.getByTestId('clean-chrome-cache-running')).toContainText('To program chroniony: zamknij go samodzielnie.')
  await expect(guarded.page.getByTestId('clean-chrome-cache-close')).toHaveCount(0)
  await guarded.app.close()
  const { app, page } = await cleaning({ RS_FAKE_APPS: 'fail' })
  await expect(page.getByTestId('clean-gap')).toContainText('Nie udało się sprawdzić, które programy są otwarte')
  await expect(page.getByTestId('clean-chrome-cache-running')).toContainText('Nie wiadomo, czy ten program jest otwarty')
  await app.close()
})

test('Kosz i składniki Windowsa: bez cofnięcia, za zgodą, a wolne miejsce tylko zmierzone', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_FREED: String(2 * GB) })
  await expect(page.getByTestId('clean-component-store-size')).toHaveText('nie wiadomo')
  await expect(page.getByTestId('clean-component-store')).toContainText('Ile się zwolni, wiadomo dopiero po sprzątaniu')
  // D: is in the computer and has no scan: the number is not of every bin. N: has none to count.
  await expect(page.getByTestId('clean-recycle-bin-partial')).toHaveText('Bez dysku D:, bo nie ma jego skanu. Bez dysku sieciowego N:, bo Windows nie ma na nim Kosza.')
  await page.getByTestId('clean-component-store-box').check()
  await page.getByTestId('clean-recycle-bin-box').check()
  await expect(page.getByTestId('clean-chosen')).toContainText('i więcej')
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-gone')).toContainText(/Bez cofnięcia: Zastąpione wersje składników Windowsa \(C:\\Windows\\WinSxS\): ile plików, nie wiadomo; Twój Kosz \(C:\\\$Recycle\.Bin\\S-1-[\d-]+\): \d+\splik\S*, .+\. Usuwa to Windows/)
  // Nothing of it goes to the quarantine, so there is one button and it says what it does.
  await expect(page.getByTestId('clean-confirm-erase')).toHaveCount(0)
  await expect(page.getByTestId('clean-confirm-go')).toHaveText(/^Usuń trwale: /)
  await shot(page, 'czyszczenie-kosz-pytanie')
  await expect(page.getByTestId('clean-confirm-back')).toHaveCount(0)
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText(/Wolnego miejsca jest więcej o 2,0\sGB/)
  // The journal has the same number (and no way back).
  await page.getByTestId('clean-done').getByRole('button', { name: 'Zamknij' }).click()
  await page.getByTestId('nav-quarantine').click()
  await page.getByRole('radio', { name: 'Dziennik' }).click()
  await expect(page.getByTestId('journal-table').getByTestId('table-row').filter({ hasText: 'Opróżniono Kosz' })).toContainText(/Czyszczenie.*2,0\sGB.*nie$/)
  expect(errors).toEqual([])
  await app.close()
})

test('poprzedni Windows: widać dysk, że to trwa i jak długo, a praca Windowsa w tle nie jest błędem', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_CLEAN_MS: '4000', RS_FAKE_CLEAN: 'going' })
  await expect(page.getByTestId('clean-windows-old')).toContainText('bez cofnięcia, za zgodą Windowsa, dysk C:')
  await page.getByTestId('clean-windows-old-box').check()
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-gone')).toContainText(/Poprzednia wersja Windowsa \(C:\\Windows\.old\): [\d\s]+\splik\S*, /)
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-progress')).toContainText(/Poprzednia wersja Windowsa: Windows pyta o zgodę, a potem sprząta sam.* Trwa to [23]\ss\./)
  await expect(page.getByTestId('clean-stop')).toBeDisabled()
  await shot(page, 'czyszczenie-windows-old')
  await expect(page.getByTestId('clean-done-rows')).toContainText('Windows nadal sprząta w tle. Ile zostało, zobaczysz po następnym skanie.')
  await expect(page.getByTestId('clean-done-rows').locator('.text-danger')).toHaveCount(0)
  await shot(page, 'czyszczenie-w-tle')
  expect(errors).toEqual([])
  await app.close()
})

test('miejsca administratora w kilku kategoriach: jedno pytanie Windowsa, zapowiedziane, a bez zgody wszystko zostaje', async () => {
  for (const deny of [false, true]) {
    const { app, page, errors } = await cleaning({ RS_FAKE_ADMIN: 'C:\\Windows', RS_FAKE_BIN_MS: '1200', ...(deny && { RS_FAKE_CONSENT: 'deny' }) })
    for (const id of ['windows-update', 'memory-dumps', 'chrome-cache']) await page.getByTestId(`clean-${id}-box`).check()
    await page.getByTestId('clean-go').click()
    await expect(page.getByTestId('clean-confirm-back')).toContainText('Windows zapyta o zgodę na końcu, o wszystkie kategorie razem.')
    if (!deny) await shot(page, 'czyszczenie-zgoda-pytanie')
    await page.getByTestId('clean-confirm-go').click()
    if (!deny) {
      await expect(page.getByTestId('clean-progress')).toContainText('Miejsca administratora: przenoszę do kwarantanny', { timeout: 15_000 })
      await expect(page.getByTestId('clean-stop')).toBeDisabled()
      await shot(page, 'czyszczenie-zgoda-trwa')
      // The work goes on while the person looks at another page, and its end comes there.
      await page.getByTestId('clean-hide').click()
      await expect(page.getByTestId('clean-strip')).toContainText(/przenoszę do kwarantanny|Windows pyta/)
      await shot(page, 'czyszczenie-schowane')
      await page.getByTestId('nav-disk').click()
      await expect(page.getByTestId('disk-C')).toBeVisible()
    }
    const rows = page.getByTestId('clean-done-rows').getByTestId('path-row')
    await expect(rows).toHaveCount(3, { timeout: 20_000 })
    await expect(rows.filter({ hasText: /Do kwarantanny: \d+\s/ })).toHaveCount(deny ? 1 : 3)
    if (deny) {
      await expect(page.getByTestId('clean-done-refused')).toContainText('a zgody Windowsa nie było. Zostaje na swoim miejscu.')
      await shot(page, 'czyszczenie-zgoda-odmowa')
    } else await expect(page.getByTestId('clean-done-refused')).toHaveCount(0)
    expect(errors).toEqual([])
    await app.close()
  }
})

test('„Usuń trwale” w czyszczeniu: jedna zgoda na wszystkie kategorie, a bez niej wszystko wraca na miejsce', async () => {
  for (const deny of [true, false]) {
    const { app, page, errors } = await cleaning(deny ? { RS_FAKE_CONSENT: 'deny' } : {})
    for (const id of ['chrome-cache', 'temp']) await page.getByTestId(`clean-${id}-box`).check()
    await page.getByTestId('clean-go').click()
    await expect(page.getByTestId('clean-confirm-where')).toContainText('Cache_Data')
    await expect(page.getByTestId('clean-confirm-erase')).toHaveText(/^Usuń trwale: /)
    if (!deny) await shot(page, 'czyszczenie-trwale-pytanie')
    await page.getByTestId('clean-confirm-erase').click()
    const rows = page.getByTestId('clean-done-rows').getByTestId('path-row')
    await expect(rows).toHaveCount(2, { timeout: 20_000 })
    if (deny) {
      await expect(rows.filter({ hasText: 'Pliki wróciły na swoje miejsce.' })).toHaveCount(2)
      // A „Nie” is an answer, not a failure.
      await expect(page.getByTestId('clean-done').getByRole('heading')).toHaveText('Nic nie zostało usunięte')
      await expect(page.getByTestId('clean-done').locator('.text-danger')).toHaveCount(0)
      await expect(page.getByTestId('clean-again')).toBeVisible()
    }
    else await expect(rows.filter({ hasText: /Usunięto trwale: \d+\s/ })).toHaveCount(2)
    await expect(page.getByTestId('clean-undo')).toHaveCount(0)
    await shot(page, deny ? 'czyszczenie-trwale-odmowa' : 'czyszczenie-trwale-wynik')
    await page.getByTestId('clean-done').getByRole('button', { name: 'Zamknij' }).click()
    if (deny) {
      await expect(page.getByTestId('clean-chrome-cache-size')).toHaveText(/3,0\sGB/)
      for (const id of ['chrome-cache', 'temp']) await expect(page.getByTestId(`clean-${id}-box`)).toBeChecked()
    }
    else await expect(page.getByTestId('clean-chrome-cache-box')).toHaveCount(0)
    await page.getByTestId('nav-quarantine').click()
    await expect(page.getByTestId('bin-table')).toHaveCount(0)
    expect(errors).toEqual([])
    await app.close()
  }
})

test('bez zgody Windowsa Kosz zostaje', async () => {
  const { app, page } = await cleaning({ RS_FAKE_CONSENT: 'deny' })
  await page.getByTestId('clean-recycle-bin-box').check()
  await page.getByTestId('clean-go').click()
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText('Nie wyrażono zgody w oknie Windowsa')
  await app.close()
})

test('„Do zrobienia” liczy bezpieczne pliki tak samo i prowadzi tutaj', async () => {
  const { app, page } = await cleaning()
  await page.getByTestId('nav-todo').click()
  const item = page.getByTestId('todo-miejsce').getByRole('listitem').filter({ hasText: 'Bezpieczne pliki do wyczyszczenia' })
  await expect(item).toBeVisible()
  await item.getByRole('button').first().click()
  await expect(page.getByTestId('shelf-bezpieczne')).toBeVisible()
  await app.close()
})
