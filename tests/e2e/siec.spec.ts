/** A network disk from end to end: everything the other disks can do, and in words what it cannot (docs/kontrakty.md 10). */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import type { VolumeInfo } from '../../src/shared/api'
import { ScanView } from '../../src/scan/view'
import { formatSize } from '../../src/shared/format'
import { buildScan, type TestDir } from '../helpers/rsscan'
import { otherVolumes } from '../helpers/sampleScan'
import { launch, test } from './app'

/** A picture for a look by eye, only when asked for: RS_SHOTS=<folder>. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.RS_SHOTS) await page.screenshot({ path: `${process.env.RS_SHOTS}/${name}.png` })
}
const small = (app: ElectronApplication): Promise<void> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 680))

const GB = 1024 ** 3
const NOW = Math.floor(Date.now() / 1000)
const file = (gb: number, days: number) => ({ alloc: gb * GB, size: gb * GB, mtime: NOW - days * 86_400, ctime: NOW - days * 86_400 })
const FILM = 'N:\\Filmy\\Wakacje.mp4'
/** What the folder with other people's things would be on a real server is not here: only what this account may see. */
const N: TestDir = {
  Filmy: { 'Wakacje.mp4': file(4, 500), 'Wakacje (1).mp4': file(4, 20), 'Koncert.mkv': file(3, 400) },
  Archiwum: { 'laptop 2019.zip': file(12, 900), 'Zdjęcia 2015': { 'a.tif': file(1, 800), 'b.tif': file(1, 800) } },
  SteamLibrary: { steamapps: { shadercache: { 440: { 'shadery.bin': file(1.5, 90) } } } },
  Drobne: Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`wpis ${i}.txt`, { alloc: 4096, size: 900, mtime: NOW - 86_400, ctime: NOW - 86_400 }])),
  '#recycle': { 'stary.mkv': file(5, 700) }
}
const C: TestDir = { Users: { Test: { Videos: { 'Wakacje.mp4': file(4, 300), 'inny.mp4': file(2, 10) } } } }

const volumeC = { letter: 'C', path: 'C:\\', label: 'System', fs: 'NTFS', serial: 'TEST-C', clusterBytes: 4096, totalBytes: 500 * GB, kind: 'internal' as const, system: true }
const volumeN = { ...otherVolumes().find((v) => v.letter === 'N')!, fs: 'ext4' }
const { usedBytes: _u, freeBytes: _f, method: _m, drives: _d, ...inScanN } = volumeN

const NET_HEADER = { source: 'walk' as const, volume: inScanN, windows: { usedBefore: volumeN.usedBytes, usedAfter: volumeN.usedBytes }, accounts: [] }

interface Start {
  env?: Record<string, string>
  /** Scans already in the history, by their letters; the disk N: can be scanned anyway. */
  history?: string
  /** The same scan of N: from a hundred days ago with less in it. */
  before?: TestDir
  /** What the agent says of N: besides the usual. */
  net?: Partial<VolumeInfo>
  /** Another letter for a share, with the same scan as N:. */
  also?: { letter: string; share: string }
  /** „Nie ruszać”. */
  marked?: string[]
  /** What RS_FAKE_NET puts into the quarantine was moved there by somebody else; `new journal`: this computer has lost its own list of moves. */
  foreign?: 'other' | 'new journal'
  /** The server does not say where its folders really lie. */
  links?: boolean
}
/** As the program writes down what it moved itself; the things are those of tests/fakes/net-data.mjs. */
const OWN_MOVES = [['siec-2', 'N:\\Filmy\\urodziny.mkv', 2, 1], ['siec-1', 'N:\\Archiwum\\kopia starego laptopa.zip', 7, 19]].map(([id, path, gb, days]) => ({ id: `wpis-${id}`, at: Date.now() - Number(days) * 86_400_000, what: 'przeniesienie', summary: 'Przeniesiono do kwarantanny', path, files: 1, bytes: Number(gb) * GB, ok: true, undo: { kind: 'kwarantanna', id } }))

/** An older entry about something else: the journal reaches back so far, and says nothing of the two. */
const OLDER = [{ id: 'wpis-dawny', at: Date.now() - 60 * 86_400_000, what: 'przywrocenie', summary: 'Przywrócono z kwarantanny', path: 'N:\\Filmy\\Koncert.mkv', files: 1, bytes: GB, ok: true, undo: null }]

