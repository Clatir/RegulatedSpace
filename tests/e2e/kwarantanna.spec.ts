/** „Kwarantanna”: what lies there, putting back, removal for good, the journal, and its line on „Do zrobienia”. */
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launch, test } from './app'

/** A picture for a look by eye, only when asked for: RS_SHOTS=<folder>. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}

const toasts = (page: Page): Locator => page.getByTestId('toast')
const rows = (page: Page): Locator => page.getByTestId('bin-table').getByTestId('table-row')
const FULL = { RS_FAKE_QUARANTINE: '1' }

const small = (app: ElectronApplication): Promise<void> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
/** Everything that would need scrolling sideways. */
const sideways = (page: Page): Promise<string[]> =>
  page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => e.scrollWidth > e.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)).map((e) => e.outerHTML.slice(0, 120)))

async function openBin(env: Record<string, string>) {
  const launched = await launch({ env })
  await small(launched.app)
  await launched.page.getByTestId('nav-quarantine').click()
  return launched
}

test('pusta kwarantanna mówi, skąd się coś w niej bierze, i prowadzi do „Dysku”', async () => {
  const { app, page, errors } = await openBin({})
  await expect(page.getByTestId('bin-empty')).toContainText('Nic nie znika stąd samo.')
  await shot(page, 'kwarantanna-pusta')
  await page.getByRole('radio', { name: 'Dziennik' }).click()
  await expect(page.getByTestId('journal-empty')).toBeVisible()
  await page.getByRole('radio', { name: 'Zawartość' }).click()
  await page.getByRole('button', { name: 'Przejdź do Dysku' }).click()
  await expect(page.getByTestId('disk-C')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('błąd odczytu to nie jest pusta kwarantanna', async () => {
  const { app, page } = await openBin({ RS_FAKE_BIN_FAIL: '1' })
  await expect(page.getByTestId('bin-error')).toContainText('nie wiadomo, co w niej leży. Folderu kwarantanny na dysku D: nie da się odczytać.')
  await expect(page.getByTestId('bin-empty')).toHaveCount(0)
  await shot(page, 'kwarantanna-blad')
  await app.close()
})

test('gotowe do usunięcia na górze, przywracanie i usuwanie z liczbami z przycisku', async () => {
  const { app, page, errors } = await openBin(FULL)
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 3 pozycje, 814 plików, 5,5 GB.')
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).nth(0).getByTestId('row-left')).toHaveText('gotowe do usunięcia')
  await expect(rows(page).nth(1).getByTestId('row-left')).toHaveText('gotowe do usunięcia')
  await expect(rows(page).nth(2).getByTestId('row-path')).toContainText('lot nad jeziorem.mp4')
  await expect(rows(page).nth(2).getByTestId('row-left')).toContainText('dni')
  await expect(page.getByTestId('bin-empty-ready')).toHaveText('Opróżnij gotowe do usunięcia: 1,5 GB…')
  await rows(page).nth(1).click()
  await expect(page.getByTestId('bin-details')).toContainText('Pozostałość po programie „Edytor Grafiki 3”')
  await shot(page, 'kwarantanna')
  expect(await sideways(page)).toEqual([])

  // Keyboard: space chooses, Delete asks, Esc and „Anuluj” take nothing.
  await page.keyboard.press(' ')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press(' ')
  await expect(page.getByTestId('bin-chosen')).toContainText('Zaznaczone: 2 pozycje, 4,3 GB')
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('purge-dialog').getByRole('button', { name: 'Anuluj' })).toBeFocused()
  await expect(page.getByTestId('purge-sum')).toHaveText('Liczba plików: 813. Rozmiar na dysku: 4,3 GB.')
  await shot(page, 'kwarantanna-usun-okno')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('purge-dialog')).toHaveCount(0)
  await expect(rows(page)).toHaveCount(3)

  await page.getByTestId('bin-all').uncheck().catch(() => undefined)
  await page.getByTestId('bin-all').check()
  await expect(page.getByTestId('bin-purge')).toHaveText('Usuń trwale: 5,5 GB…')
  await page.getByTestId('bin-all').uncheck()

  await page.getByTestId('bin-empty-ready').click()
  await expect(page.getByTestId('purge-paths').getByTestId('path-row')).toHaveCount(2)
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page)).toContainText('Usunięto trwale: 813 plików, 1,5 GB.')
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 1 pozycja, 1 plik, 4,0 GB.')
  await expect(page.getByTestId('bin-empty-ready')).toHaveCount(0)

  await rows(page).first().click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page).last()).toContainText('Przywrócono: 1 pozycja.')
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('bez zgody Windowsa nic nie znika; zajęta stara nazwa jest powiedziana', async () => {
  const { app, page } = await openBin({ ...FULL, RS_FAKE_CONSENT: 'deny', RS_FAKE_TAKEN: 'lot nad' })
  await page.getByTestId('bin-empty-ready').click()
  await page.getByTestId('purge-confirm').click()
  await expect(page.getByTestId('purge-error')).toContainText('zgod')
  // The button that had the focus is gone: the next Enter closes the window.
  await expect(page.getByTestId('purge-dialog').getByRole('button', { name: 'Zamknij' })).toBeFocused()
  await shot(page, 'kwarantanna-bez-zgody')
  await page.getByTestId('purge-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(rows(page)).toHaveCount(3)

  await rows(page).nth(2).click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page)).toContainText('Stara nazwa była zajęta, więc pod nową: D:\\Nagrania\\lot nad jeziorem (przywrócone).mp4')
  await app.close()
})

