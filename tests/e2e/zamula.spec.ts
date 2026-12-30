/**
 * „Co zamula” against the stand-in agent with its made-up computer (tests/fakes/slow-data.mjs): every tab, every change
 * with its way back, and what is said when something is not known or not allowed.
 */
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { browserAddonsEnv } from '../helpers/browserAddons'
import { launch, test, type Launched } from './app'

async function slow(env: Record<string, string> = {}): Promise<Launched> {
  const run = await launch({ env })
  await run.page.getByTestId('nav-slow').click()
  await expect(run.page.getByTestId('slow-boot')).not.toContainText('Czytam')
  return run
}

const tab = (page: Page, name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).click()
const row = (page: Page, table: string, name: string): Locator => page.getByTestId(table).getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })

/**
 * The lists render only the rows on view: scrolls down from the top until the row is there. „Na żywo” sorts itself anew with
 * every reading, and a row may pass the view the other way: then once more from the top.
 */
async function find(page: Page, table: string, name: string): Promise<Locator> {
  const list = page.getByTestId(table)
  const found = row(page, table, name)
  await expect(list.getByTestId('table-row').first()).toBeVisible()
  for (let i = 0; i < 60 && !(await found.isVisible()); i++) {
    await list.evaluate((el, top) => (el.scrollTop = top ? 0 : el.scrollTop + 120), i % 20 === 0)
    await page.waitForTimeout(50)
  }
  await found.scrollIntoViewIfNeeded()
  return found
}
const toasts = (page: Page): Locator => page.getByTestId('toast')
const bar = (page: Page): Locator => page.getByTestId('slow-bar')
/** Pictures for a look by eye in the usual and in the smallest window, only when asked for: RS_SHOTS=<folder>. A menu is closed by a new size (`still`). */
async function shot({ app, page }: Launched, name: string, still = false): Promise<void> {
  if (!process.env.RS_SHOTS) return
  if (still) return void (await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` }))
  for (const [width, height] of [[1280, 800], [1000, 680]] as const) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size.width, size.height), { width, height })
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}-${width}.png` })
  }
}
const plain = async (locator: Locator): Promise<string> => (await locator.innerText()).replace(/\u00a0/g, ' ')

async function done(run: Launched): Promise<void> {
  expect(run.errors).toEqual([])
  await run.app.close()
}

test('czas startu na każdej karcie, a opis systemu tylko w „Diagnozie”', async () => {
  const run = await slow()
  const { page } = run
  await expect(page.getByTestId('slow-boot')).toContainText('pełny start')
  expect(await plain(page.getByTestId('slow-boot'))).toContain('1 min 11 s')
  await expect(page.getByTestId('startup-table')).toBeVisible()
  await expect(page.getByTestId('page-slow')).not.toContainText('VirtualBoxa')
  await shot(run, 'autostart')
  await tab(page, 'Diagnoza')
  const state = page.getByTestId('diagnosis-facts')
  await expect(state).toContainText('Działa 1 maszyna VirtualBoxa')
  await expect(state).toContainText('Izolacja rdzenia')
  await expect(state).not.toContainText('Nie wiadomo')
  await expect(page.getByTestId('slow-boot')).toContainText('pełny start')
  await state.scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-stan-systemu')
  await done(run)
})

test('bez pomiaru ostatniego startu pisze „nie wiadomo” i dlaczego', async () => {
  const run = await slow({ RS_FAKE_BOOT: 'brak' })
  await expect(run.page.getByTestId('slow-boot')).toContainText('nie wiadomo. Windows nie zapisał pomiaru startu')
  await done(run)
})

test('autostart: od tego, co przy ostatnim starcie zajęło najwięcej; kolejność wybrana ręcznie zostaje po powrocie', async () => {
  const run = await slow()
  const { page } = run
  const names = page.getByTestId('startup-table').getByTestId('row-name')
  await expect(names.first()).toHaveText('Gwiazdozbiór – klient gier')
  expect((await names.allInnerTexts()).slice(0, 5)).toEqual(['Gwiazdozbiór – klient gier', 'Czat głosowy', 'Microsoft OneDrive', 'Czytnik kanałów', 'Argus Monitor'])
  await expect(bar(page).getByTestId('slow-name')).toHaveText('Gwiazdozbiór – klient gier')
  await page.getByTestId('startup-table').getByRole('button', { name: 'Program', exact: true }).click()
  await expect(names.first()).toHaveText('Argus Monitor')
  await tab(page, 'Zadania')
  await expect(page.getByTestId('tasks-table')).toBeVisible()
  await tab(page, 'Autostart')
  await expect(names.first()).toHaveText('Argus Monitor')
  await done(run)
})

test('autostart: wyłącz, opóźnij, cofnij', async () => {
  const run = await slow()
  const { page } = run
  await expect(page.getByTestId('slow-gaps')).toContainText('Stary skrót.lnk')
  const game = await find(page, 'startup-table', 'Gwiazdozbiór – klient gier')
  await expect(game).toContainText('włączony')
  expect(await plain(game)).toContain('procesor 6,2 s, dysk 310 MB')
  const orphan = await find(page, 'startup-table', 'StaryAktualizator')
  await expect(orphan).toContainText('pliku już nie ma')
  await expect(orphan).toContainText('nie zmierzono')

  await (await find(page, 'startup-table', 'Gwiazdozbiór – klient gier')).click()
  await page.getByTestId('startup-off').click()
  await expect(game).toContainText('wyłączony przez RegulatedSpace')
  await expect(toasts(page)).toContainText('Wyłączono „Gwiazdozbiór – klient gier” z autostartu.')
  await bar(page).getByTestId('slow-undo').click()
  await expect(game).toContainText('włączony')

  await page.getByTestId('startup-minutes').selectOption('7')
  await page.getByTestId('startup-delay').click()
  await expect(game).toContainText(/opóźniony o 7\smin/)
  await bar(page).getByTestId('slow-undo').click()
  await expect(game).toContainText('włączony')

  // Switched off outside the program: where to switch it on, and no button.
  await (await find(page, 'startup-table', 'Komunikator')).click()
  await expect(page.getByTestId('slow-why')).toContainText('Ustawieniach Windowsa: Aplikacje, potem Autostart')
  await expect(page.getByTestId('startup-off')).toHaveCount(0)
  await done(run)
})

