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

/** The lists render only the rows on view: scrolls down from the top until the row is there. */
async function find(page: Page, table: string, name: string): Promise<Locator> {
  const list = page.getByTestId(table)
  const found = row(page, table, name)
  await expect(list.getByTestId('table-row').first()).toBeVisible()
  await list.evaluate((el) => (el.scrollTop = 0))
  for (let i = 0; i < 20 && !(await found.isVisible()); i++) {
    await list.evaluate((el) => (el.scrollTop += 120))
    await page.waitForTimeout(50)
  }
  await found.scrollIntoViewIfNeeded()
  return found
}
const toasts = (page: Page): Locator => page.getByTestId('toast')
const bar = (page: Page): Locator => page.getByTestId('slow-bar')
const plain = async (locator: Locator): Promise<string> => (await locator.innerText()).replace(/\u00a0/g, ' ')

async function done(run: Launched): Promise<void> {
  expect(run.errors).toEqual([])
  await run.app.close()
}

test('czas startu i to, co go tłumaczy', async () => {
  const run = await slow()
  const { page } = run
  await expect(page.getByTestId('slow-boot')).toContainText('pełny start')
  expect(await plain(page.getByTestId('slow-boot'))).toContain('1 min 11 s')
  await expect(page.getByTestId('slow-facts')).toContainText('Działa 1 maszyna VirtualBoxa')
  await expect(page.getByTestId('slow-facts')).toContainText('Izolacja rdzenia')
  await done(run)
})

test('bez pomiaru ostatniego startu pisze „nie wiadomo” i dlaczego', async () => {
  const run = await slow({ RS_FAKE_BOOT: 'brak' })
  await expect(run.page.getByTestId('slow-boot')).toContainText('nie wiadomo. Windows nie zapisał pomiaru startu')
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

test('pasek z przyciskami zostaje przy tym samym programie, gdy lista zmieni kolejność', async () => {
  const run = await slow()
  const { page } = run
  await page.getByTestId('startup-table').getByRole('button', { name: 'Stan', exact: true }).click()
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
  await expect(page.getByTestId('service-delayed')).toBeDisabled()
  await expect(page.getByTestId('slow-why')).toContainText('Ta zmiana czeka na zatwierdzenie.')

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
  await page.getByTestId('record-mark').click()
  await expect(toasts(page)).toContainText('Zachowano ostatnie 2 minuty. U granicy: dysk, najwięcej brał kopia.exe.')

  const moments = page.getByTestId('moment')
  await expect(moments.first()).toContainText('kopia.exe')
  await expect(moments.filter({ hasText: 'Sterowniki' })).toContainText('nie mówi, który to sterownik')
  const chart = page.getByTestId('recording-chart')
  await expect(chart.locator('[data-line]')).not.toHaveCount(0)
  await chart.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('recording-tip')).toContainText('przed zachowaniem')
  await page.getByRole('radio', { name: 'Liczby', exact: true }).click()
  await expect(page.getByTestId('recording-numbers').getByTestId('table-row').first()).toContainText('%')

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
