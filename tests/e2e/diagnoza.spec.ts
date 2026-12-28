/**
 * „Diagnoza” against the made-up computer of tests/fakes/diagnosis-data.mjs: what was measured, what it means, and what is
 * said when nothing is wrong or nothing answers. RS_SHOTS=<folder> keeps pictures of both window sizes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { DISK_KEYS } from '../fakes/diagnosis-data.mjs'
import { launch, newUserData, test, type Launched } from './app'

const DAY = 24 * 60 * 60_000
const plain = async (l: Locator): Promise<string> => (await l.innerText()).replace(/\u00a0/g, ' ')
const none = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }

async function shot(run: Launched, name: string): Promise<void> {
  const dir = process.env.RS_SHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  for (const [width, height] of [[1280, 800], [1000, 680]] as const) {
    await run.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size[0], size[1]), [width, height] as [number, number])
    await run.page.waitForTimeout(300)
    await run.page.screenshot({ path: `${dir}/${name}-${width}.png` })
  }
}

async function diagnosis(env: Record<string, string> = {}, userData?: string): Promise<Launched> {
  const run = await launch({ env, userData })
  await run.page.getByTestId('nav-slow').click()
  await run.page.getByRole('radio', { name: 'Diagnoza', exact: true }).click()
  await expect(run.page.getByTestId('tab-diagnosis')).not.toContainText('Czytam')
  return run
}
const part = (page: Page, id: string): Locator => page.getByTestId(`diagnosis-${id}`)

test('hamulce: co zmierzono, co to znaczy i przycisk do ustawień Windowsa', async () => {
  const run = await diagnosis()
  const { page, app } = run
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    Object.assign(globalThis, { opened })
    shell.openExternal = async (address: string) => void opened.push(address)
  })
  await expect(page.getByTestId('brakes-summary')).toContainText('2 do sprawdzenia')
  const screen = page.getByTestId('finding-ekran-\\\\.\\DISPLAY1')
  expect(await plain(screen)).toContain('Zmyślony Monitor 27: 60 Hz, a może 144 Hz')
  await expect(screen).toHaveAttribute('data-state', 'uwaga')
  expect(await plain(page.getByTestId('finding-pamiec'))).toContain('działa na 2133 MT/s, a deklaruje 3200 MT/s')
  await expect(page.getByTestId('finding-dysk')).toHaveAttribute('data-state', 'norma')
  await screen.getByRole('button', { name: 'Otwórz ustawienia Windowsa' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)).toEqual(['ms-settings:display-advanced'])
  // A desktop has no battery, so nothing is said about one.
  await expect(part(page, 'battery')).toHaveCount(0)
  await shot(run, 'diagnoza-gora')
})

test('start, awarie i dyski: kto, ile razy i od kiedy, bez wyroku', async () => {
  const userData = newUserData()
  mkdirSync(userData, { recursive: true })
  const then = Date.now() - 20 * DAY
  writeFileSync(join(userData, 'disk-health.json'), JSON.stringify({ [DISK_KEYS.hdd]: [{ at: then, ...none, moved: 0, waiting: 0, lost: 0 }], [DISK_KEYS.ssd]: [{ at: then, ...none, used: 3, spare: 100, errors: 0, written: 15.1e12 }] }))
  const run = await diagnosis({}, userData)
  const { page } = run
  const start = page.getByTestId('delays-start').getByRole('listitem').first()
  expect(await plain(start)).toMatch(/Gwiazdozbiór – klient gier[^]*do 9,3 s dłużej[^]*2 razy/)
  await expect(page.getByTestId('delays-zamykanie')).toContainText('Czat głosowy')
  await expect(page.getByTestId('delays-wybudzanie')).toContainText('sterownik')

  const crashes = part(page, 'crashes')
  expect(await plain(page.getByTestId('crash-Latarnia.exe'))).toContain('Zamknął się nagle 3 razy, w tym 2 razy błąd był w pliku „karta_graficzna.dll”.')
  await expect(page.getByTestId('trouble-pamiec')).toContainText('VirtualBoxVM.exe')
  await expect(page.getByTestId('trouble-wylaczenia')).toContainText('Windows nie wie dlaczego')
  expect(await plain(crashes)).not.toMatch(/winny|wina/i)

  await expect(page.getByTestId('disk-dysk:1')).toContainText('przybyło uszkodzonych miejsc: było 0, jest 8')
  await expect(page.getByTestId('disk-dysk:0')).not.toContainText('Zrób kopię')
  await expect(page.getByTestId('disk-event-powtorka-1')).toContainText('dziś „Zmyślony HDD 1 TB”')
  const kept = JSON.parse(readFileSync(join(userData, 'disk-health.json'), 'utf8')) as Record<string, unknown[]>
  expect(kept[DISK_KEYS.hdd]).toHaveLength(2)
  await part(page, 'delays').scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-start')
  await crashes.scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-awarie')
  await part(page, 'disks').scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-dyski')

  await page.getByTestId('nav-todo').click()
  const todo = page.getByTestId('todo-szybkosc')
  // One disk is one line: its own complaint and the growth together.
  await expect(todo.getByTestId('todo-item').filter({ hasText: /wymaga uwagi|się pogarsza/ })).toHaveCount(1)
  await expect(todo).toContainText('Zmyślony HDD 1 TB wymaga uwagi, a jego stan się pogarsza')
  await shot(run, 'do-zrobienia')
  await expect(todo).toContainText('Kończyła się pamięć')
  await expect(todo).toContainText('a może 144')
  // Slower memory is worth a look on its page, but not a line that never goes away.
  await expect(todo).not.toContainText('MT/s')
  await todo.getByTestId('todo-item').filter({ hasText: 'stan się pogarsza' }).click()
  await expect(page.getByTestId('tab-diagnosis')).toBeVisible()
})

test('laptop: bateria i oszczędzanie na baterii nie jest usterką', async () => {
  const run = await diagnosis({ RS_FAKE_LAPTOP: '1' })
  const { page } = run
  const battery = part(page, 'battery')
  expect(await plain(battery)).toContain('Pełna mieści dziś 43,1 Wh, a nowa mieściła 56,0 Wh, czyli 77% tego, co na początku.')
  await expect(battery).toContainText('Liczba pełnych ładowań: 312.')
  await expect(page.getByTestId('finding-zasilanie')).toHaveAttribute('data-state', 'fakt')
  // The first opening has nothing to compare with yet, however often it asks.
  await expect(page.getByTestId('disk-dysk:0')).toContainText('jeszcze nie ma')
  await battery.locator('p').last().scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-bateria')
})

test('zdrowy komputer: „w normie” też jest wynikiem', async () => {
  const run = await diagnosis({ RS_FAKE_QUIET: '1' })
  const { page } = run
  await expect(page.getByTestId('brakes-summary')).toContainText('Nic do sprawdzenia')
  await expect(part(page, 'delays')).toContainText('Windows nie zapisał, żeby coś opóźniało')
  await expect(part(page, 'crashes')).toContainText('sprzęt nie zgłosił błędów')
  await shot(run, 'diagnoza-zdrowy')
})

test('starszy pomocnik po aktualizacji programu: mówi, czego nie umie, a reszta działa', async () => {
  const run = await diagnosis({ RS_FAKE_OLD: '1' })
  const { page } = run
  await expect(part(page, 'delays').getByRole('alert')).toContainText('odczyta dopiero nowszy pomocnik')
  await expect(page.getByTestId('disk-dysk:1')).toContainText('nowszy pomocnik')
  await expect(page.getByTestId('crash-Latarnia.exe')).toBeVisible()
  await part(page, 'disks').scrollIntoViewIfNeeded()
  await shot(run, 'diagnoza-stary-pomocnik')
  await page.getByTestId('nav-todo').click()
  await expect(page.getByTestId('todo-szybkosc')).toContainText('Zmyślony HDD 1 TB')
  await expect(page.getByText('Nie sprawdzono, czy stan dysków się pogarsza.')).toBeVisible()
  await expect(page.getByText('Cannot convert')).toHaveCount(0)
  await shot(run, 'do-zrobienia-stary-pomocnik')
})

test('gdy nic nie odpowiada: „nie wiadomo” i powód, nigdy „w normie”', async () => {
  const run = await diagnosis({ RS_FAKE_SILENT: '1' })
  const { page } = run
  await expect(page.getByTestId('brakes-summary')).toContainText('Nic do sprawdzenia · 1 w normie · 6 nie wiadomo')
  await expect(part(page, 'brakes')).toContainText('Nie udało się zapytać baterii o jej stan.')
  await expect(part(page, 'crashes').getByRole('alert')).toContainText('Windows nie odpowiedział.')
  await expect(part(page, 'crashes').getByRole('button', { name: 'Spróbuj ponownie' })).toBeVisible()
  await expect(part(page, 'delays').getByRole('alert')).toContainText('Windows nie odpowiedział.')
  await shot(run, 'diagnoza-cisza')
})

test('autostart: co nowego od poprzedniego otwarcia, co opóźniło start i miejsca tylko do odczytu', async () => {
  const userData = newUserData()
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'startup-seen.json'), JSON.stringify({ at: Date.now() - 6 * DAY, names: Object.fromEntries(['run-user:OneDrive', 'run-machine:SecurityHealth', 'run-user:Gwiazdozbiór', 'folder-user:Notatki na pulpicie.lnk', 'folder-common:Panel drukarki.lnk', 'run-user:StaryAktualizator', 'run-machine:ArgusMonitor', 'store:Zmyslony.Komunikator', 'run-user:StaryCzat', 'run-user:CzatGlosowy', 'logon-init:C:\\Stare\\dodatek.exe'].map((id) => [id, id])) }))
  const run = await launch({ userData })
  const { page } = run
  await page.getByTestId('nav-slow').click()
  await expect(page.getByTestId('startup-new')).toContainText('gdy program był ostatnio otwarty: Czytnik kanałów.')
  expect(await plain(page.getByTestId('startup-blamed'))).toContain('Gwiazdozbiór – klient gier (o 9,3 s), Zmyślona Kopia – usługa (o 2,4 s)')
  const row = (name: string): Locator => page.getByTestId('startup-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })
  await expect(row('Czytnik kanałów')).toContainText('nowy')
  await page.getByTestId('list-search').fill('gwiazdozbiór')
  await row('Gwiazdozbiór – klient gier').click()
  expect(await plain(page.getByTestId('startup-delayed'))).toContain('opóźnił start: 2 razy, najdłużej o 9,3 s')
  await shot(run, 'autostart-nowe')
  await page.getByTestId('list-search').fill('Dokończ')
  await row('Dokończ instalację').click()
  await expect(page.getByTestId('slow-bar')).toContainText('Uruchomi się raz')
  await expect(page.getByTestId('startup-off')).toHaveCount(0)
  await page.getByTestId('list-search').fill('dodatek')
  await expect(row('C:\\Stare\\dodatek.exe')).toContainText('pliku już nie ma')
  await shot(run, 'autostart-winlogon')
})

test('na żywo: svchost.exe mówi, jakie usługi w nim działają', async () => {
  const run = await launch()
  const { page } = run
  await page.getByTestId('nav-slow').click()
  await page.getByRole('radio', { name: 'Na żywo', exact: true }).click()
  await page.getByTestId('list-search').fill('bufor')
  const row = page.getByTestId('live-table').getByTestId('table-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('usługa: Bufor wydruku')
  await page.getByTestId('list-search').fill('svchost')
  await expect(row).toHaveCount(2)
  await shot(run, 'na-zywo-uslugi')
})
