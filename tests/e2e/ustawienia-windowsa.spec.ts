/**
 * Windows' own settings changed from „Diagnoza” (D54) against the made-up computer of tests/fakes/system-data.mjs: what is there
 * now, what the choice does, the change, its „Cofnij”, and a refresh rate that comes back when nobody answers.
 * RS_SHOTS=<folder> keeps pictures of both window sizes.
 */
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { PLANS } from '../fakes/system-data.mjs'
import { launch, test, type Launched } from './app'

const plain = async (l: Locator): Promise<string> => (await l.innerText()).replace(/\u00a0/g, ' ')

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

const tab = (page: Page, name: string): Promise<void> => page.getByRole('radio', { name, exact: true }).click()
async function diagnosis(env: Record<string, string> = {}): Promise<Launched> {
  const run = await launch({ env })
  await run.page.getByTestId('nav-slow').click()
  await tab(run.page, 'Diagnoza')
  await expect(run.page.getByTestId('tab-diagnosis')).not.toContainText('Czytam')
  return run
}
const row = (page: Page, id: string): Locator => page.getByTestId(`system-${id}`)
const now = (page: Page, id: string): Locator => page.getByTestId(`now-${id}`)
const message = (page: Page, text: string): Locator => page.getByTestId('toast').filter({ hasText: text })
/** The change on „Zmiany”, and back on „Diagnoza”. */
async function listed(page: Page, summary: string, state: string): Promise<void> {
  await tab(page, 'Zmiany')
  const card = page.getByTestId('change').filter({ hasText: summary })
  await expect(card.first()).toContainText(state)
  await tab(page, 'Diagnoza')
}

test('plan zasilania: skutek przed zmianą, „Cofnij” w wierszu, w dymku i w „Zmiany”', async () => {
  const run = await diagnosis()
  const { page } = run
  await expect(now(page, 'plan')).toHaveText('Teraz: Zrównoważony')
  await expect(page.getByTestId('set-plan')).toBeDisabled()
  await page.getByTestId('choose-plan').selectOption('Wysoka wydajność')
  await expect(page.getByTestId('effect-plan')).toContainText('na baterii działa krócej')
  await row(page, 'plan').scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-gora')
  await page.getByTestId('set-plan').click()
  await expect(message(page, 'Plan zasilania: „Wysoka wydajność” zamiast „Zrównoważony”.')).toBeVisible()
  await expect(now(page, 'plan')).toHaveText('Teraz: Wysoka wydajność')
  // Its mode counts only with the balanced plan, and that is said at once.
  await expect(row(page, 'mode')).toContainText('Tryb zasilania działa tylko z planem „Zrównoważony”')
  await listed(page, 'Plan zasilania: „Wysoka wydajność”', 'obowiązuje')
  await row(page, 'plan').getByRole('button', { name: /^Cofnij/ }).click()
  await expect(message(page, 'Cofnięto zmianę.')).toBeVisible()
  await expect(now(page, 'plan')).toHaveText('Teraz: Zrównoważony')
  await listed(page, 'Plan zasilania: „Wysoka wydajność”', 'cofnięta')
  // The saving plan is a brake; from its finding the way leads straight to the choice.
  await page.getByTestId('choose-plan').selectOption(PLANS.saving)
  await page.getByTestId('set-plan').click()
  await page.getByTestId('here-zasilanie').click()
  await expect(page.getByTestId('choose-plan')).toBeFocused()
  // Choosing what was there before is „Cofnij” itself.
  await page.getByTestId('choose-plan').selectOption(PLANS.balanced)
  await page.getByTestId('set-plan').click()
  await expect(now(page, 'plan')).toHaveText('Teraz: Zrównoważony')
  await expect(row(page, 'plan').getByRole('button', { name: /^Cofnij/ })).toHaveCount(0)
})