test('wolny spis usług nie trzyma przycisków autostartu, a gdy się nie odświeży, zostaje z godziną', async () => {
  const run = await slow({ RS_FAKE_SERVICES_MS: '6500', RS_FAKE_SERVICES_FAIL: '1' })
  const { page } = run
  await page.getByTestId('slow-tabs').getByText('Usługi').click()
  await expect(page.getByTestId('tab-services')).toContainText(/Czytam… \d\s?s\. Zaraz po włączeniu komputera trwa to dłużej\./, { timeout: 7000 })
  await shot(run, 'uslugi-dlugi-odczyt')
  await expect(page.getByTestId('services-table')).toBeVisible()

  await page.getByTestId('slow-tabs').getByText('Autostart').click()
  const game = await find(page, 'startup-table', 'Gwiazdozbiór – klient gier')
  await game.click()
  await page.getByTestId('startup-off').click()
  await expect(game).toContainText('wyłączony przez RegulatedSpace')
  // Well before the services have been read again.
  await expect(page.getByTestId('slow-undo')).toBeEnabled({ timeout: 3000 })

  await page.getByTestId('slow-tabs').getByText('Usługi').click()
  await expect(page.getByTestId('slow-stale')).toContainText(/Nie udało się odświeżyć\. Windows nie podał listy usług\. Widzisz stan z .+\d\d:\d\d\./, { timeout: 15_000 })
  await expect(page.getByTestId('services-table').getByTestId('table-row').first()).toBeVisible()
  await shot(run, 'uslugi-nieodswiezone')
  await done(run)
})

test('pasek z przyciskami zostaje przy tym samym programie, gdy lista zmieni kolejność', async () => {
  const run = await slow()
  const { page } = run
  const order = (name: string): Promise<void> => page.getByTestId('startup-table').getByRole('button', { name, exact: true }).click()
  // The window opened anew keeps the order of its list.
  await order('Program')
  await page.reload()
  await page.getByTestId('nav-slow').click()
  await expect(page.getByTestId('startup-table').getByTestId('row-name').first()).toHaveText('Argus Monitor')
  await order('Stan')
  // No row was clicked, so the bar has the one that was on top at first. Switched off it goes to the end of this order.
  const name = await page.getByTestId('slow-name').innerText()
  await page.getByTestId('startup-off').click()
  await page.getByTestId('warn-confirm').click()
  await expect(bar(page).getByTestId('slow-undo')).toBeVisible()
  await expect(page.getByTestId('slow-name')).toHaveText(name)
  await expect(page.getByTestId('startup-table').getByTestId('row-name').first()).not.toHaveText(name)
  await done(run)
})

test('zmiana, z którą jest kłopot, mówi o nim na liście i w „Zmianach”, a „Cofnij” zostaje', async () => {
  const run = await slow({ RS_FAKE_TROUBLE: 'Opóźnienie nie działa: pliku programu już nie ma.' })
  const { page } = run
  const game = await find(page, 'startup-table', 'Gwiazdozbiór – klient gier')
  await game.click()
  await page.getByTestId('startup-delay').click()
  await expect(game).toContainText('zmieniony, wymaga uwagi')
  await expect(page.getByTestId('slow-why')).toHaveText('Opóźnienie nie działa: pliku programu już nie ma.')
  await expect(bar(page).getByTestId('slow-undo')).toBeEnabled()
  await tab(page, 'Zmiany')
  await expect(page.getByTestId('change-trouble').first()).toHaveText('Opóźnienie nie działa: pliku programu już nie ma.')
  await done(run)
})

test('program chroniony: najpierw ostrzeżenie, dopiero potem zmiana', async () => {
  const run = await slow()
  const { page } = run
  const cloud = row(page, 'startup-table', 'Microsoft OneDrive')
  await expect(cloud).toContainText('chroniony')
  await cloud.click()
  await page.getByTestId('startup-off').click()
  await expect(page.getByTestId('warn-text')).toContainText('przestanie synchronizować pliki')
  await page.getByRole('button', { name: 'Zostaw bez zmian' }).click()
  await expect(page.getByTestId('warn-dialog')).toHaveCount(0)
  await expect(cloud).toContainText('włączony')

  await page.getByTestId('startup-off').click()
  await page.getByTestId('warn-confirm').click()
  await expect(cloud).toContainText('wyłączony przez RegulatedSpace')

  // The computer's protection has no button at all.
  await row(page, 'startup-table', 'Ikona zabezpieczeń Windows').click()
  await expect(page.getByTestId('slow-why')).toHaveText('To część zabezpieczeń komputera. Program nigdy ich nie zmienia.')
  await expect(page.getByTestId('startup-off')).toHaveCount(0)
  await done(run)
})

test('zadania: windowsowych nie widać, dopóki się o nie nie poprosi, i nie da się ich zmienić', async () => {
  const run = await slow()
  const { page } = run
  await tab(page, 'Zadania')
  await expect(page.getByTestId('slow-gaps')).toContainText('Zmyślony dostawca')
  const copy = row(page, 'tasks-table', 'Kopia co godzinę')
  await expect(copy).toContainText('działa teraz')
  await expect(row(page, 'tasks-table', 'ScheduledDefrag')).toHaveCount(0)
  await page.getByTestId('tasks-windows').check()
  await row(page, 'tasks-table', 'ScheduledDefrag').click()
  await expect(page.getByTestId('task-off')).toBeDisabled()
  await expect(page.getByTestId('slow-why')).toHaveText('To zadanie Windowsa. Program go nie zmienia.')

  await copy.click()
  await page.getByTestId('task-off').click()
  await expect(copy).toContainText('wyłączone przez RegulatedSpace')
  await bar(page).getByTestId('slow-undo').click()
  await expect(copy).toContainText('działa teraz')
  await done(run)
})

