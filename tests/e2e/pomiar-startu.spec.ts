/**
 * „Pomiar następnego startu” (D51) against the made-up computer of tests/fakes/boot-data.mjs: asked for once, measured at the
 * „next sign-in” (another launch), shown, taken back, cut off. RS_SHOTS=<folder> keeps pictures of both window sizes.
 */
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { launch, newUserData, test, type Launched } from './app'

const plain = async (l: Locator): Promise<string> => (await l.innerText()).replace(/\u00a0/g, ' ')
const section = (page: Page): Locator => page.getByTestId('diagnosis-boot-run')

async function diagnosis(userData: string, env: Record<string, string> = {}): Promise<Launched> {
  const run = await launch({ env, userData })
  await run.page.getByTestId('nav-slow').click()
  await run.page.getByRole('radio', { name: 'Diagnoza', exact: true }).click()
  await expect(run.page.getByTestId('tab-diagnosis')).not.toContainText('Czytam')
  return run
}
async function shot(run: Launched, name: string): Promise<void> {
  const dir = process.env.RS_SHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  for (const [size, w, h] of [['1280', 1280, 800], ['1000', 1000, 680]] as const) {
    await run.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]!.setContentSize(w, h), [w, h] as const)
    // Only the page's own list: `scrollIntoView` would move the whole window under its frame.
    await section(run.page).evaluate((el) => {
      const list = el.closest('.overflow-y-auto')!
      list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top - 12
    })
    await run.page.waitForTimeout(300)
    await run.page.screenshot({ path: join(dir, `${name}-${size}.png`) })
  }
}
/** Asked for in one launch; the next one comes after the computer was started again. */
async function armed(userData: string): Promise<void> {
  const { app, page } = await diagnosis(userData)
  await page.getByTestId('boot-run-arm').click()
  await expect(page.getByTestId('boot-run-armed')).toBeVisible()
  await app.close()
}

test('zamówiony pomiar czeka na zalogowanie, a „Anuluj” zabiera go bez śladu', async () => {
  const userData = newUserData()
  const run = await diagnosis(userData)
  const { page, app } = run
  await expect(section(page)).toContainText('nic nie zostanie w tle')
  await shot(run, 'pomiar-przed')
  await page.getByTestId('boot-run-arm').click()
  await expect(page.getByTestId('boot-run-armed')).toContainText('Zmierzę przy następnym zalogowaniu.')
  expect(await plain(page.getByTestId('boot-run-armed'))).toMatch(/Zamówiono \d\d\.\d\d\.\d{4}, \d\d:\d\d, ważne 30 dni\./)
  await expect(page.getByTestId('boot-run-arm')).toHaveCount(0)
  await shot(run, 'pomiar-zamowiony')
  await app.close()

  // It waits for the sign-in, not for the program.
  const again = await diagnosis(userData)
  await again.page.getByTestId('boot-run-cancel').click()
  await expect(again.page.getByTestId('boot-run-arm')).toHaveText('Zmierz następny start')
  await again.app.close()
  const after = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak' })
  await expect(after.page.getByTestId('boot-run-arm')).toBeVisible()
  await expect(after.page.getByTestId('boot-run-result')).toHaveCount(0)
  await after.app.close()
})