async function start({ env: given = {}, history = '', before, net: about = {}, also, marked, foreign, links }: Start = {}) {
  const env: Record<string, string> = { ...given, ...(links && { RS_FAKE_NET_LINKS: '1' }) }
  const header = { ...NET_HEADER, ...(links && { serverLinks: 'unknown' as const }) }
  const dir = mkdtempSync(join(tmpdir(), 'rs-e2e-siec-'))
  const userData = join(dir, 'userData')
  mkdirSync(join(userData, 'scans'), { recursive: true })
  const at = Date.now() - 60_000
  const keep = (id: string, bytes: Uint8Array): void => {
    writeFileSync(join(userData, 'scans', `${id}.rss.gz`), gzipSync(bytes))
    writeFileSync(join(userData, 'scans', `${id}.json`), JSON.stringify(new ScanView(id, bytes).summary()))
  }
  const net = buildScan({ tree: N, header: { ...header, startedAt: at, finishedAt: at + 1000 } })
  const own = buildScan({ tree: C, header: { startedAt: at, finishedAt: at + 1000, volume: volumeC } })
  if (history.includes('C')) keep('c0000000-0000-4000-8000-000000000000', own)
  if (env.RS_FAKE_NET && foreign !== 'new journal') writeFileSync(join(userData, 'net-journal.json'), JSON.stringify(foreign ? OLDER : OWN_MOVES))
  if (marked) writeFileSync(join(userData, 'settings.json'), JSON.stringify({ updates: { enabled: false }, keep: marked }))
  if (also) keep('d0000000-0000-4000-8000-000000000000', buildScan({ tree: N, header: { ...NET_HEADER, volume: { ...inScanN, letter: also.letter, path: `${also.letter}:\\` }, startedAt: at, finishedAt: at + 1000 } }))
  if (history.includes('N')) keep('a0000000-0000-4000-8000-000000000000', net)
  if (before) keep('b0000000-0000-4000-8000-000000000000', buildScan({ tree: before, header: { ...NET_HEADER, startedAt: at - 100 * 86_400_000, finishedAt: at - 100 * 86_400_000 + 1000 } }))
  // The scan the program makes itself is of now: what was moved a moment ago is not in the one from the history.
  writeFileSync(join(dir, 'n.rss'), buildScan({ tree: N, header: { ...header, startedAt: Date.now(), finishedAt: Date.now() + 100 } }))
  const volumes = [{ ...volumeC, usedBytes: 100 * GB, freeBytes: 400 * GB, method: 'mft', drives: [0] }, { ...volumeN, ...about }, ...(also ? [{ ...volumeN, ...also, path: `${also.letter}:\\` }] : [])]
  const log = join(dir, 'log.txt')
  const launched = await launch({ userData, env: { RS_FAKE_SCAN_N: join(dir, 'n.rss'), RS_FAKE_VOLUMES: JSON.stringify(volumes), RS_FAKE_LOG: log, ...env } })
  await small(launched.app)
  return { ...launched, dir, commands: (): string[] => readFileSync(log, 'utf8').split('\n') }
}

const row = (table: Locator, name: string): Locator => table.getByTestId('table-row').filter({ has: table.page().getByTestId('row-name').getByText(name, { exact: true }) })
const toasts = (page: Page): Locator => page.getByTestId('toast').filter({ hasNotText: 'jest gotowy' })
const dialog = (page: Page): Locator => page.getByTestId('remove-dialog')
const lying = (page: Page): Locator => page.getByTestId('bin-table').getByTestId('table-row')
const view = (page: Page, name: string): Promise<void> => page.getByTestId('views').getByText(name, { exact: true }).click({ timeout: 30_000 })

/** The page of the disk N:, with a scan just made by the click. */
async function scanned(page: Page): Promise<Locator> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-N').getByTestId('scan-start').click()
  await expect(page.getByTestId('scan-history').locator('option')).toHaveCount(1, { timeout: 30_000 })
  await expect(page.getByTestId('scan-progress')).toHaveCount(0)
  const folders = page.getByTestId('folders-table')
  await row(folders, 'Filmy').getByTestId('tree-toggle').click()
  return folders
}
/** The page of the disk N: with the scan from the history. */
async function opened(page: Page): Promise<void> {
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('disk-N').click()
  await expect(page.getByTestId('sum-files')).toBeVisible({ timeout: 30_000 })
}

test('pełna droga: skan, kwarantanna, przywrócenie i trwałe usunięcie za zgodą', async () => {
  const { app, page, errors, commands } = await start()
  const folders = await scanned(page)
  await expect(page.getByTestId('scan-state')).toHaveText('✓ Skan pełny')
  const film = row(folders, 'Wakacje.mp4')
  await film.click()
  await expect(page.getByTestId('detail-path')).toHaveText(FILM)
  await expect(page.getByTestId('detail-remove')).toBeEnabled()
  await page.getByTestId('detail-remove').click()
  await expect(dialog(page).getByTestId('remove-move')).toHaveText(`Przenieś do kwarantanny: ${formatSize(4 * GB)}`)
  await expect(dialog(page)).toContainText('Windows zapyta o zgodę.')
  await expect(dialog(page)).not.toContainText('dwa razy')
  await shot(page, 'siec-usun-okno')
  await dialog(page).getByTestId('remove-move').click()
  await expect(toasts(page)).toContainText('Przeniesiono do kwarantanny: „Wakacje.mp4”')
  await expect(film).toContainText('w kwarantannie')
  // By the agent with the rights of the user, never by the service.
  expect(commands()).toContain('net.put')
  expect(commands()).not.toContain('q.put')

  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 1 pozycja, 1 plik, 4,0 GB.')
  await expect(lying(page).getByTestId('row-path')).toContainText('Wakacje.mp4')
  await expect(page.getByTestId('bin-gaps')).toHaveCount(0)
  await lying(page).click()
  await shot(page, 'siec-kwarantanna')
  await page.getByTestId('row-restore').click()
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  await page.getByTestId('nav-disk').click()
  await expect(film).not.toContainText('w kwarantannie')

  // Again, and this time for good.
  await film.click()
  await page.keyboard.press('Delete')
  await dialog(page).getByTestId('remove-move').click()
  await expect(film).toContainText('w kwarantannie')
  await page.getByTestId('nav-quarantine').click()
  await lying(page).click()
  await page.getByTestId('row-purge').click()
  await expect(page.getByTestId('purge-consent')).toHaveText('Tego nie da się cofnąć. Windows zapyta o zgodę.')
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page).last()).toContainText('Usunięto trwale: 1 plik, 4,0 GB.')
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  expect(commands().filter((c) => ['net.weigh', 'net.ticket', 'admin.run', 'net.purge'].includes(c))).toEqual(['net.weigh', 'net.ticket', 'admin.run', 'net.purge'])
  await page.getByTestId('nav-disk').click()
  await expect(film).toContainText('usunięte')

  await page.getByTestId('nav-quarantine').click()
  await page.getByRole('radio', { name: 'Dziennik' }).click()
  await expect(page.getByTestId('journal-table').getByTestId('table-row')).toHaveCount(4)
  await shot(page, 'siec-dziennik')
  expect(errors).toEqual([])
  await app.close()
})