test('usługi: powód odmowy widać od razu, a chroniona pyta o zgodę Windowsa', async () => {
  const run = await slow({ RS_FAKE_CONSENT: 'deny' })
  const { page } = run
  await tab(page, 'Usługi')
  await row(page, 'services-table', 'Aktualizacje Gwiazdozbioru').click()
  await expect(page.getByTestId('service-delayed')).toBeEnabled()
  await page.getByRole('radio', { name: 'Windowsa', exact: true }).click()
  await row(page, 'services-table', 'Windows Search').click()
  await expect(page.getByTestId('service-delayed')).toBeEnabled()
  await expect(page.getByTestId('slow-why')).toHaveText('Wyszukiwanie ruszy kilka minut po starcie. Do tego czasu znajdzie mniej. Zmiana działa po „Uruchom ponownie”. Samo „Zamknij” może nie wystarczyć. Windows zapyta o zgodę.')
  // Only the one change that was checked (D20): it is neither stopped nor switched off from here.
  for (const id of ['service-off', 'service-stop', 'service-manual']) await expect(page.getByTestId(id)).toHaveCount(0)
  await row(page, 'services-table', 'Klient DHCP').click()
  await expect(page.getByTestId('slow-why')).toHaveText('To usługa Windowsa spoza sprawdzonej listy.')

  await page.getByRole('radio', { name: 'Wszystkie', exact: true }).click()
  await row(page, 'services-table', 'OpenSSH SSH Server').click()
  await expect(page.getByTestId('slow-why')).toContainText('Windows zapyta o zgodę.')
  await page.getByTestId('service-manual').click()
  await page.getByTestId('warn-confirm').click()
  // Refusing Windows' question is a choice, not a failure.
  await expect(toasts(page)).toContainText('Nie wyrażono zgody')
  await expect(page.getByTestId('toast')).not.toHaveClass(/danger/)
  await done(run)
})

test('usługa chroniona: zmienia się dopiero po zgodzie Windowsa, a cofnięcie też o nią pyta', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'rs-e2e-log-')), 'agent.log')
  const run = await slow({ RS_FAKE_LOG: log })
  const { page } = run
  await tab(page, 'Usługi')
  await page.getByRole('radio', { name: 'Wszystkie', exact: true }).click()
  await row(page, 'services-table', 'OpenSSH SSH Server').click()
  await page.getByTestId('service-manual').click()
  await page.getByTestId('warn-confirm').click()
  await expect(toasts(page)).toContainText('rusza tylko na żądanie')
  await bar(page).getByTestId('slow-undo').click()
  await expect(bar(page).getByTestId('service-manual')).toBeVisible()
  expect(readFileSync(log, 'utf8').split('\n').filter((l) => /^(service\.set|admin\.run|change\.undo)$/.test(l))).toEqual(['service.set', 'admin.run', 'change.undo', 'admin.run'])
  await done(run)
})

test('usługa Windowsa z listy: jedna zmiana, po zgodzie Windowsa, i „Cofnij”', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'rs-e2e-log-')), 'agent.log')
  const run = await slow({ RS_FAKE_LOG: log })
  const { page } = run
  await tab(page, 'Usługi')
  await page.getByRole('radio', { name: 'Windowsa', exact: true }).click()
  const spooler = row(page, 'services-table', 'Bufor wydruku')
  await expect(spooler).toContainText('za zgodą Windowsa')
  await spooler.click()
  await expect(page.getByTestId('slow-why')).toContainText('nie da się drukować, także do PDF.')
  await page.getByTestId('service-manual').click()
  await expect(toasts(page)).toContainText('rusza tylko na żądanie')
  // It goes on working until Windows starts anew.
  await expect(spooler).toContainText('działa')
  await expect(page.getByTestId('slow-why')).toContainText('nie da się drukować, także do PDF.')
  await bar(page).getByTestId('slow-undo').click()
  await expect(bar(page).getByTestId('service-manual')).toBeEnabled()
  expect(readFileSync(log, 'utf8').split('\n').filter((l) => /^(service\.set|admin\.run|change\.undo)$/.test(l))).toEqual(['service.set', 'admin.run', 'change.undo', 'admin.run'])
  await done(run)
})

test('dodatki przeglądarek i Eksploratora, a czego nie udało się odczytać, to widać', async () => {
  const run = await slow(browserAddonsEnv())
  const { page } = run
  await tab(page, 'Dodatki')
  await expect(row(page, 'addons-table', 'Zmyślony blokujący reklamy')).toContainText('włączony')
  await expect(row(page, 'addons-table', 'Zmyślone kupony')).toContainText('wyłączony')
  await expect(row(page, 'addons-table', 'Zmyślony słownik')).toContainText('Firefox')
  await expect(row(page, 'addons-table', 'Podgląd projektów')).toContainText('nie wiadomo')
  await expect(page.getByTestId('slow-gaps')).toContainText('Edge w profilu „Praca”')
  await done(run)
})

test('na żywo: sortuje i mierzy tylko, gdy zakładka jest na wierzchu', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'rs-e2e-log-')), 'agent.log')
  const samples = () => readFileSync(log, 'utf8').split('\n').filter((l) => l === 'processes.sample').length
  const run = await slow({ RS_FAKE_LOG: log })
  const { page } = run
  await tab(page, 'Na żywo')
  const first = page.getByTestId('live-table').getByTestId('table-row').first()
  await expect(first).toContainText('VirtualBoxVM.exe')
  const header = (name: string) => page.getByTestId('live-table').getByRole('button', { name, exact: true })
  await header('Pamięć').click()
  await expect(first).toContainText('VirtualBoxVM.exe')
  await header('Dysk').click()
  await expect(first).toContainText('kopia.exe')
  const at = await page.getByTestId('live-at').innerText()
  await expect(page.getByTestId('live-at')).not.toHaveText(at)

  await tab(page, 'Autostart')
  // The sample under way ends by itself; after it none is asked for.
  await page.waitForTimeout(3000)
  const before = samples()
  await page.waitForTimeout(4000)
  expect(samples()).toBe(before)
  await done(run)
})

