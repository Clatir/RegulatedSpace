/** „Szukaj”: a name, a kind, a size and a date narrow the scan down; what is found can be removed from there. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { otherVolumes, sampleScan } from '../helpers/sampleScan'
import { launch, test } from './app'

const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}

test('szukanie: nazwa bez polskich liter, filtry, suma i „Usuń” z wyniku', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rs-e2e-szukaj-'))
  const sample = sampleScan({ now: Date.now() })
  writeFileSync(join(dir, 'scan.rss'), sample.bytes)
  const { app, page, errors } = await launch({ env: { RS_FAKE_SCAN: join(dir, 'scan.rss'), RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]) } })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await page.getByTestId('views').getByText('Szukaj', { exact: true }).click({ timeout: 30_000 })
  await expect(page.getByTestId('search-text')).toBeFocused()
  await expect(page.getByTestId('view-search')).toContainText('Wpisz część nazwy')
  const row = (name: string): Locator => page.getByTestId('search-table').getByTestId('table-row').filter({ has: page.getByTestId('row-name').getByText(name, { exact: true }) })

  await page.getByTestId('search-text').fill('slub')
  await expect(row('Ślub w ogrodzie.mov')).toBeVisible()
  await expect(page.getByTestId('search-sum')).toContainText('1 pozycja, razem na dysku 11,6 GB')
  await page.getByTestId('search-text').fill('*.mp4')
  await page.getByTestId('search-size').selectOption({ label: 'od 10 GB' })
  await expect(page.getByTestId('search-table').getByTestId('table-row')).toHaveCount(1)
  await expect(row('Wakacje nad morzem.mp4')).toBeVisible()
  await shot(page, 'szukaj')
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(wide).toBe(false)

  await row('Wakacje nad morzem.mp4').click()
  const size = await row('Wakacje nad morzem.mp4').getByTestId('row-size').innerText()
  await page.getByTestId('detail-remove').click()
  await expect(page.getByTestId('remove-sum')).toContainText(size)
  await page.getByTestId('remove-move').click()
  await expect(row('Wakacje nad morzem.mp4')).toContainText('w kwarantannie')

  await page.getByRole('button', { name: 'Wyczyść filtry' }).click()
  await page.getByTestId('search-text').fill('nie ma takiej nazwy')
  await expect(page.getByTestId('view-search')).toContainText('Nic takiego nie ma w tym skanie.')
  expect(errors).toEqual([])
  await app.close()
})