test('„Usuń trwale” od razu z dysku: bez zgody wszystko wraca, a za zgodą znika', async () => {
  const denied = await start({ env: { RS_FAKE_CONSENT: 'deny' } })
  const table = await scanned(denied.page)
  await row(table, 'Koncert.mkv').click()
  await denied.page.getByTestId('detail-remove').click()
  await dialog(denied.page).getByTestId('remove-erase').click()
  await expect(dialog(denied.page).getByTestId('remove-error')).toContainText('zgod')
  await dialog(denied.page).getByRole('button', { name: 'Zamknij' }).click()
  await expect(row(table, 'Koncert.mkv')).not.toContainText('w kwarantannie')
  expect(denied.commands()).not.toContain('net.purge')
  await denied.page.getByTestId('nav-quarantine').click()
  await expect(denied.page.getByTestId('bin-empty')).toBeVisible()
  await denied.app.close()

  const { app, page, errors } = await start()
  const folders = await scanned(page)
  await row(folders, 'Koncert.mkv').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-erase').click()
  await expect(toasts(page)).toContainText('Usunięto trwale: 1 plik, 3,0 GB.')
  expect(errors).toEqual([])
  await app.close()
})

test('plik zmieniony po skanie zostaje, a serwer pilnuje swojego Kosza', async () => {
  const { app, page, errors } = await start({ env: { RS_FAKE_NET_CHANGED: 'Koncert' } })
  const folders = await scanned(page)
  await row(folders, 'Koncert.mkv').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(dialog(page).getByTestId('remove-refused')).toContainText('Zeskanuj ten dysk jeszcze raz.')
  await shot(page, 'siec-zmieniony')
  await dialog(page).getByRole('button', { name: 'Zamknij' }).click()
  await row(folders, '#recycle').click()
  await expect(page.getByTestId('detail-remove')).toBeDisabled()
  await expect(page.getByTestId('detail-block')).toContainText('Kosz serwera')
  await expect(page.getByTestId('detail-note')).toContainText('Kosz serwera')
  expect(errors).toEqual([])
  await app.close()
})

test('jedna kwarantanna z obu stron: dwa pytania Windowsa, „Nie” w którymkolwiek zostawia wszystko', async () => {
  const both = { RS_FAKE_QUARANTINE: '1', RS_FAKE_NET: '1' }
  const refusals: Record<string, string>[] = [{ RS_FAKE_NET_CONSENT: 'deny' }, { RS_FAKE_NET_CONSENT: 'allow', RS_FAKE_CONSENT: 'deny' }]
  for (const no of refusals) {
    const { app, page, commands } = await start({ env: { ...both, ...no } })
    await page.getByTestId('nav-quarantine').click()
    await expect(lying(page)).toHaveCount(5)
    await page.getByTestId('bin-all').check()
    await page.getByTestId('bin-purge').click()
    await expect(page.getByTestId('purge-consent')).toContainText('dwa razy')
    if (no.RS_FAKE_CONSENT) await shot(page, 'siec-dwa-pytania')
    await page.getByTestId('purge-confirm').click()
    await expect(page.getByTestId('purge-error')).toContainText('zgod')
    await page.getByTestId('purge-dialog').getByRole('button', { name: 'Zamknij' }).click()
    await expect(lying(page)).toHaveCount(5)
    expect(commands()).not.toContain('net.purge')
    await app.close()
  }
  const { app, page, errors } = await start({ env: both })
  await page.getByTestId('nav-quarantine').click()
  // In the order of their dates, whichever side they are on; what is ready to go stays on top.
  for (const [i, name] of ['instalator starego edytora.exe', 'kopia starego laptopa.zip', 'wersja poprzednia', 'lot nad jeziorem.mp4', 'urodziny.mkv'].entries()) await expect(lying(page).nth(i).getByTestId('row-path')).toContainText(name)
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 5 pozycji, 816 plików, 14,5 GB.')
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-purge').click()
  await expect(page.getByTestId('purge-confirm')).toHaveText('Usuń trwale: 14,5 GB')
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page).last()).toContainText('Usunięto trwale: 816 plików, 14,5 GB.')
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})