test('dyski i temperatury: czego nie da się odczytać, to „nie wiadomo”', async () => {
  const run = await slow()
  const { page } = run
  await tab(page, 'Dyski i temperatury')
  await expect(page.getByTestId('sensor-dysk:0')).toContainText('temperatura: nie wiadomo')
  await expect(page.getByTestId('sensor-dysk:0')).toContainText('Stan dysku: dobry')
  await expect(page.getByTestId('sensor-dysk:1')).toContainText('wymaga uwagi')
  await expect(page.getByTestId('sensor-karta:0')).toContainText('47')
  await done(run)
})

test('nagrywanie: włącz, zachowaj, przeczytaj winnego, usuń', async () => {
  const run = await slow()
  const { page } = run
  await tab(page, 'Nagrywanie')
  await expect(page.getByTestId('record-state')).toHaveText('Nagrywanie jest wyłączone.')
  await expect(page.getByTestId('record-mark')).toBeDisabled()
  await page.getByTestId('record-toggle').click()
  await expect(page.getByTestId('record-state')).toContainText('Nagrywa od')
  await expect(page.getByTestId('record-frames')).toHaveText('Nagrywa też klatki gry.')
  await page.getByTestId('record-mark').click()
  // On this tab the recording itself is the answer: no message covers its buttons.
  await expect(page.getByTestId('recording-row')).toHaveCount(1)
  await expect(toasts(page).filter({ hasText: 'Zachowano' })).toHaveCount(0)

  // Two stutters of the game: one while the backup worked, one with nothing at its limit.
  await expect(page.getByTestId('frames-summary')).toContainText('Latarnia: zwykle 60')
  const stutters = page.getByTestId('stutter')
  await expect(stutters).toHaveCount(2)
  await expect(stutters.first()).toContainText('3 długie klatki')
  await expect(stutters.first()).toContainText('Kto brał wtedy najwięcej: kopia')
  await expect(stutters.last()).toContainText('Nic nie było wtedy u granicy')
  await expect(stutters.last()).not.toContainText('Kto brał')
  await expect(page.getByTestId('recording-row')).toContainText('2 zacięcia')
  const moments = page.getByTestId('moment')
  await expect(moments.first()).toContainText('kopia')
  await expect(moments.filter({ hasText: 'Sterowniki' })).toContainText('nie mówi, który to sterownik')
  const chart = page.getByTestId('recording-chart')
  await expect(chart.locator('[data-line]').first()).toHaveAttribute('data-line', 'frames')
  await expect(chart.locator('[data-stutter]')).toHaveCount(2)
  await shot(run, 'nagranie-klatki', true)
  await chart.scrollIntoViewIfNeeded()
  await shot(run, 'nagranie-wykres')
  await chart.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('recording-tip')).toContainText('przed zachowaniem')
  await expect(page.getByTestId('recording-tip')).toContainText('Najdłuższa klatka gry')
  await shot(run, 'nagranie-wskaznik', true)
  await page.getByRole('radio', { name: 'Liczby', exact: true }).click()
  await expect(page.getByTestId('recording-numbers').getByTestId('table-row').first()).toContainText('%')
  await shot(run, 'nagranie-liczby')

  // The recording stays when the tab is left and after recording stops.
  await page.getByTestId('record-toggle').click()
  await tab(page, 'Autostart')
  await tab(page, 'Nagrywanie')
  await expect(page.getByTestId('recording-row')).toHaveCount(1)
  await page.getByTestId('recording-remove').click()
  await page.getByTestId('recording-remove-confirm').click()
  await expect(page.getByTestId('recording-row')).toHaveCount(0)
  await expect(page.getByText('Nie ma jeszcze żadnego nagrania.')).toBeVisible()
  await done(run)
})

test('obraz, który stoi w chwili skrótu, jest zacięciem, choć jego klatka nie przyszła', async () => {
  const run = await slow({ RS_FAKE_FREEZE: '1' })
  const { page } = run
  await tab(page, 'Nagrywanie')
  await page.getByTestId('record-toggle').click()
  await page.getByTestId('record-mark').click()
  await expect(page.getByTestId('recording-row')).toContainText('3 zacięcia')
  await expect(page.getByTestId('stutter').first()).toContainText('Co najmniej 6,2')
  await expect(page.getByTestId('stutter').first()).toContainText('trwało w chwili zachowania')
  await expect(page.getByTestId('frames-summary')).not.toContainText('nie widać')
  await expect(page.getByTestId('recording-chart-note')).toContainText('Klatki dłuższe niż 250')
  await shot(run, 'nagranie-zamrozone', true)
  await page.getByTestId('recording-chart-note').scrollIntoViewIfNeeded()
  await shot(run, 'nagranie-zamrozone-wykres')
  // One stutter of a third of a second is in the row of its second, whichever of its readings it fell on.
  await page.getByRole('radio', { name: 'Liczby', exact: true }).click()
  const numbers = page.getByTestId('recording-numbers')
  await numbers.getByTestId('table-row').first().click()
  await page.keyboard.press('End')
  await expect(numbers).toContainText('310')
  await page.getByTestId('record-toggle').click()
  await done(run)
})

