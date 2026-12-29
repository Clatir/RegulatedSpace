/** „Stare pliki”, moving to another disk and „only in the cloud”. */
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
const row = (table: Locator, name: string): Locator => table.getByTestId('table-row').filter({ has: table.page().getByTestId('row-name').getByText(name, { exact: true }) })

async function scanned(env: Record<string, string> = {}, o: { folder?: string | null } = {}) {
  const sample = sampleScan({ now: Date.now() })
  const file = join(mkdtempSync(join(tmpdir(), 'rs-e2e-old-')), 'c.rss')
  writeFileSync(file, sample.bytes)
  const launched = await launch({ env: { RS_FAKE_SCAN: file, RS_FAKE_VOLUMES: JSON.stringify([sample.volume, ...otherVolumes()]), ...env } })
  const { app, page } = launched
  await app.evaluate(({ BrowserWindow, dialog }, folder) => {
    BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680)
    dialog.showOpenDialog = (async () => ({ canceled: folder === null, filePaths: folder === null ? [] : [folder] })) as unknown as typeof dialog.showOpenDialog
  }, o.folder === undefined ? 'D:\\Archiwum' : o.folder)
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-C').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  return launched
}
async function old(page: Page): Promise<Locator> {
  await page.getByTestId('nav-old').click()
  await page.getByTestId('old-size').selectOption({ label: 'ponad 100 MB' })
  await page.getByTestId('old-days').selectOption({ label: 'pół roku' })
  const table = page.getByTestId('old-table')
  await expect(table.getByTestId('row-size').first()).toBeVisible()
  return table
}