test('rzecz, której ten komputer nie przeniósł, wraca dopiero po osobnym pytaniu z pełną ścieżką', async () => {
  const { app, page, errors, commands } = await start({ env: { RS_FAKE_QUARANTINE: '1', RS_FAKE_NET: '1' }, foreign: 'other' })
  await page.getByTestId('nav-quarantine').click()
  await expect(lying(page)).toHaveCount(5)
  await expect(page.getByTestId('row-foreign')).toHaveCount(2)
  await lying(page).filter({ hasText: 'urodziny.mkv' }).click()
  await expect(page.getByTestId('bin-foreign')).toContainText('Przeniesiona na innym komputerze albo przez kogoś innego.')
  await shot(page, 'siec-obca')
  await page.getByTestId('row-restore').click()
  const asks = page.getByTestId('foreign-dialog')
  await expect(asks.getByTestId('foreign-paths')).toHaveText('N:\\Filmy\\urodziny.mkv')
  await shot(page, 'siec-obca-pytanie')
  await asks.getByRole('button', { name: 'Anuluj' }).click()
  await expect(lying(page)).toHaveCount(5)
  expect(commands()).not.toContain('net.restore')

  // Of many at once those of this computer come back, and the others still wait for an answer.
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-restore').click()
  await expect(asks.getByTestId('path-row')).toHaveCount(2)
  await expect(lying(page)).toHaveCount(2)
  expect(commands()).not.toContain('net.restore')
  await shot(page, 'siec-obce-pytanie')
  await asks.getByTestId('foreign-confirm').click()
  await expect(page.getByTestId('bin-empty')).toBeVisible()
  await expect(asks).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('komputer bez swojego dziennika nie wie, kto przeniósł rzecz, i nie mówi, że ktoś inny', async () => {
  const { app, page, errors } = await start({ env: { RS_FAKE_NET: '1' }, foreign: 'new journal' })
  await page.getByTestId('nav-quarantine').click()
  await lying(page).filter({ hasText: 'urodziny.mkv' }).click()
  await expect(page.getByTestId('bin-foreign')).toContainText('Nie wiadomo')
  await page.getByTestId('row-restore').click()
  const asks = page.getByTestId('foreign-dialog')
  await expect(asks).toContainText('Nie wiadomo, kto ją tu przeniósł: dziennik tego komputera nic o tym nie mówi, bo jest pusty, nieczytelny albo nie sięga tak daleko wstecz.')
  await expect(asks).not.toContainText('innym komputerze')
  await shot(page, 'siec-bez-dziennika')
  await asks.getByTestId('foreign-confirm').click()
  await expect(lying(page)).toHaveCount(1)
  expect(errors).toEqual([])
  await app.close()
})

test('rzecz, której ktoś zmienił miejsce powrotu po pytaniu, zostaje, a lista pokazuje nowe miejsce', async () => {
  const { app, page, errors } = await start({ env: { RS_FAKE_NET: '1', RS_FAKE_NET_ELSEWHERE: 'urodziny' } })
  await page.getByTestId('nav-quarantine').click()
  await lying(page).filter({ hasText: 'urodziny.mkv' }).click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page).last()).toContainText('Nie przywrócono N:\\Filmy\\urodziny.mkv.')
  await expect(toasts(page).last()).toContainText('wróciłaby w inne miejsce')
  await shot(page, 'siec-inne-miejsce')
  await expect(lying(page)).toHaveCount(2)
  await lying(page).filter({ hasText: 'urodziny.mkv' }).click()
  await page.getByTestId('row-restore').click()
  await expect(page.getByTestId('foreign-dialog').getByTestId('foreign-paths')).toHaveText('N:\\Filmy\\Autostart\\urodziny.mkv')
  expect(errors).toEqual([])
  await app.close()
})

test('na dysku leży co innego, niż mówi opis: jedna odmowa z nową liczbą, a druga próba usuwa', async () => {
  const { app, page, errors, commands } = await start({ env: { RS_FAKE_NET: '1', RS_FAKE_NET_REALLY: String(6 * GB) } })
  await page.getByTestId('nav-quarantine').click()
  const film = lying(page).filter({ hasText: 'urodziny.mkv' })
  await expect(film).toContainText('2,0 GB')
  await film.click()
  await page.getByTestId('row-purge').click()
  await page.getByTestId('purge-confirm').click()
  await expect(page.getByTestId('purge-error')).toHaveText('Zawartość kwarantanny zmieniła się od otwarcia tego okna: teraz to 1 plik, 6,0 GB. Nic nie zostało usunięte. Sprawdź listę jeszcze raz.')
  await shot(page, 'siec-inna-liczba')
  expect(commands()).not.toContain('net.ticket')
  await page.getByTestId('purge-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(film).toContainText('6,0 GB')
  await expect(page.getByTestId('bin-sum')).toContainText('13,0 GB')
  if (!(await page.getByTestId('row-purge').isVisible())) await film.click()
  await page.getByTestId('row-purge').click()
  await expect(page.getByTestId('purge-confirm')).toHaveText('Usuń trwale: 6,0 GB')
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page).last()).toContainText('Usunięto trwale: 1 plik, 6,0 GB.')
  await expect(lying(page)).toHaveCount(1)
  expect(errors).toEqual([])
  await app.close()
})