test('laptop na baterii: zmienia się tryb dla baterii, a drugi zostaje', async () => {
  const run = await diagnosis({ RS_FAKE_LAPTOP: '1' })
  const { page } = run
  expect(await plain(row(page, 'mode'))).toContain('Komputer działa teraz z baterii, więc zmienisz tryb dla baterii. Tryb dla prądu zostaje: zrównoważony.')
  await page.getByTestId('choose-mode').selectOption('Wydajny')
  await expect(page.getByTestId('effect-mode')).toContainText('na baterii działa krócej')
  await page.getByTestId('set-mode').click()
  await expect(message(page, 'Tryb zasilania przy pracy z baterii: wydajny zamiast: oszczędny.')).toBeVisible()
  await expect(now(page, 'mode')).toHaveText('Teraz: wydajny')
  await row(page, 'mode').getByRole('button', { name: /^Cofnij/ }).click()
  await expect(now(page, 'mode')).toHaveText('Teraz: oszczędny')
})

test('laptop podłączony tuż przed wyborem trybu: nic się nie zmienia, a lista pokazuje tryb dla prądu', async () => {
  const run = await diagnosis({ RS_FAKE_LAPTOP: '1', RS_FAKE_SOURCE: 'zmiana' })
  const { page } = run
  await page.getByTestId('choose-mode').selectOption('Wydajny')
  await page.getByTestId('set-mode').click()
  await expect(message(page, 'Komputer przeszedł w tym czasie na zasilanie z prądu')).toBeVisible()
  await expect(now(page, 'mode')).toHaveText('Teraz: zrównoważony')
  expect(await plain(row(page, 'mode'))).toContain('Komputer działa teraz z prądu')
})

test('mały plik hibernacji służy tylko do szybkiego uruchamiania, i tylko ono znika', async () => {
  const run = await diagnosis({ RS_FAKE_HIBERNATION: 'mala' })
  const { page } = run
  expect(await plain(now(page, 'hibernation'))).toBe('Włączona tylko do szybkiego uruchamiania. Jej plik hiberfil.sys zajmuje 2,6 GB.')
  await page.getByTestId('set-hibernation').click()
  const ask = page.getByTestId('warn-dialog')
  await expect(ask).toContainText('Samej hibernacji i tak nie ma')
  await expect(ask).not.toContainText('nie da się też wtedy hibernować')
  await shot(run, 'ustawienia-hibernacja-mala')
})

test('hibernacja: pytanie mówi, ile się zwolni i co zniknie, a „Cofnij” ją przywraca', async () => {
  const run = await diagnosis()
  const { page } = run
  expect(await plain(now(page, 'hibernation'))).toBe('Włączona. Jej plik hiberfil.sys zajmuje 6,4 GB.')
  await page.getByTestId('set-hibernation').click()
  const ask = page.getByTestId('warn-dialog')
  expect(await plain(ask)).toMatch(/zwolni się 6,4 GB\.[^]*szybkie uruchamianie/)
  await expect(ask.getByRole('button', { name: 'Zostaw włączoną' })).toBeFocused()
  await shot(run, 'ustawienia-hibernacja')
  await page.keyboard.press('Enter')
  await expect(ask).toHaveCount(0)
  await expect(now(page, 'hibernation')).toContainText('Włączona')
  await page.getByTestId('set-hibernation').click()
  await page.getByTestId('warn-confirm').click()
  await expect(now(page, 'hibernation')).toHaveText('Wyłączona.')
  await listed(page, 'Hibernacja jest wyłączona', 'obowiązuje')
  await row(page, 'hibernation').getByRole('button', { name: /^Cofnij/ }).click()
  await expect(now(page, 'hibernation')).toContainText('Włączona')
})

test('budzenie: gdy Windows długo szuka urządzeń, reszta już jest, a one dochodzą same', async () => {
  const run = await diagnosis({ RS_FAKE_WAKE: '2500' })
  const { page } = run
  await expect(now(page, 'wake')).toContainText('Odczytuję…')
  await expect(now(page, 'plan')).toHaveText('Teraz: Zrównoważony')
  await expect(page.getByTestId('diagnosis-system')).not.toContainText('Nie udało się')
  await row(page, 'wake').scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-budzenie-odczyt')
  await expect(now(page, 'wake')).toHaveText('Teraz: 3 z 4')
  await expect(page.getByTestId('wake-off').first()).toBeEnabled()
})

