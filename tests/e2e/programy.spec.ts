/** „Programy”: the list with its honest unknowns, the threshold, „Zostaw”, the program's own uninstaller and what stays. */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { launch, test } from './app'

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


/** The made-up computer with programs, a disk to scan and data folders one of the programs leaves behind. */
function computer(extra: Record<string, string> = {}): Record<string, string> {
  const dir = mkdtempSync(join(tmpdir(), 'rs-e2e-prog-'))
  const scan = join(dir, 'scan.rss')
  const sample = sampleScan({ now: Date.now(), browser: true })
  writeFileSync(scan, sample.bytes)
  for (const at of ['Local', 'Roaming']) mkdirSync(join(dir, at, 'Stary Odtwarzacz'), { recursive: true })
  return { RS_FAKE_PROGRAMS: '1', RS_FAKE_SCAN: scan, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]), USERPROFILE: 'C:\\Users\\Test', LOCALAPPDATA: join(dir, 'Local'), APPDATA: join(dir, 'Roaming'), ...extra }
}

const small = (app: ElectronApplication): Promise<void> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
const sideways = (page: Page): Promise<string[]> =>
  page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => e.scrollWidth > e.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)).map((e) => e.outerHTML.slice(0, 120)))

const table = (page: Page): Locator => page.getByTestId('programs-table')
const row = (page: Page, name: string): Locator => table(page).getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })
const toasts = (page: Page): Locator => page.getByTestId('toast').filter({ hasNotText: 'jest gotowy' })
const total = (page: Page): Locator => page.getByTestId('unused-total')

async function openPrograms(env: Record<string, string>) {
  const launched = await launch({ env })
  await small(launched.app)
  await launched.page.getByTestId('nav-programs').click()
  return launched
}

async function scanFirst(page: Page): Promise<void> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  await page.getByTestId('nav-programs').click()
}

test('lista: rozmiar ze skanu albo „nie wiadomo”, ta sama liczba co w „Dysku”, filtry, szukanie i próg', async () => {
  const { app, page, errors } = await openPrograms(computer())
  await expect(row(page, 'Edytor Grafiki 4.2').getByTestId('row-size')).toHaveText('nie wiadomo')
  await scanFirst(page)
  const size = await row(page, 'Edytor Grafiki 4.2').getByTestId('row-size').innerText()
  expect(size).toMatch(/GB|MB/)
  await expect(row(page, 'Edytor Grafiki 4.2').getByTestId('row-state')).toHaveText('nieużywany')
  await expect(row(page, 'Pakiet Biurowy').getByTestId('row-state')).toHaveText('używany')
  await expect(row(page, 'Wiadomości').getByTestId('row-state')).toHaveText('nie wiadomo')
  await expect(total(page)).toContainText('Nieużywane: 4 programy')
  await expect(page.getByTestId('programs-about')).toContainText('Lista może być niepełna.')
  await row(page, 'Edytor Grafiki 4.2').click()
  await shot(page, 'programy')
  expect(await sideways(page)).toEqual([])

  // The same folder has the same size on the disk page.
  await page.getByTestId('program-disk').click()
  await expect(page.getByTestId('folders-table').getByTestId('table-row').filter({ hasText: 'Edytor Grafiki' }).getByTestId('row-size')).toHaveText(size)
  await page.getByTestId('nav-programs').click()

  // A long name stays on its row and is whole below it.
  await row(page, 'Kreślarz – rysunek techniczny dla studentów, wydanie rozszerzone z biblioteką części').click()
  await expect(page.getByTestId('program-facts')).toContainText('to nie jest pomiar')
  await row(page, 'Wiadomości').click()
  await expect(page.getByTestId('program-builtin')).toContainText('pobrać ponownie ze Sklepu Microsoft')
  await shot(page, 'programy-wbudowany')
  await row(page, 'Sterownik drukarki testowej').click()
  await expect(page.getByTestId('program-facts')).toContainText('terownik')

  await page.getByTestId('programs-search').fill('studio')
  await expect(table(page).getByTestId('table-row')).toHaveCount(2)
  await page.getByTestId('programs-search').fill('czegoś takiego nie ma')
  await expect(page.getByTestId('programs-empty')).toContainText('Nic nie pasuje')
  await page.getByRole('button', { name: 'Pokaż wszystkie' }).click()

  await page.getByRole('radio', { name: 'Nieużywane (4)' }).click()
  await expect(table(page).getByTestId('table-row')).toHaveCount(4)
  await page.getByTestId('months').focus()
  for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('months-value')).toContainText('12')
  await expect(total(page)).toContainText('Nieużywane: 2 programy')
  // The threshold is a setting: it is the same after leaving the page.
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('nav-programs').click()
  await expect(page.getByTestId('months-value')).toContainText('12')
  expect(errors).toEqual([])
  await app.close()
})