test('serwer nie podaje, gdzie leżą jego foldery: mówi to skan, pytanie o usunięcie, przenoszenie i czyszczenie', async () => {
  const { app, page, errors } = await start({ history: 'CN', links: true })
  const says = 'Nie wiadomo, czy są tu skróty serwera do innych miejsc.'
  await opened(page)
  await expect(page.getByTestId('server-links')).toContainText('te same pliki mogą być policzone więcej niż raz')
  await shot(page, 'skroty-skan')
  const folders = page.getByTestId('folders-table')
  await row(folders, 'Filmy').click()
  await page.getByTestId('detail-remove').click()
  await expect(dialog(page).getByTestId('remove-links')).toContainText(says)
  await shot(page, 'skroty-usun')
  await dialog(page).getByRole('button', { name: 'Anuluj' }).click()

  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: ['C:\\Archiwum'] })) as unknown as typeof dialog.showOpenDialog
  })
  await page.getByTestId('detail-more').click()
  await page.getByRole('menuitem', { name: /Przenieś/ }).click()
  await page.getByTestId('move-pick').click()
  await expect(page.getByTestId('move-dialog')).toContainText(says)
  await shot(page, 'skroty-przenies')
  await page.keyboard.press('Escape')

  await page.getByTestId('nav-clean').click()
  await page.getByTestId('clean-shaders-steam-box').check({ timeout: 30_000 })
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-note')).toContainText('Miejsca na dysku sieciowym: nie wiadomo, czy są tu skróty serwera do innych miejsc.')
  await shot(page, 'skroty-czyszczenie')
  expect(errors).toEqual([])
  await app.close()
})

test('serwer z własnym Koszem: zdanie przed pytaniem Windowsa, w wyniku i w dzienniku', async () => {
  const says = 'Ten serwer ma własny Kosz, więc miejsce może się nie zwolnić, dopóki go nie opróżnisz.'
  const { app, page, errors, commands } = await start({ env: { RS_FAKE_NET: '1', RS_FAKE_NET_BIN: says } })
  await page.getByTestId('nav-quarantine').click()
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-purge').click()
  await page.getByTestId('purge-confirm').click()
  await expect(page.getByTestId('purge-noted')).toContainText(says)
  await shot(page, 'siec-kosz-pytanie')
  // Closed and opened anew it says so again: nobody has to remember what an earlier window said.
  await page.getByTestId('purge-dialog').getByRole('button', { name: 'Anuluj' }).click()
  await page.getByTestId('bin-purge').click()
  await expect(page.getByTestId('purge-noted')).toHaveCount(0)
  await page.getByTestId('purge-confirm').click()
  await expect(page.getByTestId('purge-noted')).toContainText(says)
  expect(commands()).not.toContain('net.ticket')
  await page.getByTestId('purge-confirm').click()
  await expect(toasts(page).last()).toContainText(`Usunięto: 2 pliki, 9,0 GB. ${says}`)
  await page.getByRole('radio', { name: 'Dziennik' }).click()
  const entry = page.getByTestId('journal-table').getByTestId('table-row').first()
  await expect(entry).toContainText('Usunięcie z kwarantanny')
  await expect(entry).toContainText('nie wiadomo')
  await entry.click()
  await expect(page.getByTestId('journal-may-stay')).toBeVisible()
  await shot(page, 'siec-kosz-dziennik')
  expect(errors).toEqual([])
  await app.close()
})

test('zerwane połączenie w połowie usuwania: wynik mówi, co zniknęło, a reszta leży', async () => {
  const { app, page } = await start({ env: { RS_FAKE_NET: '1', RS_FAKE_NET_PURGE: 'part' } })
  await page.getByTestId('nav-quarantine').click()
  await page.getByTestId('bin-all').check()
  await page.getByTestId('bin-purge').click()
  await page.getByTestId('purge-confirm').click()
  await expect(page.getByTestId('purge-error')).toContainText('przerwane')
  await shot(page, 'siec-zerwane')
  await page.getByTestId('purge-dialog').getByRole('button', { name: 'Zamknij' }).click()
  await expect(lying(page)).toHaveCount(1)
  await app.close()
})

test('cisza i cudze rzeczy: reszta kwarantanny działa, a dziennik cofa', async () => {
  const quiet = join(mkdtempSync(join(tmpdir(), 'rs-e2e-cisza-')), 'cisza')
  const { app, page, errors } = await start({ env: { RS_FAKE_QUARANTINE: '1', RS_FAKE_NET: '1', RS_FAKE_NET_SILENT: quiet, RS_FAKE_NET_OTHERS: 'Na dysku N: leżą też rzeczy innego konta: 3 foldery. Program ich nie rusza.' } })
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-gaps')).toContainText('rzeczy innego konta')
  await expect(lying(page)).toHaveCount(5)

  await page.getByRole('radio', { name: 'Dziennik' }).click()
  const journal = page.getByTestId('journal-table').getByTestId('table-row')
  await journal.filter({ hasText: 'urodziny.mkv' }).click()
  await page.getByTestId('journal-restore').click()
  await expect(toasts(page).last()).toContainText('Przywrócono: 1 pozycja.')

  writeFileSync(quiet, '')
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('nav-quarantine').click()
  await page.getByRole('radio', { name: 'Zawartość' }).click()
  await expect(lying(page)).toHaveCount(3)
  await expect(page.getByTestId('bin-gaps')).toContainText('nie odpowiada')
  await shot(page, 'siec-cisza')
  rmSync(quiet)
  await page.getByTestId('nav-disk').click()
  await page.getByTestId('nav-quarantine').click()
  await expect(lying(page)).toHaveCount(4)
  expect(errors).toEqual([])
  await app.close()
})