test('nagranie bez klatek mówi dlaczego, a po wyłączeniu klatek wygląda jak dotąd', async () => {
  const why = 'Klatek gier nie ma w nagraniu. Zainstalowany pomocnik jest starszy niż program. Zaktualizuj go w Ustawieniach.'
  const run = await slow({ RS_FAKE_FRAMES: why, RS_FAKE_PRESENTMON: 'brak' })
  const { page } = run
  await tab(page, 'Nagrywanie')
  await page.getByTestId('record-toggle').click()
  await expect(page.getByTestId('record-frames')).toHaveText(why)
  await page.getByTestId('record-mark').click()
  await expect(page.getByTestId('frames-note')).toHaveText(why)
  await expect(page.getByTestId('stutter')).toHaveCount(0)
  await expect(page.getByTestId('moment').first()).toContainText('kopia')
  await expect(page.getByTestId('recording-chart').locator('[data-line=frames]')).toHaveCount(0)
  await shot(run, 'nagranie-bez-klatek')
  await page.getByTestId('record-toggle').click()

  await page.getByTestId('nav-settings').click()
  // The helper works, and the part of it that is gone comes back with the same button that mends the whole.
  await expect(page.getByTestId('helper-state')).toContainText('(PresentMon) brakuje')
  await page.getByTestId('helper-state').scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-bez-presentmona')
  await page.getByTestId('helper-repair').click()
  await expect(page.getByTestId('helper-state')).not.toContainText('PresentMon')
  await expect(page.getByTestId('helper-repair')).toHaveCount(0)
  const frames = page.getByTestId('frames-enabled')
  await expect(frames).toHaveAttribute('aria-checked', 'true')
  await frames.scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-klatki')
  await frames.click()
  await expect(frames).toHaveAttribute('aria-checked', 'false')
  expect((await page.evaluate(() => window.rs.settings.get())).frames.enabled).toBe(false)
  await page.getByTestId('show-licence').click()
  await expect(page.getByTestId('licence')).toContainText('Copyright (C) 2017-2024 Intel Corporation')
  await page.getByTestId('licence').scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-licencja')

  await page.getByTestId('nav-slow').click()
  await tab(page, 'Nagrywanie')
  await page.getByTestId('record-toggle').click()
  await page.getByTestId('record-mark').click()
  await expect(page.getByTestId('recording-row')).toHaveCount(2)
  await expect(page.getByTestId('frames')).toHaveCount(0)
  await expect(page.getByTestId('record-frames')).toHaveCount(0)
  await expect(page.getByTestId('moment').first()).toContainText('kopia')
  // A recording under way asks before the window closes.
  await page.getByTestId('record-toggle').click()
  await expect(page.getByTestId('record-state')).toHaveText('Nagrywanie jest wyłączone.')
  await done(run)
})

test('zmiany: przed i po tam, gdzie zmierzono, a gdzie nie, „jeszcze nie wiadomo”', async () => {
  const run = await slow()
  const { page } = run
  await tab(page, 'Zmiany')
  const changes = page.getByTestId('change')
  await expect(changes).toHaveCount(2)
  const off = changes.filter({ hasText: 'Stary czat' })
  await expect(off.getByTestId('change-effect')).toContainText('startuje szybciej')
  await expect(off.getByTestId('change-effect')).toContainText('liczba startów')
  await expect(off.getByTestId('change-effect')).not.toContainText('%, czyli')
  await expect(changes.filter({ hasText: 'cofnięta' }).getByTestId('change-undo')).toHaveCount(0)

  await tab(page, 'Autostart')
  await (await find(page, 'startup-table', 'Czytnik kanałów')).click()
  await page.getByTestId('startup-off').click()
  await tab(page, 'Zmiany')
  const fresh = changes.first()
  await expect(fresh).toContainText('Czytnik kanałów')
  await expect(fresh.getByTestId('change-effect')).toContainText('Jeszcze nie wiadomo, czy to pomogło.')
  await fresh.getByTestId('change-undo').click()
  await expect(fresh).toContainText('cofnięta')
  await done(run)
})

test('bez pomocnika widać listy, a zmieniać się nie da', async () => {
  const run = await slow({ RS_FAKE_HELPER: 'missing' })
  const { page } = run
  await expect(page.getByTestId('helper-banner')).toContainText('Do zmian i do pomiaru startu')
  await expect(page.getByTestId('slow-boot')).toContainText('nie wiadomo. Pomocnik nie jest zainstalowany.')
  await (await find(page, 'startup-table', 'Czytnik kanałów')).click()
  await expect(page.getByTestId('startup-off')).toBeDisabled()
  await expect(page.getByTestId('slow-why')).toContainText('pomocnik')
  await done(run)
})

test('„Do zrobienia” prowadzi do wpisu i do dysku, który się skarży', async () => {
  const run = await launch({ env: { RS_FAKE_MANY: '1' } })
  const { page } = run
  const items = page.getByTestId('todo-item')
  await expect(items.filter({ hasText: 'wymaga uwagi' })).toBeVisible()
  await expect(items.filter({ hasText: 'Start Windowsa trwał' })).toContainText('ostatni start')
  await items.filter({ hasText: 'Gwiazdozbiór – klient gier rusza razem z Windowsem' }).click()
  await expect(page.getByTestId('page-slow')).toBeVisible()
  await expect(bar(page).getByTestId('slow-name')).toHaveText('Gwiazdozbiór – klient gier')
  await page.getByTestId('nav-todo').click()
  // An entry far down the list is brought into view, not only chosen.
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await items.filter({ hasText: 'Czat głosowy rusza razem z Windowsem' }).click()
  await expect(bar(page).getByTestId('slow-name')).toHaveText('Czat głosowy')
  await expect(row(page, 'startup-table', 'Czat głosowy')).toBeInViewport({ ratio: 0.9 })
  await page.getByTestId('nav-todo').click()
  await items.filter({ hasText: 'wymaga uwagi' }).click()
  await expect(page.getByTestId('sensor-dysk:1')).toBeVisible()
  await done(run)
})

test('skrót nagrywania zmienia się przez naciśnięcie klawiszy', async () => {
  const run = await launch()
  const { page } = run
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('shortcut-now')).toHaveText('Ctrl + Shift + F9')
  const change = page.getByTestId('shortcut-change')
  await change.click()
  await page.keyboard.press('Control+Alt+a')
  await expect(page.getByTestId('shortcut-refused')).toContainText('polskie znaki')
  // A page's own shortcut does not leave the page while a new one is awaited.
  await page.keyboard.press('Control+1')
  await expect(page.getByTestId('page-settings')).toBeVisible()
  await page.keyboard.press('Control+Shift+F10')
  await expect(page.getByTestId('shortcut-now')).toHaveText('Ctrl + Shift + F10')
  await expect(page.getByTestId('shortcut-refused')).toHaveCount(0)
  expect((await page.evaluate(() => window.rs.settings.get())).recording.shortcut).toBe('Ctrl+Shift+F10')
  await change.click()
  await page.keyboard.press('Escape')
  await expect(change).toHaveText('Zmień skrót')
  await done(run)
})