test('budzenie: „Zmiany” same się ustalają, choć każde pytanie trwa dłużej niż lista, a po wyjściu z zakładki okno nie pyta', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'rs-e2e-log-')), 'agent.log')
  const run = await diagnosis({ RS_FAKE_WAKE_LIST: '2', RS_FAKE_LOG: log })
  const { page } = run
  const asked = (): number => readFileSync(log, 'utf8').split('\n').filter((l) => l === 'changes.list').length
  await page.getByTestId('wake-off').first().click()
  await expect(message(page, 'nie budzi już komputera')).toBeVisible()
  await tab(page, 'Zmiany')
  const trouble = page.getByTestId('change-trouble')
  await expect(trouble).toContainText('Windows jeszcze szuka urządzeń')
  await shot(run, 'zmiany-budzenie-odczyt')
  await expect(trouble).toHaveCount(0, { timeout: 15_000 })
  // Settled: no more questions.
  const settled = asked()
  await page.waitForTimeout(3000)
  expect(asked()).toBe(settled)

  await tab(page, 'Autostart')
  await tab(page, 'Zmiany')
  await expect(trouble).toContainText('Windows jeszcze szuka urządzeń')
  await tab(page, 'Dodatki')
  await page.waitForTimeout(500)
  const left = asked()
  await page.waitForTimeout(5000)
  expect(asked()).toBe(left)
})

test('budzenie: Windows nie odpowiada wcale: dopiero wtedy „nie wiadomo” i zdanie', async () => {
  const { page } = await diagnosis({ RS_FAKE_WAKE: 'cisza' })
  await expect(now(page, 'wake')).toContainText('Odczytuję…')
  await expect(now(page, 'wake')).toHaveText('nie wiadomo')
  await expect(page.getByTestId('diagnosis-system')).toContainText('Nie udało się odczytać, które urządzenia mogą obudzić komputer.')
  await expect(now(page, 'plan')).toHaveText('Teraz: Zrównoważony')
})

test('budzenie: dwa takie same urządzenia to dwa urządzenia', async () => {
  const run = await diagnosis()
  const { page } = run
  const devices = page.getByTestId('wake-device')
  await expect(devices).toHaveCount(3)
  await expect(now(page, 'wake')).toHaveText('Teraz: 3 z 4')
  const [first, second] = [devices.filter({ hasText: 'Mysz zgodna z HID (Zmyślona Mysz), 1 z 2' }), devices.filter({ hasText: 'Mysz zgodna z HID (Zmyślona Mysz), 2 z 2' })]
  await expect(second).toContainText('3c4d5e6f')
  await expect(row(page, 'wake')).toContainText('ale mają to wyłączone: Zmyślona karta sieciowa.')
  await row(page, 'wake').scrollIntoViewIfNeeded()
  await shot(run, 'ustawienia-budzenie')
  await second.getByTestId('wake-off').click()
  await expect(message(page, 'nie budzi już komputera')).toBeVisible()
  await expect(second).toContainText('nie budzi komputera')
  await expect(first.getByTestId('wake-off')).toBeEnabled()
  await expect(now(page, 'wake')).toHaveText('Teraz: 2 z 4')
  await first.getByTestId('wake-off').click()
  await expect(now(page, 'wake')).toHaveText('Teraz: 1 z 4')
  // Two cards with the same words: the number of each device tells whose „Cofnij” is whose.
  await tab(page, 'Zmiany')
  const cards = page.getByTestId('change').filter({ hasText: 'nie budzi już komputera' })
  await expect(cards).toHaveCount(2)
  await cards.filter({ hasText: '7&2b3c4d5e' }).getByTestId('change-undo').click()
  await expect(cards.filter({ hasText: '7&2b3c4d5e' })).toContainText('cofnięta')
  await expect(cards.filter({ hasText: '7&3c4d5e6f' })).toContainText('obowiązuje')
  await tab(page, 'Diagnoza')
  await expect(now(page, 'wake')).toHaveText('Teraz: 2 z 4')
  await second.getByRole('button', { name: /^Cofnij/ }).click()
  await expect(now(page, 'wake')).toHaveText('Teraz: 3 z 4')
})