test('duplikaty na dysku sieciowym i między dyskami', async () => {
  const readable = { [FILM]: 4 * GB, 'N:\\Filmy\\Wakacje (1).mp4': 4 * GB, 'C:\\Users\\Test\\Videos\\Wakacje.mp4': 4 * GB }
  const { app, page, errors, commands } = await start({ history: 'CN', env: { RS_FAKE_DOUBLES: JSON.stringify(readable) } })
  await opened(page)
  await view(page, 'Duplikaty')
  await expect(page.getByTestId('view-doubles')).toContainText('idą przez sieć')
  await page.getByTestId('doubles-others').check()
  await page.getByTestId('doubles-find').click()
  await expect(page.getByTestId('doubles-sum')).toContainText('1 grupa, do odzyskania 8,0 GB', { timeout: 15_000 })
  const table = page.getByTestId('doubles-table')
  await table.getByTestId('table-row').filter({ hasText: 'Wakacje (1).mp4' }).getByRole('checkbox').check()
  await table.getByTestId('table-row').filter({ hasText: 'Videos' }).getByRole('checkbox').check()
  await page.getByTestId('doubles-take').click()
  await expect(page.getByTestId('doubles-dialog')).toContainText('dwa razy')
  await shot(page, 'siec-duplikaty')
  await page.getByTestId('doubles-move').click()
  await expect(toasts(page)).toContainText('Przeniesiono do kwarantanny: 2 pozycje, 8,0 GB.')
  expect(commands()).toEqual(expect.arrayContaining(['net.put', 'q.put']))
  await page.getByTestId('nav-quarantine').click()
  await expect(page.getByTestId('bin-sum')).toHaveText('W kwarantannie: 2 pozycje, 2 pliki, 8,0 GB.')
  expect(errors).toEqual([])
  await app.close()
})

test('przenoszenie z dysku sieciowego: oryginał trafia do kwarantanny na tamtym dysku', async () => {
  const { app, page, errors, commands } = await start({ history: 'N' })
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: ['C:\\Archiwum'] })) as unknown as typeof dialog.showOpenDialog
  })
  await page.getByTestId('nav-old').click()
  await page.getByTestId('old-disk').selectOption({ label: 'N:' })
  await page.getByTestId('old-size').selectOption({ label: 'ponad 100 MB' })
  const table = page.getByTestId('old-table')
  await row(table, 'laptop 2019.zip').click()
  await expect(page.getByTestId('detail-move')).toBeEnabled()
  await expect(page.getByTestId('old-date')).toContainText('Nie wiadomo, czy serwer zapisuje, kiedy plik był otwarty')
  await shot(page, 'siec-stare')
  await page.getByTestId('detail-move').click()
  await page.getByTestId('move-pick').click()
  await page.getByTestId('move-go').click()
  await expect(page.getByTestId('move-result')).toContainText('Oryginał leży w kwarantannie.', { timeout: 15_000 })
  expect(commands()).toContain('net.put')
  expect(commands()).not.toContain('q.put')
  await page.getByTestId('move-done').getByRole('button', { name: 'Przejdź do Kwarantanny' }).click()
  await expect(lying(page).getByTestId('row-path')).toContainText('laptop 2019.zip')
  await expect(page.getByTestId('bin-sum')).toContainText('12,0 GB')
  expect(errors).toEqual([])
  await app.close()
})

test('czyszczenie liczy dysk sieciowy, a przy Koszu mówi, dlaczego nie', async () => {
  const { app, page, errors, commands } = await start({ history: 'CN' })
  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('clean-shaders-steam-size')).toHaveText(/1,5\sGB/, { timeout: 30_000 })
  await page.getByTestId('clean-shaders-steam-box').check()
  await page.getByTestId('clean-go').click()
  await expect(page.getByTestId('clean-confirm-where')).toContainText('N:\\SteamLibrary\\steamapps\\shadercache')
  // The administrator of this computer has no say on the server.
  await expect(page.getByTestId('clean-confirm-back')).not.toContainText('administratora')
  await shot(page, 'siec-czyszczenie')
  await page.getByTestId('clean-confirm-go').click()
  await expect(page.getByTestId('clean-done')).toContainText('Do kwarantanny trafiło 1,5')
  expect(commands()).toContain('net.put')
  await page.getByTestId('clean-undo').click()
  await expect(toasts(page).last()).toContainText('Przywrócono')
  await expect(page.getByTestId('clean-shaders-steam-size')).toHaveText(/1,5\sGB/)
  await page.getByTestId('clean-show-empty').click()
  await expect(page.getByTestId('clean-recycle-bin-partial')).toHaveText('Bez dysku sieciowego N:, bo Windows nie ma na nim Kosza.')
  await page.getByTestId('clean-recycle-bin-partial').scrollIntoViewIfNeeded()
  await shot(page, 'siec-czyszczenie-kosz')
  expect(errors).toEqual([])
  await app.close()
})