/** The names of the commands the agent got since the last look. */
function commandLog(): { env: Record<string, string>; got: (match: RegExp) => string[] } {
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-log-')), 'agent.log')
  return { env: { RS_FAKE_LOG: file }, got: (match) => readFileSync(file, 'utf8').split('\n').filter((l) => match.test(l)) }
}

test('usługa: „Wyłącz” od razu ją zatrzymuje, „Zatrzymaj teraz” zostawia start, a gdy nie stanęła, widać dlaczego', async () => {
  const run = await slow({ RS_FAKE_PROGRAMS: 'zamula' })
  const { page } = run
  await tab(page, 'Usługi')
  const game = row(page, 'services-table', 'Aktualizacje Gwiazdozbioru')
  await game.click()
  await expect(bar(page).getByRole('button')).toHaveText(['Wyłącz', 'Zatrzymaj teraz', 'Tylko na żądanie', 'Uruchamiaj z opóźnieniem', 'Odinstaluj program'])
  await expect(page.getByTestId('slow-why')).toContainText('„Zatrzymaj teraz” niczego nie zmienia na później')
  await shot(run, 'uslugi')
  await page.getByTestId('service-stop').click()
  await expect(toasts(page)).toContainText('Zatrzymano usługę „Aktualizacje Gwiazdozbioru”. Jej start się nie zmienił.')
  await expect(game).toContainText('stoi')
  await expect(game).toContainText('od razu')
  await expect(page.getByTestId('service-stop')).toBeDisabled()
  await page.getByTestId('service-off').click()
  await expect(game).toContainText('wyłączona')
  await bar(page).getByTestId('slow-undo').click()
  await expect(game).toContainText('od razu')
  // The stopping is a change of its own, and nobody measures the start of Windows for it.
  await tab(page, 'Zmiany')
  const stopped = page.getByTestId('change').filter({ hasText: 'Zatrzymana usługa' })
  await expect(stopped).toContainText('Zatrzymanie usługi „Aktualizacje Gwiazdozbioru” (GwiazdaUpdater). Jej start się nie zmienił.')
  await expect(stopped.getByTestId('change-effect')).toHaveCount(0)
  await stopped.getByTestId('change-undo').click()
  await expect(stopped).toContainText('cofnięta')
  await tab(page, 'Usługi')
  await expect(game).not.toContainText('stoi')

  await row(page, 'services-table', 'Stan drukarki domowej').click()
  await page.getByTestId('service-off').click()
  await expect(page.getByTestId('slow-why')).toContainText('Zależy od niej: Skaner drukarki domowej.')
  await expect(bar(page).getByRole('button')).toHaveText(['Cofnij', 'Zatrzymaj teraz', 'Odinstaluj program'])
  await shot(run, 'uslugi-klopot')
  await done(run)
})

test('dodatki: Eksploratora wyłącza się i cofa tutaj, przeglądarki otwiera się na jej stronie dodatków', async () => {
  const log = commandLog()
  const run = await slow({ ...browserAddonsEnv(), ...log.env })
  const { page } = run
  await tab(page, 'Dodatki')
  const menu = row(page, 'addons-table', 'Pakowanie plików – menu')
  await menu.click()
  await expect(page.getByTestId('slow-why')).toHaveText('Zmiana działa od ponownego uruchomienia Eksploratora albo od następnego logowania.')
  await shot(run, 'dodatki-eksplorator')
  await page.getByTestId('addon-off').click()
  await expect(menu).toContainText('wyłączony przez RegulatedSpace')
  await tab(page, 'Zmiany')
  const made = page.getByTestId('change').filter({ hasText: 'Pakowanie plików – menu' })
  await expect(made).toContainText('Dodatek')
  await shot(run, 'zmiany')
  await made.getByTestId('change-undo').click()
  await expect(made).toContainText('cofnięta')
  await tab(page, 'Dodatki')
  await expect(menu).toContainText('włączony')

  await row(page, 'addons-table', 'Podgląd projektów').click()
  await expect(page.getByTestId('slow-why')).toContainText('Nie udało się odczytać, czy ten dodatek działa')
  await row(page, 'addons-table', 'Zmyślony słownik').click()
  await expect(page.getByTestId('addon-address')).toHaveText('about:addons')
  await page.getByRole('button', { name: 'Otwórz dodatki w Firefoksie' }).click()
  await expect.poll(() => log.got(/^addon\.open$/).length).toBe(1)
  // Chrome takes no such address from outside: it is said, and can be copied.
  await row(page, 'addons-table', 'Zmyślone kupony').click()
  await page.getByRole('button', { name: 'Otwórz dodatki w Chrome' }).click()
  const told = toasts(page).filter({ hasText: 'Chrome jest otwarty. Wklej w pasku adresu: chrome://extensions' })
  await expect(told).toBeVisible()
  await shot(run, 'dodatki-chrome')
  await told.getByRole('button', { name: 'Kopiuj' }).click()
  await expect(toasts(page).filter({ hasText: 'Skopiowano adres.' })).toBeVisible()
  await done(run)
})