test('odświeżanie na próbę: „Przywróć” pod klawiszem, „Zostaw” na stałe, a „Cofnij” też na próbę', async () => {
  const run = await diagnosis()
  const { page } = run
  await page.getByTestId('here-ekran-\\\\.\\DISPLAY1').click()
  const choose = page.getByTestId('choose-display-0')
  await expect(choose).toBeFocused()
  await choose.selectOption({ label: '144\u00a0Hz' })
  await expect(page.getByTestId('effect-display-0')).toContainText('Bez odpowiedzi wróci obecne.')
  const attempt = async (): Promise<Locator> => {
    await page.getByTestId('set-display-0').press('Enter')
    const dialog = page.getByTestId('trial-dialog')
    await expect(dialog.getByRole('button', { name: 'Przywróć' })).toBeFocused()
    return dialog
  }
  const dialog = await attempt()
  expect(await plain(dialog)).toMatch(/Zostawić 144 Hz\?[^]*„Zmyślony Monitor 27” odświeża się teraz 144 razy na sekundę[^]*poprzednie 60 Hz wróci samo za 1\d s/)
  await shot(run, 'ustawienia-proba')
  await page.keyboard.press('Escape')
  await expect(message(page, 'Wróciło poprzednie odświeżanie: 60')).toBeVisible()
  await expect(now(page, 'display-0')).toContainText('60')
  await tab(page, 'Zmiany')
  await expect(page.getByTestId('change').filter({ hasText: 'Odświeżanie monitora' })).toHaveCount(0)
  await tab(page, 'Diagnoza')

  await choose.selectOption({ label: '144\u00a0Hz' })
  await attempt()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(message(page, 'Odświeżanie monitora „Zmyślony Monitor 27”: 144')).toBeVisible()
  await expect(now(page, 'display-0')).toContainText('144')
  // The finding above says the same number.
  await expect(page.getByTestId('finding-ekran-\\\\.\\DISPLAY1')).toHaveAttribute('data-state', 'norma')

  await tab(page, 'Zmiany')
  const card = page.getByTestId('change').filter({ hasText: 'Odświeżanie monitora' })
  await expect(card).toContainText('obowiązuje')
  await shot(run, 'ustawienia-zmiany')
  await card.getByTestId('change-undo').click()
  await expect(dialog).toContainText('Zostawić 60')
  await page.getByTestId('trial-keep').click()
  await expect(message(page, 'Cofnięto zmianę.')).toBeVisible()
  await expect(card).toContainText('cofnięta')
})

test('dwa monitory do zmiany: „Zmień tutaj” prowadzi do tego, o którym mowa', async () => {
  const { page } = await diagnosis({ RS_FAKE_SCREENS: '2' })
  for (const [device, at] of [['DISPLAY2', 1], ['DISPLAY1', 0]] as const) {
    await page.getByTestId(`here-ekran-\\\\.\\${device}`).click()
    await expect(page.getByTestId(`choose-display-${at}`)).toBeFocused()
  }
})

test('„Przywróć” nie mówi, że wróciło, gdy nie wróciło', async () => {
  for (const [end, text] of [['nie', 'próbuje dalej co sekundę, aż wróci'], ['obcy', 'zmienił w tym czasie ktoś inny']] as const) {
    const run = await diagnosis({ RS_FAKE_TRIAL_END: end })
    const { page } = run
    await page.getByTestId('choose-display-0').selectOption({ label: '144\u00a0Hz' })
    await page.getByTestId('set-display-0').click()
    await page.getByTestId('trial-back').click()
    await expect(message(page, text)).toBeVisible()
    await shot(run, `ustawienia-proba-${end}`)
    await expect(message(page, 'Wróciło poprzednie')).toHaveCount(0)
    // Somebody else's picture is no failure of anything.
    await expect(message(page, text).filter({ hasText: 'Błąd' })).toHaveCount(end === 'nie' ? 1 : 0)
    await run.app.close()
  }
})

test('usunięcie pomocnika nie dotyczy zmian monitora: cofa je sam program', async () => {
  const { page } = await diagnosis()
  await page.getByTestId('choose-display-0').selectOption({ label: '144\u00a0Hz' })
  await page.getByTestId('set-display-0').click()
  await page.getByTestId('trial-keep').click()
  await expect(now(page, 'display-0')).toContainText('144')
  await page.getByTestId('set-hibernation').click()
  await page.getByTestId('warn-confirm').click()
  await expect(now(page, 'hibernation')).toHaveText('Wyłączona.')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  // Hibernation and the one change the made-up computer begins with.
  await expect(page.getByTestId('helper-remove-changes')).toContainText(/Zostają w mocy 2\szmiany/)
})

