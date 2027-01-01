/** „Duplikaty”: files with the same content on two disks; one always stays, and the chosen ones go to the quarantine. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { ScanView } from '../../src/scan/view'
import { buildScan, type TestDir } from '../helpers/rsscan'
import { launch, test } from './app'

const GB = 1024 ** 3
const NOW = Math.floor(Date.now() / 1000)
const volume = (letter: string, label: string) => ({ letter, path: `${letter}:\\`, label, fs: 'NTFS', serial: `TEST-${letter}`, clusterBytes: 4096, totalBytes: 500 * GB, kind: 'internal' as const, system: letter === 'C' })
const file = (gb: number, days: number) => ({ alloc: gb * GB, size: gb * GB, mtime: NOW - days * 86_400, ctime: NOW - days * 86_400 })
const C: TestDir = {
  Users: {
    Test: {
      Videos: { 'Wakacje.mp4': file(4, 300), 'Koncert.mp4': file(3, 200) },
      Downloads: { 'Wakacje (1).mp4': file(4, 20), 'Wakacje - kopia.mp4': file(4, 10), 'inny film.mp4': file(3, 5), 'zajety.mp4': file(4, 3) }
    }
  },
  'Program Files': { X: { 'Wakacje.mp4': file(4, 1) } }
}
const D: TestDir = { 'Kopia zapasowa': { 'Koncert.mp4': file(3, 100) } }
/** Only the history remembers it: the helper does not list it. */
const E: TestDir = { 'stary obraz.iso': file(2, 900) }

const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}
/** The same view at 150%, taken by the window itself: Playwright's own picture cuts an enlarged page. */
const shotBig = async (app: ElectronApplication, page: Page, name: string): Promise<void> => {
  const zoom = (by: number): Promise<void> => app.evaluate(({ BrowserWindow }, z) => BrowserWindow.getAllWindows()[0]!.webContents.setZoomFactor(z), by)
  if (!process.env.RS_SHOTS) return
  await zoom(1.5)
  await page.waitForTimeout(300)
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(`${process.env.RS_SHOTS}/${name}-150.png`, Buffer.from(png, 'base64'))
  await zoom(1)
}

const paths = (letter: string, tree: TestDir): Record<string, number> => {
  const out: Record<string, number> = {}
  const walk = (dir: TestDir, at: string): void => {
    for (const [name, v] of Object.entries(dir)) {
      if (typeof v === 'object' && 'alloc' in v && typeof v.alloc === 'number') out[`${at}${name}`] = v.size as number
      else walk(v as TestDir, `${at}${name}\\`)
    }
  }
  walk(tree, `${letter}:\\`)
  return out
}