test('„Zostaw” z powodem i cofnięciem; „Do zrobienia” liczy to samo', async () => {
  const { app, page, errors } = await openPrograms(computer())
  await scanFirst(page)
  await expect(total(page)).toContainText('Nieużywane: 4 programy')
  const sum = /na dysku ([^.]*\s[KMGT]B)/.exec(await total(page).innerText())![1]!

  await page.getByTestId('nav-todo').click()
  const todo = page.getByTestId('todo-item').filter({ hasText: 'Nieużywane programy: 4' })
  await expect(todo.getByTestId('todo-amount')).toHaveText(sum)
  await shot(page, 'do-zrobienia-programy')
  await todo.click()
  await expect(table(page).getByTestId('table-row')).toHaveCount(4)

  await row(page, 'Stary Odtwarzacz').click()
  await page.getByTestId('program-keep').click()
  await page.getByTestId('keep-dialog').getByLabel('na studia').check()
  await shot(page, 'programy-zostaw')
  await page.getByTestId('keep-confirm').click()
  await expect(toasts(page)).toContainText('Zostawiono „Stary Odtwarzacz” (na studia).')
  await expect(total(page)).toContainText('Nieużywane: 3 programy')
  await toasts(page).getByTestId('toast-action').click()
  await expect(total(page)).toContainText('Nieużywane: 4 programy')
  expect(errors).toEqual([])
  await app.close()
})

test('odinstalowanie: pytanie bez cofnięcia, czekanie, a resztki tylko po zaznaczeniu', async () => {
  const { app, page, errors } = await openPrograms(computer({ RS_FAKE_UNINSTALL_MS: '2500' }))
  await row(page, 'Stary Odtwarzacz').click()
  await page.getByTestId('program-uninstall').click()
  const ask = page.getByTestId('uninstall-dialog')
  await expect(ask).toContainText('Bez cofnięcia.')
  await expect(ask.getByRole('button', { name: 'Anuluj' })).toBeFocused()
  await shot(page, 'programy-odinstaluj')
  await page.getByTestId('uninstall-confirm').click()
  await expect(page.getByTestId('uninstalling')).toContainText('Trwa odinstalowanie „Stary Odtwarzacz”: dokończ w oknie deinstalatora.')
  await row(page, 'Pakiet Biurowy').click()
  await expect(page.getByTestId('program-uninstall')).toBeDisabled()
  await expect(page.getByTestId('uninstall-block')).toContainText('po jednym')
  await shot(page, 'programy-trwa')

  const done = page.getByTestId('finished-dialog')
  await expect(done).toContainText('Odinstalowano „Stary Odtwarzacz”')
  await expect(done.getByTestId('leftover')).toHaveCount(2)
  for (const box of await done.getByRole('checkbox').all()) await expect(box).not.toBeChecked()
  await expect(done.getByTestId('leftovers-move')).toBeDisabled()
  await done.getByRole('checkbox').first().check()
  await expect(done.getByTestId('leftovers-move')).toHaveText('Przenieś do kwarantanny: 150 MB')
  await shot(page, 'programy-resztki')
  await done.getByTestId('leftovers-move').click()
  await expect(done).toHaveCount(0)
  await expect(toasts(page)).toContainText('Przeniesiono do kwarantanny: „Stary Odtwarzacz”, 150 MB.')
  await expect(row(page, 'Stary Odtwarzacz')).toHaveCount(0)

  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-table')).toContainText('Stary Odtwarzacz')
  expect(errors).toEqual([])
  await app.close()
})

test('przeglądarka: jej profil jest na liście niezaznaczony, z ostrzeżeniem o hasłach, a przed usunięciem jest pytanie', async () => {
  const env = computer({ RS_FAKE_BROWSER: '1' })
  // Paths are joined with a backslash, which on Linux is a letter of the name like any other.
  const local = `${env.LOCALAPPDATA}\\AppData\\Local`
  mkdirSync(join(local, 'Google'), { recursive: true })
  mkdirSync(join(`${local}\\Google`, 'Chrome'), { recursive: true })
  const { app, page, errors } = await openPrograms({ ...env, LOCALAPPDATA: local })
  await small(app)
  await row(page, 'Google Chrome').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  const done = page.getByTestId('finished-dialog')
  await expect(done.getByTestId('leftover')).toHaveCount(1)
  await expect(done.getByTestId('leftover-browser')).toContainText('hasła, historia i zakładki')
  await expect(done.getByRole('checkbox')).not.toBeChecked()
  await shot(page, 'programy-przegladarka')
  await shotBig(app, page, 'programy-przegladarka')
  await done.getByRole('checkbox').check()
  await done.getByTestId('leftovers-move').click()
  const ask = page.getByTestId('browser-dialog')
  await expect(ask.getByTestId('browser-folders')).toContainText('Chrome')
  await expect(ask.getByRole('button', { name: 'Anuluj' })).toBeFocused()
  await shot(page, 'programy-przegladarka-pytanie')
  await shotBig(app, page, 'programy-przegladarka-pytanie')
  await ask.getByTestId('browser-confirm').click()
  await expect(toasts(page)).toContainText('Przeniesiono do kwarantanny: „Chrome”')
  expect(errors).toEqual([])
  await app.close()
})

