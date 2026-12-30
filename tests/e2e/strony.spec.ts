/** What holds for every page: it fits the smallest window, keeps how it was set up, and says what changed after an update. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { closeWindow, launch, test } from './app'

const MIN = { width: 1000, height: 680 }
const TABS = ['startup', 'tasks', 'services', 'addons', 'live', 'diagnosis', 'sensors', 'recording', 'changes']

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

test('„Do zrobienia” bez pomocnika: przycisk instalacji i jeden powód, a po instalacji lista bez niego', async () => {
  const { app, page, errors } = await launch({ env: { RS_FAKE_HELPER: 'missing' } })
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size.width, size.height), MIN)
  const todo = page.getByTestId('page-todo')
  await expect(todo.getByRole('button', { name: 'Zainstaluj pomocnika' })).toBeVisible()
  await expect(todo.getByTestId('todo-unchecked')).toContainText('Nie udało się sprawdzić kwarantanny.')
  await expect(page.getByTestId('todo-reading')).toHaveCount(0)
  await expect(todo.getByTestId('todo-unchecked')).not.toContainText(/pomocnik/i)
  expect((await todo.innerText()).match(/Pomocnik nie jest zainstalowany/g)?.length ?? 0).toBeLessThanOrEqual(1)
  expect(await outside(page)).toEqual([])
  if (process.env.RS_SHOTS) await page.screenshot({ path: join(process.env.RS_SHOTS, 'do-zrobienia-bez-pomocnika.png') })
  await todo.getByRole('button', { name: 'Zainstaluj pomocnika' }).click()
  await expect(todo.getByTestId('helper-banner')).toHaveCount(0)
  await expect(todo.getByTestId('todo-unchecked')).toHaveCount(0)
  expect(errors).toEqual([])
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

test('widok „Dysku” wraca po ponownym uruchomieniu', async () => {
  const sample = sampleScan({ now: Date.now() })
  const env = { RS_FAKE_SCAN: join(mkdtempSync(join(tmpdir(), 'rs-strony-')), 'c.rss'), RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]) }
  writeFileSync(env.RS_FAKE_SCAN, sample.bytes)
  const first = await launch({ env })
  await first.page.getByTestId('nav-disk').click()
  await first.page.getByTestId('disk-C').getByTestId('scan-start').click()
  await first.page.getByRole('radio', { name: 'Rodzaje', exact: true }).click()
  await expect(first.page.getByRole('radio', { name: 'Rodzaje', exact: true })).toBeChecked()
  await closeWindow(first.app)
  const second = await launch({ userData: first.userData, env })
  await second.page.getByTestId('nav-disk').click()
  await expect(second.page.getByRole('radio', { name: 'Rodzaje', exact: true })).toBeChecked()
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
  const { app, page } = await launch({ env: { RS_FAKE_CHANGES_GAP: 'Nie da się odczytać 1 wpisu dziennika zmian.' } })
  await page.getByTestId('nav-slow').click()
  await page.getByTestId('list-search').fill('Czytnik kanałów')
  await page.getByTestId('startup-table').getByTestId('table-row').first().click()
  await page.getByTestId('startup-off').click()
  await expect(page.getByTestId('toast')).toContainText('Wyłączono „Czytnik kanałów”')
  // A service only stopped starts again by itself, so it is not one of those that stay.
  await page.getByRole('radio', { name: 'Usługi', exact: true }).click()
  await page.getByTestId('list-search').fill('Aktualizacje Gwiazdozbioru')
  await page.getByTestId('services-table').getByTestId('table-row').first().click()
  await page.getByTestId('service-stop').click()
  await expect(page.getByTestId('toast').last()).toContainText('Zatrzymano usługę')
  await page.getByRole('radio', { name: 'Zmiany', exact: true }).click()
  await expect(page.getByTestId('slow-gaps')).toHaveText('Nie da się odczytać 1 wpisu dziennika zmian.')
  await expect(page.getByTestId('change').filter({ hasText: 'Zatrzymana usługa' })).toHaveCount(1)
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await expect(page.getByTestId('helper-remove-changes')).toContainText(/Zostają w mocy 2\szmiany/)
  await expect(page.getByTestId('helper-remove-changes')).toContainText('Nie wiadomo, czy wszystkie')
  await page.getByTestId('helper-remove-confirm').click()
  await expect(page.getByTestId('toast').last()).toContainText(/Pomocnik został usunięty\. Zostają w mocy 2\szmiany/)
  // What it switched off is not called somebody else's work now.
  await page.getByTestId('nav-slow').click()
  await page.getByRole('radio', { name: 'Autostart', exact: true }).click()
  await page.getByTestId('list-search').fill('Czytnik kanałów')
  const reader = page.getByTestId('startup-table').getByTestId('table-row').first()
  await expect(reader).toContainText('wyłączony, nie wiadomo przez kogo')
  await reader.click()
  await expect(page.getByTestId('slow-why')).toContainText('przywróć pomocnika')
  await app.close()
})