test('na żywo: „Zakończ” najpierw prosi, siła ma osobne okno, a wybór zostaje przy procesie', async () => {
  const log = commandLog()
  const run = await slow({ ...log.env, RS_FAKE_PROGRAMS: 'zamula' })
  const { page } = run
  await tab(page, 'Na żywo')
  await shot(run, 'na-zywo-bez-wyboru')
  const game = row(page, 'live-table', 'Gwiazdozbiór')
  await game.click()
  await expect(page.getByTestId('starters')).toHaveText(/^Uruchamia go: autostart „Gwiazdozbiór – klient gier”\. Może go też uruchamiać: /)
  await shot(run, 'na-zywo')
  // The list is measured again and again; the bar stays with this very process, and Delete ends nothing.
  await page.keyboard.press('Delete')
  const at = await page.getByTestId('live-at').innerText()
  await expect(page.getByTestId('live-at')).not.toHaveText(at)
  await expect(bar(page).getByTestId('slow-name')).toHaveText('Gwiazdozbiór')
  expect(log.got(/^process\./)).toEqual([])
  await page.getByTestId('process-end').click()
  await expect(toasts(page)).toContainText('Zakończono „Gwiazdozbiór”.')
  await expect(game).toHaveCount(0)
  // Another process took its row, and none took its place in the bar.
  await expect(bar(page).getByTestId('slow-name')).toHaveText('Gwiazdozbiór')
  await expect(page.getByTestId('slow-why')).toHaveText('Ten proces już nie działa.')
  // Nothing moved under the hand: „Zakończ” is where it was, only off.
  await expect(bar(page).getByRole('button')).toHaveText(['Zakończ', 'Wyłącz to, co go uruchamia', 'Odinstaluj program'])
  await expect(page.getByTestId('process-end')).toBeDisabled()
  await expect(page.getByTestId('starters-open')).toBeEnabled()

  // It stays after a plain request: only then force, in its own window.
  await row(page, 'live-table', 'VirtualBox Virtual Machine').click()
  await page.getByTestId('process-end').click()
  const force = page.getByTestId('force-dialog')
  await expect(force).toContainText('To, czego program nie zapisał, przepadnie.')
  await shot(run, 'na-zywo-sila')
  await force.getByRole('button', { name: 'Zostaw go' }).click()
  expect(log.got(/^process\.kill$/)).toEqual([])
  await page.getByTestId('process-end').click()
  await page.getByTestId('force-confirm').click()
  await expect(row(page, 'live-table', 'VirtualBox Virtual Machine')).toHaveCount(0)

  // Its window belongs to an administrator: the request never came, so first the advice to close it there.
  await (await find(page, 'live-table', 'notatki')).click()
  await page.getByTestId('process-end').click()
  await expect(force).toContainText('Najpierw zamknij jego okno samodzielnie.')
  await shot(run, 'na-zywo-administrator')
  await force.getByRole('button', { name: 'Zostaw go' }).click()

  // One with an administrator's rights: Windows asks.
  await row(page, 'live-table', 'Czat głosowy').click()
  await expect(page.getByTestId('slow-why')).toContainText('Windows zapyta o zgodę.')
  await page.getByTestId('process-end').click()
  await expect(force).toContainText('Windows zapyta o zgodę.')
  await page.getByTestId('force-confirm').click()
  await expect(row(page, 'live-table', 'Czat głosowy')).toHaveCount(0)
  expect(log.got(/^(process\.(kill|ticket)|admin\.run)$/)).toEqual(['process.kill', 'process.kill', 'process.ticket', 'admin.run'])
  await done(run)
})

test('na żywo: chronionego tylko się prosi, części Windowsa się nie rusza, a proces usługi prowadzi do usługi', async () => {
  const log = commandLog()
  const run = await slow(log.env)
  const { page } = run
  await tab(page, 'Na żywo')
  await row(page, 'live-table', 'Microsoft OneDrive').click()
  await expect(page.getByTestId('process-end')).toBeDisabled()
  await expect(page.getByTestId('slow-why')).toContainText('nie kończy siłą')
  await row(page, 'live-table', 'Menedżer okien pulpitu').click()
  await expect(page.getByTestId('process-end')).toBeDisabled()
  await expect(page.getByTestId('slow-why')).toContainText('To część Windowsa.')
  await shot(run, 'na-zywo-windows')
  const fans = await find(page, 'live-table', 'Argus Monitor')
  await fans.click()
  await page.getByTestId('process-end').click()
  await expect(page.getByTestId('warn-text')).toContainText('steruje wentylatorami')
  await page.getByTestId('warn-confirm').click()
  await expect(toasts(page)).toContainText('Zakończono „Argus Monitor”.')

  // The menu of the row has the same actions.
  await (await find(page, 'live-table', 'status')).click({ button: 'right' })
  await expect(page.getByTestId('menu-process-end')).toContainText('To proces usługi „Stan drukarki domowej”.')
  await expect(page.getByTestId('menu-heading')).toHaveText('status')
  await shot(run, 'na-zywo-menu', true)
  await page.getByTestId('menu-process-service').click()
  await expect(page.getByTestId('tab-services')).toBeVisible()
  await expect(bar(page).getByTestId('slow-name')).toContainText('Stan drukarki domowej')
  expect(log.got(/^process\.kill$/)).toEqual([])
  await done(run)
})

test('to, co uruchamia program: ten sam plik zaznaczony, inny tylko pokazany, każdą zmianę da się cofnąć', async () => {
  const run = await slow({ RS_FAKE_PROGRAMS: 'zamula', RS_FAKE_BUSY: 'Zmyślona Kopia – usługa' })
  const { page } = run
  await tab(page, 'Na żywo')
  await row(page, 'live-table', 'Gwiazdozbiór').click()
  await page.getByTestId('starters-open').click()
  const dialog = page.getByTestId('starters-dialog')
  const starters = page.getByTestId('starter')
  await expect(starters).toHaveCount(3)
  await expect(dialog).toContainText('Zaznaczone nie będą go już uruchamiać.')
  expect(await starters.getByRole('checkbox').evaluateAll((all) => all.map((c) => (c as HTMLInputElement).checked))).toEqual([true, false, false])
  await expect(starters.nth(1)).toContainText('Inny plik tego samego programu.')
  await shot(run, 'co-uruchamia')
  await starters.nth(1).getByRole('checkbox').check()
  await page.getByTestId('starters-confirm').click()
  await expect(dialog).toContainText(/Co się udało: 2 z 2/)
  await shot(run, 'co-uruchamia-wynik')
  await starters.first().getByTestId('starter-undo').click()
  await expect(starters.first()).toContainText('Cofnięto.')
  await dialog.getByRole('button', { name: 'Zamknij' }).click()
  await expect(page.getByTestId('starters')).toContainText('autostart „Gwiazdozbiór – klient gier”')
  await expect(page.getByTestId('starters')).not.toContainText('Aktualizacja przy logowaniu')

  // What was refused is told apart from what was done.
  await row(page, 'live-table', 'Zmyślona Kopia').click()
  await page.getByTestId('starters-open').click()
  await page.getByTestId('starters-confirm').click()
  await expect(dialog).toContainText('Co się udało: 1 z 2')
  await expect(page.getByTestId('starter-result').filter({ hasText: 'zmieniło się w międzyczasie' })).toHaveClass(/danger/)
  await dialog.getByRole('button', { name: 'Zamknij' }).click()

  await row(page, 'live-table', 'Zmyślona Przeglądarka').click()
  // The lists of the made-up computer have gaps, so nobody says that nothing starts it.
  await expect(page.getByTestId('starters')).toHaveText(/^Nie wiadomo, co go uruchamia\. .*Stary skrót\.lnk/)
  await expect(page.getByTestId('starters-open')).toHaveCount(0)
  await done(run)
})