test('odinstalowanie bez śladów nie obiecuje, że nic nie zostało', async () => {
  const { app, page } = await openPrograms(computer())
  await row(page, 'Pakiet Biurowy').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  await expect(page.getByTestId('finished-dialog')).toContainText('Jego dane mogły zostać pod inną nazwą albo w folderze wydawcy.')
  await shot(page, 'programy-nic-nie-znaleziono')
  await app.close()
})

test('„Zostaw” i próg nie czekają na nowy odczyt listy', async () => {
  const { app, page, errors } = await openPrograms(computer({ RS_FAKE_PROGRAMS_MS: '5000' }))
  await row(page, 'Edytor Grafiki 4.2').click({ timeout: 15_000 })
  await page.getByTestId('program-keep').click()
  await page.getByTestId('keep-dialog').getByLabel('na studia').check()
  await page.getByTestId('keep-confirm').click()
  await expect(toasts(page)).toContainText('Zostawiono „Edytor Grafiki 4.2”', { timeout: 2500 })
  await expect(total(page)).toContainText('Nieużywane: 3 programy', { timeout: 2500 })
  expect(errors).toEqual([])
  await app.close()
})

test('„Nie czekaj dalej” kończy samo czekanie, a folderów bez pomiaru nie da się usunąć', async () => {
  const { app, page, errors } = await openPrograms(computer({ RS_FAKE_UNINSTALL_MS: '60000', RS_FAKE_UNINSTALL_START_MS: '1000' }))
  await row(page, 'Stary Odtwarzacz').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  const strip = page.getByTestId('uninstalling')
  await expect(strip).toContainText('Przygotowuję deinstalator')
  await expect(page.getByTestId('stop-waiting')).toHaveCount(0)
  await expect(strip).toContainText('dokończ w oknie deinstalatora')
  await shot(page, 'programy-nie-czekaj')
  await page.getByTestId('stop-waiting').click()
  const done = page.getByTestId('finished-dialog')
  await expect(done).toContainText('Deinstalator programu „Stary Odtwarzacz” może nadal działać')
  await expect(done).toContainText('Nie wiadomo, czy deinstalator skończył')
  await expect(strip).toHaveCount(0)
  await shot(page, 'programy-nie-wiadomo')
  await done.getByRole('button', { name: 'Zamknij' }).click()
  await expect(row(page, 'Stary Odtwarzacz')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()

  const other = await openPrograms(computer({ RS_FAKE_MEASURE_FAIL: '1' }))
  await row(other.page, 'Stary Odtwarzacz').click()
  await other.page.getByTestId('program-uninstall').click()
  await other.page.getByTestId('uninstall-confirm').click()
  const left = other.page.getByTestId('finished-dialog')
  await expect(left.getByTestId('leftover-unmeasured')).toHaveCount(2)
  await expect(left.getByTestId('leftover-unmeasured').first()).toContainText('nie wiadomo')
  await expect(left.getByRole('checkbox')).toHaveCount(0)
  await expect(left.getByTestId('leftovers-move')).toHaveCount(0)
  await shot(other.page, 'programy-bez-pomiaru')
  await left.getByTestId('leftovers-recheck').click()
  await expect(left.getByTestId('leftover')).toHaveCount(2)
  await expect(left.getByTestId('leftover-unmeasured')).toHaveCount(0)
  expect(other.errors).toEqual([])
  await other.app.close()
})

test('gra ze Steama: po powrocie z jego okna widać, co po niej zostało', async () => {
  const env = computer()
  mkdirSync(join(env.LOCALAPPDATA!, 'Gwiezdny Szlak'))
  const { app, page, errors } = await openPrograms(env)
  await row(page, 'Gwiezdny Szlak').click()
  await page.getByTestId('program-uninstall').click()
  await expect(page.getByTestId('uninstall-dialog')).toContainText('Otworzy się Steam i tam dokończysz odinstalowanie.')
  await page.getByTestId('uninstall-confirm').click()
  const done = page.getByTestId('finished-dialog')
  await expect(done).toContainText('Dokończ w bibliotece gier')
  await page.waitForTimeout(700)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(done).toContainText('Odinstalowano „Gwiezdny Szlak”')
  await expect(done.getByTestId('leftover')).toHaveCount(1)
  await shot(page, 'programy-steam-resztki')
  await expect(done.getByTestId('leftovers-erase')).toBeDisabled()
  await done.getByRole('checkbox').first().check()
  await expect(done.getByTestId('leftovers-erase')).toHaveText(/^Usuń trwale: /)
  await done.getByTestId('leftovers-erase').click()
  await expect(done).toHaveCount(0)
  await expect(toasts(page)).toContainText('Usunięto trwale:')
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByText('Gwiezdny Szlak')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('gra z biblioteki i deinstalator, który nic nie usunął', async () => {
  const { app, page } = await openPrograms(computer({ RS_FAKE_UNINSTALL: 'stays' }))
  await row(page, 'Gwiezdny Szlak').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  await expect(page.getByTestId('finished-dialog')).toContainText('Dokończ w bibliotece gier')
  await page.getByTestId('finished-dialog').getByRole('button', { name: 'Zamknij' }).click()

  await row(page, 'Stary Odtwarzacz').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  await expect(page.getByTestId('finished-dialog')).toContainText('„Stary Odtwarzacz” nadal jest zainstalowany')
  await expect(page.getByTestId('finished-dialog').getByTestId('leftover')).toHaveCount(0)
  await page.getByTestId('finished-dialog').getByRole('button', { name: 'Zamknij' }).click()

  await row(page, 'Przenośne Narzędzie').click()
  await expect(page.getByTestId('program-uninstall')).toBeDisabled()
  await expect(page.getByTestId('uninstall-block')).toContainText('nie ma deinstalatora')
  await app.close()
})

test('pusta lista, błąd i brak pomocnika', async () => {
  const empty = await openPrograms({})
  await expect(empty.page.getByTestId('programs-empty')).toContainText('nie ma żadnych programów')
  await shot(empty.page, 'programy-puste')
  expect(empty.errors).toEqual([])
  await empty.app.close()

  const failed = await openPrograms({ RS_FAKE_PROGRAMS: 'fail' })
  await expect(failed.page.getByTestId('programs-error')).toContainText('Lista programów Windowsa nie odpowiada.')
  await shot(failed.page, 'programy-blad')
  await failed.app.close()

  const bare = await openPrograms(computer({ RS_FAKE_HELPER: 'missing' }))
  await expect(bare.page.getByTestId('programs-about')).toContainText('Bez pomocnika nie widać części śladów')
  await shot(bare.page, 'programy-bez-pomocnika')
  expect(await sideways(bare.page)).toEqual([])
  await bare.app.close()
})

test('z widoku dysku: „Odinstaluj” od razu uruchamia deinstalator, a folder dostaje „usunięte”', async () => {
  const { app, page, errors } = await openPrograms(computer({ RS_FAKE_UNINSTALL_MS: '1500' }))
  await scanFirst(page)
  await page.getByTestId('nav-disk').click()
  const folder = (name: string): Locator => page.getByTestId('folders-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })
  const open = async (name: string): Promise<void> => {
    await folder(name).click()
    await page.keyboard.press('ArrowRight')
  }
  await folder('Program Files').click()
  // The shelf of all programs belongs to none of them.
  await expect(page.getByTestId('detail-uninstall')).toHaveCount(0)
  await open('Program Files')
  await folder('Edytor Grafiki').click()
  await expect(page.getByTestId('detail-facts')).toContainText('program: Edytor Grafiki 4.2')
  await shot(page, 'dysk-odinstaluj')
  await page.getByTestId('detail-uninstall').click()
  await expect(page.getByTestId('uninstall-dialog')).toHaveCount(0)
  await expect(page.getByTestId('uninstalling')).toContainText('Trwa odinstalowanie „Edytor Grafiki 4.2”')
  await expect(page.getByTestId('detail-uninstall')).toBeDisabled()
  await expect(page.getByTestId('finished-dialog')).toContainText('Odinstalowano „Edytor Grafiki 4.2”')
  await page.getByTestId('finished-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(folder('Edytor Grafiki')).toContainText('usunięte')
  await expect(page.getByTestId('detail-uninstall')).toHaveCount(0)

  // One that would go without a word of its own is asked about here first; from the menu too.
  await open('Program Files (x86)')
  await folder('Stary Odtwarzacz').click({ button: 'right' })
  await page.getByTestId('menu-uninstall-0').click()
  await expect(page.getByTestId('uninstall-dialog')).toContainText('Odinstalować „Stary Odtwarzacz”?')
  await page.getByTestId('uninstall-dialog').getByRole('button', { name: 'Anuluj' }).click()
  await expect(page.getByTestId('uninstalling')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('„Małe pliki”: skupiska z programem, z którego pochodzą, i usunięcie całego folderu', async () => {
  // The data folder of the made-up disk, not of this machine: that is where the cleaning looks.
  const { app, page, errors } = await openPrograms(computer({ LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }))
  await scanFirst(page)
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('views').getByText('Małe pliki', { exact: true }).click()
  const crowd = (name: string): Locator => page.getByTestId('crowds-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })
  await expect(crowd('Pamięć miniatur').getByTestId('row-owner')).toHaveText('Edytor Grafiki 4.2')
  await expect(crowd('Pamięć miniatur').getByTestId('row-files')).toHaveText(/^2.?400$/)
  await expect(crowd('Pamięć miniatur')).toContainText('losowe nazwy')
  await expect(crowd('3f9ac1').getByTestId('row-owner')).toHaveText('nie wiadomo')
  await expect(crowd('node_modules').getByTestId('row-owner')).toHaveText('kod i projekty')
  // What the cleaning empties anyway says so, and leads there with the details open.
  await expect(crowd('Cache_Data').getByTestId('row-owner')).toHaveText('Pamięć podręczna Edge')
  await expect(crowd('Cache_Data').getByTestId('row-category')).toHaveText('opróżni „Czyszczenie”')
  await expect(crowd('3f9ac1').getByTestId('row-category')).toHaveCount(0)
  await crowd('3f9ac1').click()
  await expect(page.getByTestId('detail-clean')).toHaveCount(0)
  await expect(page.getByTestId('crowds-sum')).toContainText('puste końcówki')
  await shot(page, 'dysk-male-pliki')
  expect(await sideways(page)).toEqual([])

  const size = await crowd('Pamięć miniatur').getByTestId('row-size').innerText()
  await crowd('Pamięć miniatur').click()
  await expect(page.getByTestId('detail-uninstall')).toBeEnabled()
  await page.getByTestId('detail-remove').click()
  const ask = page.getByTestId('remove-dialog')
  await expect(ask).toContainText('Dane programu „Edytor Grafiki 4.2”')
  await expect(ask).toContainText(size)
  await shot(page, 'dysk-male-pliki-usun')
  await page.getByTestId('remove-move').click()
  await expect(crowd('Pamięć miniatur')).toContainText('w kwarantannie')

  await crowd('Cache_Data').click()
  await page.getByTestId('detail-clean').click()
  await expect(page.getByTestId('clean-edge-cache-more')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('clean-edge-cache')).toBeInViewport()
  expect(errors).toEqual([])
  await app.close()
})

test('wbudowane osobno: tylko te, które da się odinstalować, i jak wrócić do nich', async () => {
  const { app, page, errors } = await openPrograms(computer())
  await page.getByTestId('programs-filter').getByText('Wbudowane (1)', { exact: true }).click()
  await expect(table(page).getByTestId('table-row')).toHaveCount(1)
  await expect(row(page, 'Wiadomości')).toContainText('wbudowany w Windowsa')
  await expect(page.getByTestId('programs-builtin')).toContainText('pobrać z powrotem ze Sklepu Microsoft')
  // Every filter in one line with the search, in the smallest window and with the numbers of a real computer.
  expect(
    await page.getByTestId('programs-filter').evaluate((el) => {
      const texts = Array.from(el.children, (c) => [c, c.innerHTML] as const)
      for (const [c] of texts) c.innerHTML = c.innerHTML.replace(/\d+/, '88').replace(/^(Nie wiadomo|Wszystkie) \(88/, '$1 (288')
      const middles = [el.previousElementSibling!, ...el.children].map((c) => c.getBoundingClientRect()).map((r) => Math.round((r.top + r.bottom) / 2))
      for (const [c, was] of texts) c.innerHTML = was
      return Math.max(...middles) - Math.min(...middles)
    })
  ).toBeLessThan(3)
  expect(await sideways(page)).toEqual([])
  await shot(page, 'programy-wbudowane')

  // With the last one gone the filter goes too, and the list is whole.
  await row(page, 'Wiadomości').click()
  await page.getByTestId('program-uninstall').click()
  await page.getByTestId('uninstall-confirm').click()
  await page.getByTestId('finished-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(page.getByTestId('programs-filter')).not.toContainText('Wbudowane')
  await expect(page.getByTestId('programs-filter').getByRole('radio', { name: /^Wszystkie/ })).toBeChecked()
  await expect(row(page, 'Pakiet Biurowy')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('gry osobno, a lista zapisuje się do pliku, który wybrał właściciel', async () => {
  const { app, page, errors } = await openPrograms(computer())
  await scanFirst(page)
  await page.getByTestId('nav-programs').click()
  await page.getByTestId('programs-filter').getByText(/^Gry \(\d+\)$/).click()
  await expect(row(page, 'Gwiezdny Szlak')).toContainText('SteamC:')
  await expect(row(page, 'Pakiet Biurowy')).toHaveCount(0)
  await shot(page, 'programy-gry')
  expect(await sideways(page)).toEqual([])

  // Given up in Windows' window: nothing is written and nothing is said.
  await app.evaluate(({ dialog }) => void (dialog.showSaveDialog = (async () => ({ canceled: true, filePath: '' })) as typeof dialog.showSaveDialog))
  await page.getByTestId('save-list').click()
  await expect(page.getByTestId('save-list')).toBeEnabled()
  await expect(toasts(page)).toHaveCount(0)

  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-csv-')), 'lista.csv')
  await app.evaluate(({ dialog }, path) => void (dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog), file)
  await page.getByTestId('save-list').click()
  await expect(toasts(page)).toContainText('Lista zapisana.')
  const lines = readFileSync(file, 'utf8').trimEnd().split('\r\n')
  expect(lines[0]).toBe('\ufeffNazwa;Wydawca;Wersja;Źródło;Folder;Rozmiar na dysku (bajty);Ostatnie użycie;Skąd wiadomo;Stan')
  expect(lines).toHaveLength(2)
  expect(lines[1]).toMatch(/^Gwiezdny Szlak;.*;Steam;C:\\XboxGames\\Gwiezdny Szlak;\d+;\d{4}-\d\d-\d\d \d\d:\d\d;biblioteka gier;nieużywany$/)
  expect(errors).toEqual([])
})

const ticks = (page: Page): Locator => page.getByTestId('programs-ticked')
const box = (page: Page, name: string): Locator => row(page, name).getByTestId('program-tick')

test('kolejka: zaznaczanie jak na innych listach, suma, a programy z ostrzeżeniem tylko pojedynczo', async () => {
  const { app, page, errors } = await openPrograms(computer({ RS_FAKE_OWN: '1' }))
  await scanFirst(page)
  await expect(ticks(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Nazwa i wydawca' }).click()
  const names = await table(page).getByTestId('row-name').allInnerTexts()
  expect(names.length).toBe(10)
  // Its own uninstaller would close the program in the middle of the queue.
  await expect(box(page, 'RegulatedSpace')).toBeDisabled()
  await expect(box(page, 'RegulatedSpace')).toHaveAttribute('title', /tylko osobno/)
  await expect(box(page, 'Przenośne Narzędzie')).toBeDisabled()

  // The boxes, Ctrl and the space bar choose one by one; a click elsewhere in a row takes nothing off.
  await box(page, 'Edytor Grafiki 4.2').click()
  await row(page, 'Stary Odtwarzacz').click({ modifiers: ['Control'] })
  await row(page, 'Nowy Notatnik').click()
  await page.keyboard.press('Space')
  await expect(ticks(page)).toContainText('Zaznaczone: 3')
  await row(page, 'Pakiet Biurowy').click()
  await expect(ticks(page)).toContainText('Zaznaczone: 3')
  await expect(page.getByTestId('ticked-sum')).toContainText('Rozmiaru 1 z nich nie wiadomo')
  await shot(page, 'kolejka-zaznaczone')
  expect(await sideways(page)).toEqual([])
  await box(page, 'Nowy Notatnik').click()
  await expect(page.getByTestId('ticked-sum')).not.toContainText('nie wiadomo')

  // What a filter hides is still counted, and it says so.
  await page.getByTestId('programs-search').fill('odtwarzacz')
  await expect(ticks(page)).toContainText('poza tą listą: 1')
  await page.getByTestId('programs-search').fill('')
  // The choice outlives another page.
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('nav-programs').click()
  await expect(ticks(page)).toContainText('Zaznaczone: 2')
  await page.getByTestId('programs-untick').click()
  await expect(ticks(page)).toHaveCount(0)

  // No size at all is „nie wiadomo” and never zero.
  await box(page, 'Nowy Notatnik').click()
  await expect(page.getByTestId('ticked-sum')).toHaveText('Zaznaczone: 1 · nie wiadomo')
  await page.getByTestId('programs-untick').click()

  // A range over the whole list leaves the driver out, and the one without an uninstaller.
  await row(page, names[0]!).click()
  await row(page, names.at(-1)!).click({ modifiers: ['Shift'] })
  await expect(ticks(page)).toContainText('Zaznaczone: 7')
  await expect(page.getByTestId('ticked-left-out')).toContainText('Bez 1')
  await expect(box(page, 'Sterownik drukarki testowej')).not.toBeChecked()
  await expect(box(page, 'Przenośne Narzędzie')).not.toBeChecked()
  await box(page, 'Sterownik drukarki testowej').click()
  await expect(ticks(page)).toContainText('Zaznaczone: 8')

  // A shorter range takes the place of the longer one, and what was ticked by hand stays.
  await page.getByTestId('programs-untick').click()
  await box(page, 'Sterownik drukarki testowej').click()
  await row(page, names[0]!).click()
  await row(page, names.at(-1)!).click({ modifiers: ['Shift'] })
  await expect(ticks(page)).toContainText('Zaznaczone: 8')
  await row(page, names[1]!).click({ modifiers: ['Shift'] })
  await expect(ticks(page)).toContainText('Zaznaczone: 3')
  await expect(box(page, 'Sterownik drukarki testowej')).toBeChecked()
  await row(page, names.at(-1)!).click({ modifiers: ['Shift'] })
  await expect(ticks(page)).toContainText('Zaznaczone: 8')

  // The question has all of them with their sizes, and the warning beside the one it is about.
  await page.getByTestId('programs-queue').click()
  const ask = page.getByTestId('queue-dialog')
  await expect(ask).toContainText(/Odinstalować po kolei: 8.programów\?/)
  await expect(ask).toContainText('Bez cofnięcia.')
  await expect(ask).toContainText('Gry z bibliotek są na końcu, po jednej')
  await expect(ask.getByTestId('queue-item').last()).toContainText('Otworzy okno programu Steam.')
  await expect(ask.getByRole('button', { name: 'Anuluj' })).toBeFocused()
  await expect(ask.getByTestId('queue-item')).toHaveCount(8)
  await expect(ask.getByTestId('queue-item').filter({ hasText: 'Sterownik drukarki testowej' })).toContainText('jakieś urządzenie może przestać działać')
  await expect(ask.getByTestId('queue-item').filter({ hasText: 'Nowy Notatnik' })).toContainText('nie wiadomo')
  await shot(page, 'kolejka-pytanie')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(ticks(page)).toContainText('Zaznaczone: 8')
  expect(errors).toEqual([])
  await app.close()
})

test('kolejka: błąd, rezygnacja i gra z biblioteki nie zatrzymują reszty, a na końcu jest jedno okno', async () => {
  const env = computer({ RS_FAKE_UNINSTALL_MS: '1200', RS_FAKE_UNINSTALL_FAIL: 'Nowy Notatnik', RS_FAKE_UNINSTALL_STAYS: 'Pakiet Biurowy' })
  mkdirSync(join(env.LOCALAPPDATA!, 'Edytor Grafiki'))
  const { app, page, errors } = await openPrograms(env)
  for (const name of ['Nowy Notatnik', 'Stary Odtwarzacz', 'Pakiet Biurowy', 'Gwiezdny Szlak', 'Edytor Grafiki 4.2']) await box(page, name).click()
  await page.getByTestId('programs-queue').click()
  await page.getByTestId('queue-confirm').click()
  const strip = page.getByTestId('uninstalling')
  await expect(strip).toContainText('Odinstalowanie po kolei, 1 z 5: Nowy Notatnik.')
  await expect(ticks(page)).toHaveCount(0)
  await expect(strip).toContainText('2 z 5: Stary Odtwarzacz.')
  await shot(page, 'kolejka-trwa')
  // Another page follows it, and nothing else can be uninstalled meanwhile.
  await page.getByTestId('nav-disk').click()
  await expect(strip).toContainText('3 z 5: Pakiet Biurowy.')
  await page.getByTestId('nav-programs').click()
  await row(page, 'Wiadomości').click()
  await expect(page.getByTestId('program-uninstall')).toBeDisabled()
  await box(page, 'Wiadomości').click()
  await expect(page.getByTestId('programs-queue')).toBeDisabled()
  expect(await page.evaluate(() => (globalThis as unknown as { rs: { programs: { uninstall(id: string): Promise<unknown> } } }).rs.programs.uninstall('win:Kreslarz'))).toMatchObject({ ok: false, code: 'zajete' })
  // The window loaded anew finds the queue where it is.
  await page.reload()
  await page.getByTestId('nav-programs').click()
  await expect(strip).toContainText(/[45] z 5/)

  // The game is the last, and the queue waits for it with the window of Steam open.
  await expect(strip).toContainText('5 z 5: Gwiezdny Szlak. Dokończ w oknie programu Steam.')
  await expect(page.getByTestId('queue-next')).toBeVisible()
  await shot(page, 'kolejka-biblioteka')

  const done = page.getByTestId('finished-dialog')
  await page.getByTestId('programs-search').focus()
  await expect(done).toContainText(/Odinstalowano 3 z 5.programów/)
  // It came by itself, perhaps in the middle of a word: a space presses nothing.
  await expect(done).toBeFocused()
  await page.keyboard.press('Space')
  const state = (name: string): Locator => done.getByTestId('queue-row').filter({ hasText: name })
  await expect(state('Nowy Notatnik')).toContainText('nie udało się')
  await expect(state('Nowy Notatnik')).toContainText('Nie ma pliku, który odinstalowuje ten program.')
  await expect(state('Stary Odtwarzacz')).toContainText('odinstalowany')
  await expect(state('Pakiet Biurowy')).toContainText('nadal zainstalowany')
  await expect(state('Edytor Grafiki 4.2')).toContainText('odinstalowany')
  await expect(state('Gwiezdny Szlak')).toContainText('odinstalowany')
  await expect(done.getByTestId('leftover')).toHaveCount(3)
  await expect(done.getByTestId('leftover').first()).toContainText('„Stary Odtwarzacz”:')
  for (const b of await done.getByRole('checkbox').all()) await expect(b).not.toBeChecked()
  await expect(done.getByTestId('leftovers-move')).toBeDisabled()
  await shot(page, 'kolejka-wynik')
  expect(await sideways(page)).toEqual([])
  for (const b of await done.getByRole('checkbox').all()) await b.check()
  await done.getByTestId('leftovers-move').click()
  await expect(done).toHaveCount(0)
  await expect(toasts(page).last()).toContainText('Przeniesiono do kwarantanny')
  await expect(row(page, 'Stary Odtwarzacz')).toHaveCount(0)
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-table').getByTestId('table-row')).toHaveCount(3)
  // It does not come back by itself, but it can be shown again, without the folders that are gone.
  await page.reload()
  await page.getByTestId('nav-programs').click()
  await expect(row(page, 'Pakiet Biurowy')).toBeVisible()
  await expect(page.getByTestId('queue-last')).toBeVisible()
  await expect(done).toHaveCount(0)
  await shot(page, 'kolejka-ostatni')
  await page.getByTestId('queue-last').click()
  await expect(done.getByTestId('queue-row')).toHaveCount(5)
  await expect(done.getByTestId('leftover')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('queue-last')).toBeFocused()
  expect(errors).toEqual([])
  await app.close()
})

test('kolejka: „Dalej” nie czeka na grę, która została w bibliotece', async () => {
  const { app, page } = await openPrograms(computer({ RS_FAKE_UNINSTALL: 'stays' }))
  for (const name of ['Gwiezdny Szlak', 'Pakiet Biurowy']) await box(page, name).click()
  await page.getByTestId('programs-queue').click()
  await page.getByTestId('queue-confirm').click()
  await expect(page.getByTestId('uninstalling')).toContainText('2 z 2: Gwiezdny Szlak. Dokończ w oknie programu Steam.')
  await page.getByTestId('queue-next').click()
  const done = page.getByTestId('finished-dialog')
  await expect(done.getByTestId('queue-row').filter({ hasText: 'Gwiezdny Szlak' })).toContainText('dokończ w bibliotece')
  await expect(done.getByTestId('queue-row').filter({ hasText: 'Pakiet Biurowy' })).toContainText('nadal zainstalowany')
  await app.close()
})

test('kolejka: „Zatrzymaj po tym programie” pomija resztę, a zamknięcie programu mówi, ile zostało', async () => {
  const { app, page } = await openPrograms(computer({ RS_FAKE_UNINSTALL_MS: '4000' }))
  for (const name of ['Nowy Notatnik', 'Pakiet Biurowy', 'Edytor Grafiki 4.2']) await box(page, name).click()
  await page.getByTestId('programs-queue').click()
  await page.getByTestId('queue-confirm').click()
  await expect(page.getByTestId('uninstalling')).toContainText('1 z 3')
  await app.evaluate(({ BrowserWindow, dialog }) => {
    const asked = globalThis as unknown as { asked: Electron.MessageBoxOptions[] }
    asked.asked = []
    dialog.showMessageBox = (async (_w: unknown, o: Electron.MessageBoxOptions) => (asked.asked.push(o), { response: 0, checkboxChecked: false })) as unknown as typeof dialog.showMessageBox
    BrowserWindow.getAllWindows()[0]!.close()
  })
  const asked = await app.evaluate(() => (globalThis as unknown as { asked: { message: string; detail: string }[] }).asked)
  expect(asked).toHaveLength(1)
  expect(asked[0]!.message).toContain('1 z 3, „Nowy Notatnik”')
  expect(asked[0]!.detail).toContain('zostaną na komputerze: 2.')

  await page.getByTestId('queue-stop').click()
  await expect(page.getByTestId('uninstalling')).toContainText(/Pominięte: 2.programy/)
  await expect(page.getByTestId('queue-stop')).toHaveCount(0)
  const done = page.getByTestId('finished-dialog')
  await expect(done).toContainText(/Odinstalowano 1 z 3.programów/)
  await expect(done.getByTestId('queue-row').filter({ hasText: 'pominięty' })).toHaveCount(2)
  await done.getByRole('button', { name: 'Zamknij' }).click()
  await expect(row(page, 'Pakiet Biurowy')).toBeVisible()
  await expect(row(page, 'Nowy Notatnik')).toHaveCount(0)
  await app.close()
})