test('bez skanu prowadzi do „Dysku”', async () => {
  const { app, page, errors } = await launch()
  await page.getByTestId('nav-old').click()
  await expect(page.getByTestId('old-no-scan')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('lista, jej suma i filtry, które pamiętają się po powrocie', async () => {
  const { app, page, errors } = await scanned()
  const table = await old(page)
  await expect(page.getByTestId('old-date')).toContainText('Bez plików Windowsa, programów, gier, kodu i Kosza.')
  await expect(page.getByTestId('old-sum')).toContainText(/plik/)
  await shot(page, 'stare')
  await table.getByTestId('table-row').first().click()
  await expect(page.getByTestId('detail-path')).toContainText('C:\\')
  await shot(page, 'stare-wybrany')
  await page.getByTestId('old-size').selectOption({ label: 'ponad 5 GB' })
  // What was chosen may not be on this list, so nothing is.
  await expect(page.getByTestId('detail-path')).toHaveCount(0)
  await page.getByTestId('old-days').selectOption({ label: '3 lata' })
  await expect(page.getByTestId('old-empty')).toBeVisible()
  await page.getByTestId('nav-disk').click()
  // A place chosen there is not chosen here.
  await expect(page.getByTestId('detail-path')).toHaveCount(0)
  await page.getByTestId('nav-old').click()
  await expect(page.getByTestId('old-size').locator('option:checked')).toHaveText('ponad 5 GB')
  expect(errors).toEqual([])
  await app.close()
})

test('„Usuń” działa stąd tak samo jak na „Dysku”', async () => {
  const { app, page, errors } = await scanned()
  const table = await old(page)
  const name = await table.getByTestId('row-name').first().innerText()
  await table.getByTestId('table-row').first().click()
  await page.getByTestId('detail-remove').click()
  await page.getByTestId('remove-move').click()
  await expect(page.getByTestId('toast').last()).toContainText(`Przeniesiono do kwarantanny: „${name}”`)
  await expect(row(table, name)).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('przenoszenie: folder z okna Windowsa, praca w tle, oryginał w kwarantannie', async () => {
  const note = 'Na nowym miejscu te pliki będą mogły otworzyć także inne konta tego komputera.'
  const { app, page, errors } = await scanned({ RS_FAKE_MOVE_MS: '60', RS_FAKE_MOVE_NOTE: note })
  const table = await old(page)
  const name = await table.getByTestId('row-name').first().innerText()
  await table.getByTestId('table-row').first().click()
  await page.getByTestId('detail-move').click()
  await expect(page.getByTestId('move-go')).toBeDisabled()
  await page.getByTestId('move-pick').click()
  await expect(page.getByTestId('move-folder')).toHaveText(`D:\\Archiwum\\${name}`)
  // Before the click, not after the copying.
  await expect(page.getByTestId('move-note')).toHaveText(note)
  await shot(page, 'przenies')
  await page.getByTestId('move-go').click()
  await expect(page.getByTestId('move-progress')).toContainText('Kopiuję')
  await shot(page, 'przenies-postep')
  await page.getByTestId('move-hide').click()
  await expect(page.getByTestId('move-strip')).toContainText(`Przenoszę „${name}”`)
  await page.getByTestId('nav-disk').click()
  await expect(page.getByTestId('move-strip')).toBeVisible()
  await expect(page.getByTestId('move-result')).toContainText('Oryginał leży w kwarantannie.', { timeout: 15_000 })
  await expect(page.getByTestId('move-to')).toHaveText(`D:\\Archiwum\\${name}`)
  await shot(page, 'przenies-wynik')
  await page.getByRole('button', { name: 'Przejdź do Kwarantanny' }).click()
  await expect(page.getByTestId('bin-content')).toContainText(name)
  expect(errors).toEqual([])
  await app.close()
})

test('„Przerwij”, odmowa i błąd w trakcie zostawiają oryginał i mówią o tym', async () => {
  const slow = await scanned({ RS_FAKE_MOVE_MS: '400' })
  await (await old(slow.page)).getByTestId('table-row').first().click({ button: 'right' })
  await slow.page.getByTestId('menu-move').click()
  await slow.page.getByTestId('move-pick').click()
  await slow.page.getByTestId('move-go').click()
  await slow.page.getByTestId('move-stop').click()
  await expect(slow.page.getByTestId('toast').last()).toContainText('Przerwano. Oryginał jest na swoim miejscu')
  await expect(slow.page.getByTestId('move-dialog')).toHaveCount(0)
  await slow.app.close()

  const refused = await scanned({ RS_FAKE_MOVE: 'refuse' })
  await (await old(refused.page)).getByTestId('table-row').first().click({ button: 'right' })
  await refused.page.getByTestId('menu-move').click()
  await refused.page.getByTestId('move-pick').click()
  // The choice of the folder is enough to hear it.
  await expect(refused.page.getByTestId('move-error')).toContainText('To ten sam dysk.')
  await refused.page.getByTestId('move-go').click()
  await expect(refused.page.getByTestId('move-error')).toContainText('To ten sam dysk.')
  // Another folder can be tried from the same window.
  await expect(refused.page.getByTestId('move-pick')).toBeEnabled()
  await refused.app.close()

  const { app, page } = await scanned({ RS_FAKE_MOVE: 'fail' })
  const table = await old(page)
  const name = await table.getByTestId('row-name').first().innerText()
  await table.getByTestId('table-row').first().click()
  await page.getByTestId('detail-move').click()
  await page.getByTestId('move-pick').click()
  await page.getByTestId('move-go').click()
  await expect(page.getByTestId('move-error')).toHaveText('Plik zmienił się w trakcie kopiowania. Oryginał jest na swoim miejscu.')
  await expect(page.getByTestId('move-go')).toBeEnabled()
  await shot(page, 'przenies-blad')
  await page.getByTestId('move-dialog').getByRole('button', { name: 'Anuluj' }).click()
  await expect(page.getByTestId('move-result')).toHaveCount(0)
  await expect(row(table, name)).toHaveCount(1)
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-content')).toContainText('Kwarantanna jest pusta.')
  await app.close()
})

test('kopia po przerwanym przenoszeniu czeka na kliknięcie i idzie do kwarantanny', async () => {
  const copy = 'D:\\Archiwum\\~RegulatedSpace 0123456789abcdef.tmp'
  const { app, page, errors } = await scanned({ RS_FAKE_LEFT: copy })
  await expect(page.getByTestId('left-copy')).toContainText(copy)
  await expect(page.getByTestId('left-copy')).toContainText('Najpierw sprawdź, czy oryginał jest na swoim miejscu: „C:\\Users\\Test\\Videos\\nagranie.mkv”. Jeśli go nie ma, ta kopia może być jedyna.')
  await shot(page, 'kopia-dysk')
  await page.getByTestId('nav-todo').click()
  await expect(page.getByTestId('left-copy')).toContainText('150 MB')
  await shot(page, 'kopia-do-zrobienia')
  await page.getByTestId('left-put').click()
  await expect(page.getByTestId('toast').last()).toContainText('sprawdź, czy oryginał jest na swoim miejscu')
  await expect(page.getByTestId('left-copies')).toHaveCount(0)
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-content')).toContainText(copy)
  expect(errors).toEqual([])
  await app.close()
})

test('plik maszyny wirtualnej jest na liście, a przy przycisku stoi, czemu nie da się go przenieść', async () => {
  const { app, page, errors } = await scanned()
  const table = await old(page)
  await row(table, 'pamiec.vmem').click()
  await expect(page.getByTestId('detail-move')).toBeDisabled()
  await expect(page.getByTestId('detail-stays')).toContainText('To plik maszyny wirtualnej.')
  await shot(page, 'stare-maszyna')
  expect(errors).toEqual([])
  await app.close()
})

test('plik z chmury zostaje w niej, a program Windowsa nie daje się przenieść', async () => {
  const { app, page, errors } = await scanned({ RS_FAKE_CLOUD: '2', RS_FAKE_PINNED: '3' })
  const folders = page.getByTestId('folders-table')
  for (const name of ['Users', 'Test']) await row(folders, name).getByTestId('tree-toggle').click()
  await row(folders, 'OneDrive').click({ button: 'right' })
  await expect(page.getByTestId('menu-move')).toHaveCount(0)
  await page.getByTestId('menu-cloud').click()
  await expect(page.getByTestId('free-pins')).toContainText('Jeśli coś w tym folderze jest oznaczone „Zawsze zachowuj na tym urządzeniu”, program zdejmie to oznaczenie')
  await shot(page, 'chmura-pytanie')
  await page.getByTestId('free-go').click()
  await expect(page.getByTestId('free-result')).toContainText('Tylko w chmurze zostanie: 12')
  await expect(page.getByTestId('free-result')).toContainText(/zdjęte z: 3\smiejsc\./)
  await expect(page.getByTestId('free-skipped')).toContainText('nie ma jeszcze ostatnich zmian')
  await shot(page, 'chmura-wynik')
  await page.getByTestId('free-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await row(folders, 'Users').getByTestId('tree-toggle').click()
  await row(folders, 'Windows').click({ button: 'right' })
  await expect(page.getByTestId('menu-move')).toContainText('To plik Windowsa.')
  expect(errors).toEqual([])
  await app.close()
})