test('nagranie: winnego da się zakończyć i wyłączyć, dopóki działa; potem zostaje to, co go uruchamia', async () => {
  const run = await slow({ RS_FAKE_PROGRAMS: 'zamula' })
  const { page } = run
  await tab(page, 'Nagrywanie')
  await page.getByTestId('record-toggle').click()
  await page.getByTestId('record-mark').click()
  const guilty = page.getByTestId('culprit').filter({ has: page.getByTestId('slow-name').getByText('Zmyślona Kopia', { exact: true }) })
  await expect(guilty.getByRole('button')).toHaveText(['Zakończ', 'Wyłącz to, co go uruchamia', 'Odinstaluj program'])
  await guilty.scrollIntoViewIfNeeded()
  await shot(run, 'nagranie')
  await guilty.getByTestId('process-end').click()
  await expect(page.getByTestId('force-dialog')).toContainText('nie ma okna')
  await page.getByTestId('force-confirm').click()
  await expect(guilty.getByTestId('slow-why')).toHaveText('Ten program teraz nie działa.')
  await expect(guilty.getByRole('button')).toHaveText(['Zakończ', 'Wyłącz to, co go uruchamia', 'Odinstaluj program'])
  await expect(guilty.getByTestId('process-end')).toBeDisabled()
  await expect(guilty.getByTestId('slow-command')).toHaveText('C:\\Program Files\\Zmyślona Kopia\\kopia.exe')
  // A window that is recording asks before it closes.
  await page.getByTestId('record-toggle').click()
  await done(run)
})

test('„Odinstaluj program” rusza stąd tak samo jak z „Dysku”, a wpisy znikają razem z nim', async () => {
  const run = await slow({ RS_FAKE_PROGRAMS: 'zamula', RS_FAKE_UNINSTALL_MS: '1500' })
  const { page } = run
  await (await find(page, 'startup-table', 'Gwiazdozbiór – klient gier')).click()
  await expect(page.getByTestId('slow-program')).toHaveText('Program: Gwiazdozbiór – klient gier.')
  await shot(run, 'autostart')
  await page.getByTestId('slow-uninstall').click()
  await expect(page.getByTestId('uninstalling')).toContainText('Trwa odinstalowanie „Gwiazdozbiór – klient gier”')
  await expect(page.getByTestId('slow-uninstall')).toBeDisabled()
  await expect(page.getByTestId('finished-dialog')).toContainText('Odinstalowano „Gwiazdozbiór – klient gier”')
  await page.getByTestId('finished-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(page.getByTestId('slow-uninstall')).toHaveCount(0)

  await (await find(page, 'startup-table', 'Czytnik kanałów')).click()
  await expect(page.getByTestId('slow-uninstall')).toBeDisabled()
  await expect(page.getByTestId('slow-program')).toContainText('nie ma deinstalatora')
  // One that asks nothing by itself is asked about here first, also from the menu.
  await tab(page, 'Zadania')
  await row(page, 'tasks-table', 'Kopia co godzinę').click({ button: 'right' })
  await shot(run, 'zadania-menu', true)
  await page.getByTestId('menu-slow-uninstall').click()
  await expect(page.getByTestId('uninstall-dialog')).toContainText('Odinstalować „Zmyślona Kopia”?')
  await page.getByTestId('uninstall-dialog').getByRole('button', { name: 'Anuluj' }).click()
  await shot(run, 'zadania')
  await done(run)
})

test('odinstalowanie programu chronionego mówi, co przestanie działać, z każdego ekranu tak samo', async () => {
  const log = commandLog()
  const run = await slow({ ...log.env, RS_FAKE_PROGRAMS: 'zamula' })
  const { page } = run
  const warned = async () => {
    await expect(page.getByTestId('uninstall-warning')).toContainText('steruje wentylatorami')
    await page.getByTestId('uninstall-dialog').getByRole('button', { name: 'Anuluj' }).click()
  }
  await (await find(page, 'startup-table', 'Argus Monitor')).click()
  await page.getByTestId('slow-uninstall').click()
  await shot(run, 'odinstaluj-chroniony')
  await warned()
  await page.getByTestId('nav-programs').click()
  await row(page, 'programs-table', 'Argus Monitor').click()
  await page.getByTestId('program-uninstall').click()
  await warned()
  expect(log.got(/uninstall/)).toEqual([])
  await done(run)
})

test('menu wiersza otwiera klawiatura, a działa tak jak przycisk', async () => {
  const run = await slow()
  const { page } = run
  await (await find(page, 'startup-table', 'Czytnik kanałów')).click()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByTestId('context-menu')).toContainText('Opóźnij o')
  await page.keyboard.press('Enter')
  await expect(row(page, 'startup-table', 'Czytnik kanałów')).toContainText('wyłączony przez RegulatedSpace')
  await done(run)
})