test('po zalogowaniu widać, kiedy komputer się uspokoił i co go zajmowało, a następny pomiar stoi obok poprzedniego', async () => {
  const userData = newUserData()
  await armed(userData)
  const run = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak', RS_FAKE_PROGRAMS: 'zamula' })
  const { page, app } = run
  expect(await plain(page.getByTestId('boot-run-calm'))).toBe('Komputer uspokoił się 1 min 14 s po zalogowaniu.')
  expect((await plain(page.getByTestId('boot-run-result'))).replace(/\s+/g, ' ')).toMatch(/Zalogowanie: .+ Windows zaczął startować 21 s wcześniej \(pełny start\)\. Spokój to 30 sekund, w których procesor i dyski są zajęte średnio w mniej niż 10%\. Programów, które ruszają dopiero po nim, także opóźnionych przez RegulatedSpace, pomiar nie widzi\./)
  expect(await plain(page.getByTestId('boot-run-saw'))).toMatch(/^Pierwszy odczyt był 3 s po zalogowaniu\. .+ bez wczytywania samych programów do pamięci\.$/)
  await expect(page.getByTestId('boot-run-previous')).toHaveCount(0)
  await expect(page.getByTestId('boot-run-arm')).toHaveText('Zmierz następny start jeszcze raz')

  const rows = page.getByTestId('boot-run-program')
  await expect(rows).toHaveCount(8)
  expect(await plain(rows.first())).toMatch(/Gwiazdozbiór – klient gier[\s\S]*48,3 s[\s\S]*912 MB/)
  // A browser is one program, however many processes it has.
  expect(await plain(rows.nth(1))).toMatch(/Zmyślona przeglądarka[\s\S]*3 procesy, od 6 s po zalogowaniu[\s\S]*34,7 s/)
  expect(await plain(rows.nth(2))).toMatch(/usługi: Windows Update[\s\S]*działał już przed zalogowaniem/)
  await page.getByTestId('boot-run-all').click()
  await expect(rows).toHaveCount(10)
  await page.getByRole('radio', { name: 'Najwięcej odczytów' }).click()
  await expect(rows.first()).toContainText('Windows Update')
  await page.getByRole('radio', { name: 'Najwięcej procesora' }).click()
  await page.getByTestId('boot-run-all').click()

  const chart = page.getByTestId('boot-run-chart')
  await expect(chart.locator('[data-line]')).toHaveCount(2)
  await expect(chart.locator('[data-calm]')).toHaveCount(1)
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(page.getByTestId('boot-run-tip')).toContainText('po zalogowaniu')
  await shot(run, 'pomiar-wynik')

  // The same menu as in „Na żywo”.
  await rows.first().getByTestId('boot-run-more').click()
  const menu = page.getByRole('menu')
  await expect(menu).toContainText('Wyłącz to, co go uruchamia')
  await expect(menu).toContainText('Odinstaluj program')
  await expect(page.getByTestId('menu-process-end')).toBeEnabled()
  // A change of the window's size closes the menu, so it is seen in this one alone.
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'pomiar-menu.png') })
  await page.keyboard.press('Escape')
  // One that ended meanwhile can still be kept from starting.
  await rows.nth(3).click({ button: 'right' })
  await expect(menu).toContainText('Ten program teraz nie działa.')
  await expect(page.getByTestId('menu-starters-open')).toBeEnabled()
  await page.keyboard.press('Escape')
  await rows.first().getByTestId('boot-run-more').click()
  await page.getByTestId('menu-starters-open').click()
  await expect(page.getByTestId('starters-dialog')).toContainText('Gwiazdozbiór')
  await page.keyboard.press('Escape')
  await page.getByTestId('boot-run-arm').click()
  await expect(page.getByTestId('boot-run-armed')).toBeVisible()
  // The last result stays on view while the next one waits.
  await expect(page.getByTestId('boot-run-result')).toBeVisible()
  await app.close()

  const second = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak', RS_FAKE_CALM: '0' })
  expect(await plain(second.page.getByTestId('boot-run-calm'))).toBe('Komputer nie uspokoił się w 5 minut.')
  expect(await plain(second.page.getByTestId('boot-run-previous'))).toMatch(/^Poprzedni pomiar \(.+\): komputer uspokoił się 1 min 14 s po zalogowaniu\.$/)
  await expect(second.page.getByTestId('boot-run-chart').locator('[data-calm]')).toHaveCount(0)
  await shot(second, 'pomiar-bez-spokoju')
  await second.page.getByTestId('boot-run-arm').click()
  await expect(second.page.getByTestId('boot-run-armed')).toBeVisible()
  await second.app.close()

  // Two stay.
  const third = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak' })
  await expect(third.page.getByTestId('boot-run-previous')).toContainText('nie uspokoił się w 5\u00a0minut')
  expect(readdirSync(join(userData, 'boot-run'))).toHaveLength(2)
  await third.app.close()
})