test('próba bez odpowiedzi: okno samo się zamyka, a obraz jest jak przedtem', async () => {
  const { page } = await diagnosis({ RS_FAKE_TRIAL_MS: '2500' })
  await page.getByTestId('choose-display-0').selectOption({ label: '120\u00a0Hz' })
  await page.getByTestId('set-display-0').click()
  await expect(page.getByTestId('trial-dialog')).toBeVisible()
  await expect(message(page, 'Wróciło poprzednie odświeżanie: 60')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('trial-dialog')).toHaveCount(0)
  await expect(now(page, 'display-0')).toContainText('60')
  await expect(page.getByTestId('set-display-0')).toBeEnabled()
})

test('jeden plan, serwer bez trybu, komputer bez hibernacji i brak odczytu: zdanie zamiast pustego wyboru', async () => {
  const one = await diagnosis({ RS_FAKE_POWER: 'jeden', RS_FAKE_HIBERNATION: 'wyl' })
  await expect(row(one.page, 'plan')).toContainText('Ten komputer ma tylko jeden plan')
  await expect(one.page.getByTestId('choose-plan')).toHaveCount(0)
  await expect(one.page.getByTestId('choose-mode')).toBeEnabled()
  await expect(one.page.getByTestId('set-hibernation')).toHaveText('Włącz')
  await expect(row(one.page, 'display-1')).toContainText('nie ma dla tego monitora innego odświeżania')
  await one.app.close()

  const server = await diagnosis({ RS_FAKE_POWER: 'serwer', RS_FAKE_HIBERNATION: 'nie' })
  await expect(row(server.page, 'mode')).toContainText('Najpierw włącz ten plan.')
  await expect(server.page.getByTestId('choose-mode')).toHaveCount(0)
  await expect(row(server.page, 'hibernation')).toContainText('nie obsługuje hibernacji')
  await expect(now(server.page, 'wake')).toHaveText('Teraz żadne.')
  await server.app.close()

  const silent = await diagnosis({ RS_FAKE_SYSTEM: 'brak' })
  for (const id of ['plan', 'mode', 'display-0', 'hibernation', 'wake']) await expect(now(silent.page, id)).toHaveText('nie wiadomo')
  await expect(silent.page.getByTestId('diagnosis-system')).toContainText('Nie udało się odczytać planów zasilania.')
  await row(silent.page, 'wake').scrollIntoViewIfNeeded()
  await shot(silent, 'ustawienia-brak')
})

test('bez pomocnika zmienisz tylko odświeżanie monitora, i to też da się cofnąć', async () => {
  const run = await diagnosis({ RS_FAKE_HELPER: 'missing' })
  const { page } = run
  await expect(page.getByTestId('diagnosis-system')).toContainText('Bez niego zmienisz tylko odświeżanie monitora.')
  await page.getByTestId('choose-plan').selectOption('Wysoka wydajność')
  await expect(page.getByTestId('set-plan')).toBeDisabled()
  await expect(page.getByTestId('set-hibernation')).toBeDisabled()
  await page.getByTestId('choose-display-0').selectOption({ label: '100\u00a0Hz' })
  await page.getByTestId('set-display-0').click()
  await page.getByTestId('trial-keep').click()
  await expect(now(page, 'display-0')).toContainText('100')
  // „Cofnij” in the message works on any page and brings the question along.
  await page.getByTestId('nav-programs').click()
  await message(page, 'Odświeżanie monitora „Zmyślony Monitor 27”: 100').getByRole('button', { name: 'Cofnij' }).click()
  await expect(page.getByTestId('trial-dialog')).toContainText('Zostawić 60')
  await page.keyboard.press('Escape')
  await expect(message(page, 'Wróciło poprzednie odświeżanie: 100')).toBeVisible()
  await tab(page, 'Zmiany')
  await expect(page.getByTestId('slow-gaps')).toContainText('Pozostałych zmian teraz nie widać.')
  await expect(page.getByTestId('change-undo')).toBeEnabled()
})
