/** „Czyszczenie”: the numbers of the scan, the ticks, an open program, the consent of Windows, and the way back. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { launch, test } from './app'

/** A picture for a look by eye, only when asked for: RS_SHOTS=<folder>. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}

const CHROME = { pid: 4321, name: 'chrome', title: 'Strona startowa – Chrome' }
const plain = async (l: Locator): Promise<string> => (await l.innerText()).replace(/\u00a0/g, ' ')

/** The program with one scan of the made-up disk behind it, on „Czyszczenie”. */
async function cleaning(env: Record<string, string> = {}) {
  const sample = sampleScan({ now: Date.now() })
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-clean-')), 'c.rss')
  writeFileSync(file, sample.bytes)
  const launched = await launch({ env: { RS_FAKE_SCAN: file, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]), ...env } })
  const { app, page } = launched
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('shelf-bezpieczne')).toBeVisible()
  return launched
}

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
  await page.getByTestId('clean-all-safe').check()
  await expect(page.getByTestId('clean-temp-box')).toBeChecked()
  await expect(page.getByTestId('clean-chrome-cookies-box')).not.toBeChecked()
  await shot(page, 'czyszczenie')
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

test('otwarty program: pominięty, prośba o zamknięcie, potem osobne pytanie o wymuszenie', async () => {
  const { app, page, errors } = await cleaning({ RS_FAKE_APPS: JSON.stringify([{ ...CHROME, stubborn: true }]) })
  await expect(page.getByTestId('clean-chrome-cache-running')).toContainText('Otwarty jest program: chrome.')
  await page.getByTestId('clean-chrome-cache-box').check()
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-rows')).toContainText('Dopóki działa, jego pliki zostaną pominięte.')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText('Pominięte, bo otwarty jest program: chrome.')
  await expect(page.getByTestId('clean-undo')).toHaveCount(0)
  await page.getByTestId('clean-done').getByRole('button', { name: 'Zamknij', exact: true }).click()

  await page.getByTestId('clean-chrome-cache-close').click()
  await expect(page.getByTestId('clean-force')).toContainText('traci wszystko, co nie jest w nim zapisane', { timeout: 15_000 })
  await shot(page, 'czyszczenie-wymus')
  await page.getByRole('button', { name: 'Zostaw otwarty' }).click()
  await expect(page.getByTestId('clean-chrome-cache-running')).toBeVisible()
  await page.getByTestId('clean-chrome-cache-close').click()
  await page.getByTestId('clean-force-go').click({ timeout: 15_000 })
  await expect(page.getByTestId('toast').last()).toContainText('Program chrome jest zamknięty.')
  await expect(page.getByTestId('clean-chrome-cache-running')).toHaveCount(0)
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
  const { app, page, errors } = await cleaning({ RS_FAKE_FREED: String(2 * 1024 ** 3) })
  await expect(page.getByTestId('clean-component-store-size')).toHaveText('nie wiadomo')
  await page.getByTestId('clean-component-store-box').check()
  await page.getByTestId('clean-recycle-bin-box').check()
  await expect(page.getByTestId('clean-chosen')).toContainText('i więcej')
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-gone')).toContainText('Bez cofnięcia: Zastąpione wersje składników Windowsa, Twój Kosz.')
  await expect(page.getByTestId('clean-confirm-back')).toHaveCount(0)
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done-rows')).toContainText(/Wolnego miejsca jest więcej o 2,0\sGB/)
  expect(errors).toEqual([])
  await app.close()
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