test('powrót w miejsce administratora: jedno okno zgody, a bez zgody rzecz zostaje w kwarantannie i jest powiedziane dlaczego', async () => {
  const refused = await openBin({ ...FULL, RS_FAKE_ADMIN: 'lot nad', RS_FAKE_CONSENT: 'deny' })
  await rows(refused.page).nth(2).click()
  await refused.page.getByTestId('row-restore').click()
  await expect(toasts(refused.page)).toContainText('Do tego miejsca może pisać tylko administrator komputera, a zgody Windowsa nie było. Zostaje w kwarantannie.')
  await expect(rows(refused.page)).toHaveCount(3)
  await refused.app.close()

  const { app, page, errors } = await openBin({ ...FULL, RS_FAKE_ADMIN: 'lot nad' })
  await rows(page).nth(2).click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page)).toContainText('Przywrócono: 1 pozycja.')
  await expect(rows(page)).toHaveCount(2)
  expect(errors).toEqual([])
  await app.close()
})

test('długa kwarantanna: wszystko na liście, postęp przywracania i „Przerwij”, a wybór zostaje przy tym, co zostało', async () => {
  const { app, page, errors } = await openBin({ RS_FAKE_BIN_MANY: '200', RS_FAKE_BIN_MS: '700', RS_FAKE_BIN_GAPS: 'Kwarantanny na dysku D: nie da się teraz odczytać.' })
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 200 pozycji, 200 plików, 200 MB.')
  await expect(page.getByTestId('bin-gaps')).toContainText('Kwarantanny na dysku D: nie da się teraz odczytać.')
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-restore').click()
  await expect(page.getByTestId('bin-progress')).toContainText('Przywracam: 40 z 200')
  await expect(page.getByTestId('bin-restore')).toBeDisabled()
  await shot(page, 'kwarantanna-postep')
  // The part that is on its way is twice the first one: that one went quickly.
  await page.getByTestId('bin-stop').click()
  await expect(page.getByTestId('bin-progress')).toContainText('Kończę bieżącą część')
  await expect(page.getByTestId('bin-progress')).toHaveCount(0)
  await expect(page.getByTestId('bin-sum')).toContainText('80 pozycji')
  await expect(page.getByTestId('bin-chosen')).toContainText('Zaznaczone: 80 pozycji')
  await expect(toasts(page).last()).toContainText('Przerwano. W kwarantannie zostało: 80 pozycji.')
  expect(errors).toEqual([])
  await app.close()
})

test('pomocnik zostaje, dopóki coś leży w kwarantannie', async () => {
  const { app, page, errors } = await openBin(FULL)
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await expect(page.getByTestId('helper-remove-full')).toContainText(/W kwarantannie leżą? 3\spozycje, 5,5\sGB\./)
  await expect(page.getByTestId('helper-remove-confirm')).toHaveCount(0)
  await shot(page, 'pomocnik-kwarantanna')
  await page.getByTestId('helper-remove-bin').click()
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-restore').click()
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await page.getByTestId('helper-remove-confirm').click()
  await expect(toasts(page).last()).toContainText('Pomocnik został usunięty.')
  expect(errors).toEqual([])
  await app.close()
})

test('dziennik: co, skąd, ile miejsca, czy da się cofnąć, i dalsze strony', async () => {
  const { app, page, errors } = await openBin({ ...FULL, RS_FAKE_JOURNAL: '450' })
  await page.getByRole('radio', { name: 'Dziennik' }).click()
  const table = page.getByTestId('journal-table')
  const line = (text: string): Locator => table.getByTestId('table-row').filter({ hasText: text })
  await expect(line('lot nad jeziorem.mp4')).toContainText('tak, z kwarantanny')
  await expect(line('Wyłączono „Gwiazdozbiór')).toContainText('tak, w „Co zamula”')
  await expect(line('arkusz.xlsx')).toContainText('nie udało się')
  await line('lot nad jeziorem.mp4').click()
  await shot(page, 'kwarantanna-dziennik')
  expect(await sideways(page)).toEqual([])
  await page.getByTestId('journal-restore').click()
  await expect(toasts(page)).toContainText('Przywrócono: 1 pozycja.')
  // The journal reads again: the move cannot be undone any more, and the restore has its own line.
  await expect(line('lot nad jeziorem.mp4').filter({ hasText: 'Do kwarantanny' })).toContainText('już nie')

  await table.getByTestId('table-row').first().click()
  await page.keyboard.press('End')
  await expect(line('stary plik 450.txt')).toBeVisible()
  await expect(page.getByTestId('journal-details')).toContainText('stary plik 450.txt')
  await page.keyboard.press('ArrowUp')
  await expect(page.getByTestId('journal-details')).toContainText('stary plik 449.txt')
  expect(errors).toEqual([])
  await app.close()
})