test('pomiar w toku kończy się na oczach, a przerwany mówi, dlaczego nie ma wyniku', async () => {
  const userData = newUserData()
  await armed(userData)
  const run = await diagnosis(userData, { RS_FAKE_SIGNIN: 'trwa', RS_FAKE_SIGNIN_MS: '12000' })
  await expect(run.page.getByTestId('boot-run-running')).toContainText('Pomiar trwa.')
  await shot(run, 'pomiar-trwa')
  await expect(run.page.getByTestId('boot-run-result')).toBeVisible({ timeout: 30_000 })
  await expect(run.page.getByTestId('boot-run-running')).toHaveCount(0)
  await run.app.close()

  const other = newUserData()
  await armed(other)
  const cut = await diagnosis(other, { RS_FAKE_SIGNIN: 'ciecie' })
  await expect(cut.page.getByTestId('boot-run-trouble')).toContainText('urwał się przed końcem')
  await shot(cut, 'pomiar-przerwany')
  await cut.page.getByTestId('boot-run-close').click()
  await expect(cut.page.getByTestId('boot-run-trouble')).toHaveCount(0)
  await expect(cut.page.getByTestId('boot-run-arm')).toBeVisible()
  expect(existsSync(join(other, 'boot-run'))).toBe(false)
  await cut.app.close()
})

test('przestawiony zegar: czas od pierwszego odczytu, a z poprzednim wynikiem nie da się porównać', async () => {
  const userData = newUserData()
  await armed(userData)
  const run = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak' })
  await run.page.getByTestId('boot-run-arm').click()
  await expect(run.page.getByTestId('boot-run-armed')).toBeVisible()
  await run.app.close()

  const { page, app } = await diagnosis(userData, { RS_FAKE_SIGNIN: 'tak', RS_FAKE_CLOCK: '1' })
  expect(await plain(page.getByTestId('boot-run-calm'))).toBe('Komputer uspokoił się 1 min 11 s po pierwszym odczycie.')
  await expect(page.getByTestId('boot-run-result')).toContainText('przestawiono zegar Windowsa')
  await expect(page.getByTestId('boot-run-previous')).toContainText('Tych wyników nie da się porównać: w jednym z nich czegoś brakuje.')
  await expect(page.getByTestId('boot-run-chart')).toContainText('pierwszy odczyt')
  await expect(page.getByTestId('boot-run-programs')).not.toContainText('zalogowani')
  await expect(page.getByTestId('boot-run-program').nth(2)).toContainText('działał już przy pierwszym odczycie')
  await shot({ page, app } as Launched, 'pomiar-zegar')
  await app.close()
})

test('zadanie, którego Windows nie oddał: następnego nie da się zamówić, a usunąć można spróbować jeszcze raz', async () => {
  const userData = newUserData()
  await armed(userData)
  const run = await diagnosis(userData, { RS_FAKE_SIGNIN: 'zostaje' })
  const { page } = run
  await expect(page.getByTestId('boot-run-trouble')).toContainText('nie udało się usunąć z Harmonogramu')
  await expect(page.getByTestId('boot-run-arm')).toHaveCount(0)
  await shot(run, 'pomiar-zostaje')
  await page.getByTestId('boot-run-close').click()
  await expect(page.getByTestId('toast')).toContainText('Spróbuj jeszcze raz.')
  await page.getByTestId('boot-run-close').click()
  await expect(page.getByTestId('boot-run-trouble')).toHaveCount(0)
  await expect(page.getByTestId('boot-run-arm')).toBeVisible()
  await run.app.close()
})

test('bez pomocnika nie ma czego zamówić, a strona mówi, dlaczego', async () => {
  const run = await diagnosis(newUserData(), { RS_FAKE_HELPER: 'missing' })
  await expect(section(run.page)).toContainText('pomocnik')
  await expect(run.page.getByTestId('boot-run-arm')).toHaveCount(0)
  await shot(run, 'pomiar-bez-pomocnika')
  expect((await section(run.page).boundingBox())!.height).toBeLessThan(120)
  await run.app.close()

  const old = await diagnosis(newUserData(), { RS_FAKE_OLD: '1' })
  await expect(section(old.page)).toContainText('Zaktualizuj pomocnika')
  await old.app.close()
})
