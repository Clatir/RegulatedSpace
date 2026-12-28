/** What holds for every page: it fits the smallest window, keeps how it was set up, and says what changed after an update. */
import { expect, type Page } from '@playwright/test'
import { closeWindow, launch, test } from './app'

const MIN = { width: 1000, height: 680 }
const TABS = ['startup', 'tasks', 'services', 'addons', 'live', 'sensors', 'recording', 'changes']

/** What sticks out of the window sideways, and buttons the person cannot reach by scrolling. */
const outside = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) out.push(`strona szersza o ${document.documentElement.scrollWidth - innerWidth} px`)
    for (const el of document.querySelectorAll('main button, main input, main select')) {
      const r = el.getBoundingClientRect()
      if (r.width && (r.right > innerWidth + 1 || r.left < 0)) out.push(`${el.getAttribute('data-testid') ?? el.textContent}: ${Math.round(r.left)}–${Math.round(r.right)}`)
    }
    return out
  })

test('każda strona i zakładka mieści się w najmniejszym oknie', async () => {
  const { app, page } = await launch()
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size.width, size.height), MIN)
  const pages = await page.getByTestId('side-menu').getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('data-testid')!).filter((id) => id?.startsWith('nav-')))
  expect(pages.length).toBeGreaterThanOrEqual(4)
  for (const id of pages) {
    await page.getByTestId(id).click()
    await page.waitForTimeout(300)
    expect(await outside(page), id).toEqual([])
  }
  await page.getByTestId('nav-slow').click()
  const tabs = page.getByTestId('slow-tabs').getByRole('radio')
  for (const [i, id] of TABS.entries()) {
    await tabs.nth(i).click()
    await expect(page.getByTestId(`tab-${id}`)).toBeVisible()
    await page.waitForTimeout(300)
    expect(await outside(page), id).toEqual([])
  }
  await app.close()
})

test('lista szuka, sortuje i liczy, a ustawienie strony wraca po ponownym uruchomieniu', async () => {
  const first = await launch({ env: { RS_FAKE_MANY: '1' } })
  let { page } = first
  await page.getByTestId('nav-slow').click()
  await page.getByRole('radio', { name: 'Usługi', exact: true }).click()
  await page.getByRole('radio', { name: 'Wszystkie', exact: true }).click()
  const rows = page.getByTestId('services-table').getByTestId('table-row')
  const count = page.getByTestId('list-count')
  await expect(count).toHaveText(/^\d+ usług[ai]?$/)
  await page.getByTestId('list-search').fill('openssh')
  await expect(rows).toHaveCount(1)
  await expect(count).toHaveText(/^1 z \d+$/)
  await page.getByTestId('list-search').fill('czegoś takiego nie ma')
  await page.getByTestId('list-nothing').getByRole('button', { name: 'Pokaż wszystkie' }).click()
  await expect(count).toHaveText(/^\d+ usług[ai]?$/)
  const header = page.getByTestId('services-table').getByRole('button', { name: 'Usługa', exact: true })
  const top = await rows.first().innerText()
  await header.click()
  await expect(rows.first()).not.toHaveText(top)
  // Another page and back: the same tab, order and place.
  await page.getByTestId('nav-disk').click()
  await page.getByRole('radio', { name: 'Chmura', exact: true }).click({ timeout: 1000 }).catch(() => undefined)
  await page.getByTestId('nav-slow').click()
  await expect(page.getByTestId('tab-services')).toBeVisible()
  await expect(rows.first()).not.toHaveText(top)
  await closeWindow(first.app)

  const second = await launch({ userData: first.userData, env: { RS_FAKE_MANY: '1' } })
  page = second.page
  await page.getByTestId('nav-slow').click()
  await expect(page.getByTestId('tab-services')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Wszystkie', exact: true })).toBeChecked()
  await expect(page.getByTestId('services-table').getByTestId('table-row').first()).not.toHaveText(top)
  await second.app.close()
})

test('po aktualizacji program raz mówi, co nowego', async () => {
  const { app, page } = await launch()
  await expect(page.getByTestId('toast')).toHaveCount(0)
  await page.evaluate(() => localStorage.setItem('rs.version', '0.0.1'))
  await page.reload()
  await page.getByTestId('side-menu').waitFor()
  await expect(page.getByTestId('toast')).toContainText('Program zaktualizował się do wersji')
  await page.getByTestId('toast').getByRole('button', { name: 'Co nowego' }).click()
  await expect(page.getByTestId('news')).toContainText('Wersja 0.1.0')
  await expect(page.getByTestId('news')).toContainText('Wersja 0.2.0')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('news')).toHaveCount(0)
  await page.reload()
  await page.getByTestId('side-menu').waitFor()
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('toast')).toHaveCount(0)
  await page.getByTestId('show-news').click()
  await expect(page.getByTestId('news')).toContainText('Wersja')
  await app.close()
})

test('usunięcie pomocnika najpierw mówi, ile zmian zostanie w mocy', async () => {
  const { app, page } = await launch({ env: { RS_FAKE_JOURNAL: 'Nie da się odczytać 1 wpisu dziennika zmian.' } })
  await page.getByTestId('nav-slow').click()
  await page.getByRole('radio', { name: 'Zmiany', exact: true }).click()
  await expect(page.getByTestId('slow-gaps')).toHaveText('Nie da się odczytać 1 wpisu dziennika zmian.')
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await expect(page.getByTestId('helper-remove-changes')).toContainText(/Zostaje w mocy 1\szmiana/)
  await expect(page.getByTestId('helper-remove-changes')).toContainText('Nie wiadomo, czy wszystkie')
  await page.getByTestId('helper-remove-confirm').click()
  await expect(page.getByTestId('toast')).toContainText(/Pomocnik został usunięty\. Zostaje w mocy 1\szmiana/)
  await app.close()
})