test('ta sama liczba na każdym ekranie, a czego tu nie ma, jest powiedziane', async () => {
  const { app, page, errors } = await start({ history: 'N', before: { Filmy: { 'Koncert.mkv': file(3, 400) }, Archiwum: { 'laptop 2019.zip': file(12, 900) } } })
  await opened(page)
  await expect(page.getByTestId('held-open')).toHaveCount(0)
  await page.getByTestId('terms-open').click()
  for (const word of ['0,1%', 'Kosz', 'Trzyma Windows', 'Zdrowie dysku', 'Tylko w chmurze']) await expect(page.getByTestId('terms-dialog')).toContainText(word)
  await shot(page, 'siec-skad-liczby')
  await page.keyboard.press('Escape')

  const size = formatSize(12 * GB)
  const zip = 'laptop 2019.zip'
  await row(page.getByTestId('folders-table'), 'Archiwum').getByTestId('tree-toggle').click()
  await expect(row(page.getByTestId('folders-table'), zip).getByTestId('row-size')).toHaveText(size)
  await view(page, 'Największe pliki')
  await expect(row(page.getByTestId('view-largest'), zip).getByTestId('row-size')).toHaveText(size)
  await view(page, 'Małe pliki')
  await expect(row(page.getByTestId('crowds-table'), 'Drobne').getByTestId('row-files')).toHaveText(/1\s200/)
  await view(page, 'Co przybyło')
  await expect(page.getByTestId('usage')).toBeVisible()
  await expect(page.getByTestId('view-growth')).toContainText('Wakacje.mp4')
  await shot(page, 'siec-przybylo')
  await page.getByTestId('nav-old').click()
  await expect(row(page.getByTestId('old-table'), zip).getByTestId('row-size')).toHaveText(size)

  // The bin of the server is nobody's old file, and nothing about it is to be done here.
  await page.getByTestId('nav-todo').click()
  const todo = page.getByTestId('todo-miejsce')
  await expect(todo.getByTestId('todo-item').filter({ hasText: 'Stare pliki na dysku N:' })).toContainText(/[\d,]+\sGB/)
  await expect(todo).not.toContainText('Kosz')
  await shot(page, 'siec-do-zrobienia')
  expect(errors).toEqual([])
  await app.close()
})

test('pomocnika można usunąć, gdy leżą tylko rzeczy z dysku sieciowego, i okno mówi, co to zmienia', async () => {
  const { app, page, errors } = await start({ env: { RS_FAKE_NET: '1' } })
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await expect(page.getByTestId('helper-remove-network')).toContainText(/W kwarantannie na dysku sieciowym N: leżą 2\spozycje, 9,0\sGB\./)
  await shot(page, 'siec-usun-pomocnika')
  await page.getByTestId('helper-remove-confirm').click()
  await expect(page.getByTestId('helper-remove-dialog')).toHaveCount(0)
  // Without the helper what lies on the server still comes back.
  await page.getByTestId('nav-quarantine').click()
  await expect(lying(page)).toHaveCount(2)
  await lying(page).first().click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page).last()).toContainText('Przywrócono: 1 pozycja.')
  await shot(page, 'siec-bez-pomocnika')
  expect(errors).toEqual([])
  await app.close()
})

test('udział tego komputera: poza sumami, ze zdaniem dlaczego, a „nie ruszać” ze zwykłego dysku działa i tu', async () => {
  const kept = 'C:\\Users\\Test\\Dane\\Filmy\\Wakacje.mp4'
  const { app, page, errors, commands } = await start({ history: 'CN', net: { share: '\\\\KOMPUTER\\Dane', own: true }, marked: [kept] })
  await opened(page)
  await expect(page.getByTestId('own-share')).toHaveText('To folder tego komputera, udostępniony w sieci. Te same pliki są też na jego zwykłym dysku, więc usunięcie ich tutaj usuwa je i tam.')
  await shot(page, 'udzial-dysk')
  await page.getByTestId('all-disks').click()
  await expect(page.getByTestId('all-twice')).toHaveText('Poza sumą i listą plików: N:, bo to folder tego komputera. Jeśli dysk, na którym ten folder leży, nie ma skanu, te pliki nie są policzone.')
  await expect(page.getByTestId('all-files-N')).toHaveCount(0)
  await shot(page, 'udzial-wszystkie')

  await page.getByTestId('disk-N').click()
  const folders = page.getByTestId('folders-table')
  await row(folders, 'Filmy').getByTestId('tree-toggle').click()
  await row(folders, 'Wakacje.mp4').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(page.getByText(`To może być to samo miejsce, które oznaczono „nie ruszać”: ${kept}.`).first()).toBeVisible()
  await shot(page, 'udzial-nie-ruszac')
  expect(commands()).not.toContain('net.put')
  await page.keyboard.press('Escape')
  // Everything else there can be moved to its quarantine.
  await row(folders, 'Koncert.mkv').click()
  await page.getByTestId('detail-remove').click()
  await dialog(page).getByTestId('remove-move').click()
  await expect(toasts(page).last()).toContainText('Przeniesiono do kwarantanny: „Koncert.mkv”')

  await page.getByTestId('nav-clean').click()
  await expect(page.getByTestId('clean-gap').first()).toContainText('Dysk N: to folder tego komputera, więc jego skan nie jest tu liczony. Jeśli dysk, na którym ten folder leży, nie ma skanu, te pliki nie są policzone.', { timeout: 30_000 })
  await shot(page, 'udzial-czyszczenie')
  await page.getByTestId('nav-todo').click()
  await expect(page.getByTestId('todo-item').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('todo-item').filter({ hasText: 'N:' })).toHaveCount(0)
  await shot(page, 'udzial-do-zrobienia')
  expect(errors).toEqual([])
  await app.close()
})