test('duplikaty: ta sama treść, jeden zawsze zostaje, kopia na innym dysku nie zaznacza się sama', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'rs-e2e-dup-'))
  mkdirSync(join(userData, 'scans'))
  const at = Date.now() - 60_000
  for (const [letter, tree] of [['C', C], ['D', D], ['E', E]] as const) {
    const id = `${letter.toLowerCase()}0000000-0000-4000-8000-000000000000`
    const bytes = buildScan({ tree, header: { startedAt: at, finishedAt: at, volume: volume(letter, { C: 'System', D: 'Dane', E: 'Stary' }[letter]) } })
    writeFileSync(join(userData, 'scans', `${id}.rss.gz`), gzipSync(bytes))
    writeFileSync(join(userData, 'scans', `${id}.json`), JSON.stringify(new ScanView(id, bytes).summary()))
  }
  const readable = { ...paths('C', C), ...paths('D', D) }
  delete readable['C:\\Users\\Test\\Downloads\\zajety.mp4']
  const { app, page, errors } = await launch({ userData, env: { RS_FAKE_DOUBLES: JSON.stringify(readable), RS_FAKE_DIGEST_MS: '300', RS_FAKE_BIN_MS: '1500' } })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').click()
  await page.getByTestId('views').getByText('Duplikaty', { exact: true }).click({ timeout: 30_000 })
  await expect(page.getByTestId('view-doubles')).toContainText('Niczego nie zaznacza ani nie usuwa sam.')
  // Not the disk only the history remembers.
  await expect(page.locator('label').filter({ has: page.getByTestId('doubles-others') })).toHaveText('Także na: D:')
  await page.getByTestId('doubles-others').check()
  await page.getByTestId('doubles-find').click()
  await expect(page.getByTestId('doubles-progress')).toContainText('Porównuję')
  const table = page.getByTestId('doubles-table')
  await expect(page.getByTestId('doubles-sum')).toContainText('2 grupy, do odzyskania 11,0 GB', { timeout: 15_000 })
  await expect(page.getByTestId('doubles-sum')).toContainText('Nie udało się porównać: 1 plik.')
  await expect(table.getByTestId('row-name')).toHaveCount(5)
  await page.getByTestId('doubles-left').click()
  await expect(page.getByTestId('doubles-unread')).toContainText('zajety.mp4')
  await shot(page, 'duplikaty-nieporownane')
  await page.keyboard.press('Escape')
  const row = (name: string, folder: string): Locator => table.getByTestId('table-row').filter({ hasText: name }).filter({ hasText: folder })

  // One click marks the copies here; the only one on this disk and the one on the other disk stay unmarked.
  await page.getByTestId('doubles-choose').click()
  await expect(page.getByTestId('doubles-chosen')).toHaveText('Zaznaczone: 2 pliki, 8,0 GB')
  await expect(row('Wakacje.mp4', 'Videos').getByRole('checkbox')).toBeDisabled()
  await expect(row('Koncert.mp4', 'Kopia zapasowa').getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByTestId('doubles-passed')).toContainText(/Nie zaznaczono: 1\skopia na innym dysku\. Na innym dysku może to być kopia zapasowa\./)
  await shot(page, 'duplikaty')
  await shotBig(app, page, 'duplikaty')
  await row('inny film.mp4', 'Downloads').or(row('Wakacje (1).mp4', 'Downloads')).first().getByTestId('row-name').click()
  await expect(page.getByTestId('doubles-folder')).toBeVisible()
  await shot(page, 'duplikaty-folder')
  await row('Koncert.mp4', 'Kopia zapasowa').getByRole('checkbox').check()
  await page.getByTestId('doubles-take').click()
  await expect(page.getByTestId('doubles-dialog')).toContainText('może być kopią zapasową')
  await shot(page, 'duplikaty-pytanie')
  await page.getByRole('button', { name: 'Anuluj' }).click()
  await row('Koncert.mp4', 'Kopia zapasowa').getByRole('checkbox').uncheck()
  await page.getByTestId('doubles-take').click()
  await page.getByTestId('doubles-move').click()
  // The work goes on beside the page.
  await expect(page.getByTestId('doubles-dialog')).toContainText('Trwa usuwanie duplikatów')
  await shot(page, 'duplikaty-trwa')
  await page.getByTestId('doubles-hide').click()
  await expect(page.getByTestId('doubles-dialog')).toHaveCount(0)
  await expect(page.getByTestId('doubles-strip')).toContainText('Przenoszę do kwarantanny')
  await expect(page.getByTestId('doubles-find')).toBeDisabled()
  await shot(page, 'duplikaty-schowane')
  await expect(page.getByTestId('doubles-strip')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('doubles-sum')).toContainText('1 grupa, do odzyskania 3,0 GB')
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-table')).toContainText('Wakacje (1).mp4')

  // „Usuń trwale” goes past the quarantine, after a consent; the file that stays is still there.
  await page.getByTestId('nav-disk').click()
  await row('Koncert.mp4', 'Kopia zapasowa').getByRole('checkbox').check()
  await page.getByTestId('doubles-take').click()
  await expect(page.getByTestId('doubles-erase')).toHaveText(/^Usuń trwale: 3,0\sGB$/)
  await page.getByTestId('doubles-erase').click()
  await expect(page.getByTestId('doubles-dialog')).toHaveCount(0)
  await expect(page.getByTestId('toast').last()).toContainText(/Usunięto trwale: 1\splik, 3,0\sGB\./)
  await expect(page.getByTestId('doubles-sum')).not.toContainText('do odzyskania 3,0')
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-table')).toContainText('Wakacje (1).mp4')
  await expect(page.getByTestId('bin-table')).not.toContainText('Koncert.mp4')

  // „Wszystkie dyski”: the same sums as on each disk, and a file leads to its own disk.
  await page.getByTestId('nav-disk').click()
  const onC = await page.getByTestId('sum-files').innerText()
  await page.getByTestId('all-disks').click()
  await expect(page.getByTestId('all-files-C')).toHaveText(onC)
  await expect(page.getByTestId('all-files-D')).toHaveText('3,0 GB')
  // A disk that is not in the computer now is said apart, outside of the sum.
  await expect(page.getByTestId('all-files-E')).toHaveCount(0)
  await expect(page.getByTestId('all-away')).toContainText(/Poza sumą i listą plików, teraz niepodłączone: E: Stary, skan z .+, pliki 2,0\sGB/)
  await shot(page, 'wszystkie-dyski')
  await page.getByTestId('all-largest').getByTestId('table-row').filter({ hasText: 'Kopia zapasowa' }).dblclick()
  await expect(page.getByTestId('detail-path')).toHaveText('D:\\Kopia zapasowa\\Koncert.mp4')
  expect(errors).toEqual([])
  await app.close()
})