test('pole wyboru jest początkiem zakresu z Shiftem', async () => {
  const { app, page, errors } = await openBin({ RS_FAKE_BIN_MANY: '20' })
  await page.getByTestId('bin-tick').nth(3).click()
  await expect(page.getByTestId('bin-chosen')).toContainText('Zaznaczone: 1 pozycja')
  await rows(page).nth(5).click({ modifiers: ['Shift'] })
  await expect(page.getByTestId('bin-chosen')).toContainText('Zaznaczone: 3 pozycje')
  await page.getByTestId('bin-tick').nth(4).click()
  await expect(page.getByTestId('bin-chosen')).toContainText('Zaznaczone: 2 pozycje')
  expect(errors).toEqual([])
  await app.close()
})

test('„Do zrobienia” mówi, czego nie udało się sprawdzić', async () => {
  const { app, page } = await launch({ env: { RS_FAKE_PROGRAMS: 'fail', RS_FAKE_BIN_FAIL: '1' } })
  await page.getByTestId('nav-todo').click()
  const said = page.getByTestId('todo-unchecked')
  await expect(said).toContainText('Nie udało się sprawdzić programów. Lista programów Windowsa nie odpowiada.')
  await expect(said).toContainText('Nie udało się sprawdzić kwarantanny. Folderu kwarantanny na dysku D: nie da się odczytać.')
  await shot(page, 'do-zrobienia-niesprawdzone')
  await app.close()
})

test('„Do zrobienia”: gotowe do usunięcia na górze, z tą samą liczbą', async () => {
  const { app, page, errors } = await launch({ env: FULL })
  await small(app)
  await page.getByTestId('nav-todo').click()
  const first = page.getByTestId('todo-item').first()
  await expect(first).toContainText('Kwarantanna: gotowe do usunięcia 1,5 GB')
  await shot(page, 'do-zrobienia-kwarantanna')
  await first.click()
  await expect(page.getByTestId('bin-empty-ready')).toHaveText('Opróżnij gotowe do usunięcia: 1,5 GB…')
  expect(errors).toEqual([])
  await app.close()
})

test('pliki z nazwą poza kwarantanną: strona, pytanie i „Do zrobienia” obiecują tylko to, co na pewno wróci', async () => {
  const { app, page, errors } = await openBin({ ...FULL, RS_FAKE_SHARED: 'instalator' })
  await expect(page.getByTestId('bin-returns')).toHaveText('Wróci 4,3 GB. Reszta to 1 pozycja, 1,2 GB: tam są pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.')
  await rows(page).nth(0).click()
  await expect(page.getByTestId('bin-shared')).toContainText('miejsce nie wróci, dopóki one zostają')
  await shot(page, 'kwarantanna-inne-nazwy')
  await rows(page).nth(1).click()
  await expect(page.getByTestId('bin-shared')).toHaveCount(0)
  // The button keeps the size the service is held to.
  await expect(page.getByTestId('bin-empty-ready')).toHaveText('Opróżnij gotowe do usunięcia: 1,5 GB…')
  await page.getByTestId('bin-empty-ready').click()
  await expect(page.getByTestId('purge-returns')).toHaveText('Wróci 340 MB. Reszta to 1 pozycja, 1,2 GB: tam są pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.')
  await expect(page.getByTestId('purge-paths').getByTestId('path-row').filter({ hasText: 'instalator' })).toContainText('Ta sama treść ma inne nazwy')
  await shot(page, 'kwarantanna-inne-nazwy-okno')
  await page.keyboard.press('Escape')
  await page.getByTestId('nav-todo').click()
  const line = page.getByTestId('todo-item').first()
  await expect(line).toContainText('Kwarantanna: gotowe do usunięcia 340 MB')
  await expect(line).toContainText('Poza tą sumą: 1 pozycja, 1,2 GB.')
  await shot(page, 'do-zrobienia-inne-nazwy')
  await page.getByTestId('nav-quarantine').click()
  await page.getByTestId('bin-empty-ready').click()
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page).last()).toContainText('które mają jeszcze inne nazwy, nie wróci')
  expect(errors).toEqual([])
  await app.close()
})