test('udział tego komputera ze znanym folderem: „nie ruszać” patrzy na miejsce, a bez niego Ustawienia mówią, co zrobić', async () => {
  const known = await start({ history: 'CN', net: { share: '\\\\KOMPUTER\\Dane', own: true, ownFolder: 'D:\\Zbiory' }, marked: ['C:\\Inne\\Filmy\\Wakacje.mp4', 'D:\\Zbiory\\Filmy\\Koncert.mkv'] })
  await opened(known.page)
  const folders = known.page.getByTestId('folders-table')
  await row(folders, 'Filmy').getByTestId('tree-toggle').click()
  // Only the names are alike: another folder.
  await row(folders, 'Wakacje.mp4').click()
  await known.page.getByTestId('detail-remove').click()
  await dialog(known.page).getByTestId('remove-move').click()
  await expect(toasts(known.page).last()).toContainText('Przeniesiono do kwarantanny: „Wakacje.mp4”')
  await row(folders, 'Koncert.mkv').click()
  await known.page.getByTestId('detail-remove').click()
  await dialog(known.page).getByTestId('remove-move').click()
  await expect(known.page.getByText('To może być to samo miejsce, które oznaczono „nie ruszać”: D:\\Zbiory\\Filmy\\Koncert.mkv.').first()).toBeVisible()
  await known.page.keyboard.press('Escape')
  await known.page.getByTestId('nav-settings').click()
  await expect(known.page.getByTestId('keep-row')).toHaveCount(2)
  await expect(known.page.getByTestId('keep-shares')).toHaveCount(0)
  expect(known.errors).toEqual([])
  await known.app.close()

  const { app, page, errors } = await start({ net: { share: '\\\\KOMPUTER\\Dane', own: true }, marked: ['C:\\Inne\\Filmy'] })
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('keep-shares')).toHaveText('Dysk sieciowy N: może pokazywać folder tego komputera, ale Windows nie podaje który. Ten sam folder na zwykłym dysku oznacz osobno.')
  await page.getByTestId('settings-keep').scrollIntoViewIfNeeded()
  await shot(page, 'ustawienia-nie-ruszac')
  expect(errors).toEqual([])
  await app.close()
})

test('ten sam udział pod dwiema literami liczy się raz, a dwa udziały jednego serwera mają zdanie', async () => {
  const one = await start({ history: 'CN', also: { letter: 'Z', share: '\\\\serwer\\dane' } })
  await one.page.getByTestId('nav-disk').click()
  await one.page.getByTestId('all-disks').click()
  await expect(one.page.getByTestId('all-twice')).toHaveText('Poza sumą i listą plików: Z:, bo pokazuje te same pliki co dysk N:.')
  await expect(one.page.getByTestId('all-overlap')).toHaveCount(0)
  await shot(one.page, 'dwie-litery-wszystkie')
  await one.page.getByTestId('nav-clean').click()
  await expect(one.page.getByTestId('clean-shaders-steam-size')).toHaveText(/1,5\sGB/, { timeout: 30_000 })
  await expect(one.page.getByTestId('clean-gap').first()).toContainText('Dysk Z: pokazuje te same pliki co dysk N:')
  expect(one.errors).toEqual([])
  await one.app.close()

  const two = await start({ history: 'CN', also: { letter: 'Z', share: '\\\\serwer\\foto' } })
  await two.page.getByTestId('nav-disk').click()
  await two.page.getByTestId('all-disks').click()
  await expect(two.page.getByTestId('all-overlap')).toHaveText('Dyski sieciowe N: i Z: mogą częściowo pokazywać te same pliki. Takie pliki są tu wtedy policzone więcej niż raz.')
  await expect(two.page.getByTestId('all-files-Z')).toBeVisible()
  await shot(two.page, 'dwa-udzialy-wszystkie')
  await two.page.getByTestId('nav-clean').click()
  await expect(two.page.getByTestId('clean-shaders-steam-size')).toHaveText(/3,0\sGB/, { timeout: 30_000 })
  await expect(two.page.getByTestId('clean-gap').first()).toContainText('mogą częściowo pokazywać te same pliki')
  await shot(two.page, 'dwa-udzialy-czyszczenie')
  expect(two.errors).toEqual([])
  await two.app.close()
})

test('zepsuty pomocnik da się usunąć, choć jego kwarantanny nie da się odczytać, a zajęta nazwa jest powiedziana', async () => {
  const { app, page, errors } = await start({ env: { RS_FAKE_NET: '1', RS_FAKE_HELPER: 'error', RS_FAKE_NET_TAKEN: 'urodziny' } })
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('helper-remove').click()
  await expect(page.getByTestId('helper-remove-unread')).toContainText('Nie udało się sprawdzić, czy coś leży w kwarantannie na dyskach tego komputera.')
  await expect(page.getByTestId('helper-remove-network')).toContainText('N:')
  await shot(page, 'zepsuty-pomocnik')
  await page.getByTestId('helper-remove-confirm').click()
  await expect(page.getByTestId('helper-remove-dialog')).toHaveCount(0)
  await page.getByTestId('nav-quarantine').click()
  await lying(page).filter({ hasText: 'urodziny.mkv' }).click()
  await page.getByTestId('row-restore').click()
  await expect(toasts(page).last()).toContainText('Stara nazwa była zajęta, więc pod nową: N:\\Filmy\\urodziny (1).mkv')
  expect(errors).toEqual([])
  await app.close()
})
