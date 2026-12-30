/** The disks of the disk page and the plain words for what the engine marks. */
import { describe, expect, it } from 'vitest'
import type { CrowdPlace, NodeRow, ScanSummary, VolumeInfo } from '@shared/api'
import { F } from '@shared/scanFormat'
import { diskKey, diskList, scansOf, weekBefore } from '../../src/renderer/features/scan/disks'
import { crowdsWords, flagWords, phaseWords, skipWords, warningFor } from '../../src/renderer/features/scan/words'

const volume = (letter: string, serial: string, extra: Partial<VolumeInfo> = {}): VolumeInfo => ({ letter, path: `${letter}:\\`, label: '', fs: 'NTFS', serial, clusterBytes: 4096, totalBytes: 100, kind: 'internal', system: letter === 'C', usedBytes: 60, freeBytes: 40, method: 'mft', drives: [0], ...extra })

const scan = (id: string, letter: string | null, serial: string, finishedAt: number, extra: Partial<ScanSummary['volume']> = {}): ScanSummary => ({
  id,
  volume: { letter, path: letter ? `${letter}:\\` : '\\\\serwer\\udzial\\', label: 'Stary', fs: 'NTFS', serial, clusterBytes: 4096, totalBytes: 100, kind: 'internal', system: false, ...extra },
  startedAt: finishedAt - 1000,
  finishedAt,
  files: 1,
  folders: 1,
  balance: { usedByWindows: 60, files: 60, accounts: 0, unexplained: 0, changedDuring: 0, complete: true, reasons: [] }
})

describe('lista dysków', () => {
  it('łączy dyski Windowsa z historią po numerze seryjnym i literze', () => {
    const list = diskList([volume('C', 'A'), volume('E', 'B')], [scan('1', 'E', 'B', 5), scan('2', 'C', 'A', 9), scan('3', 'C', 'A', 7), scan('4', 'C', 'inny dysk', 99)])
    expect(list.map((d) => [d.volume?.letter, d.last?.id])).toEqual([
      ['C', '2'],
      ['E', '1'],
      [undefined, '4']
    ])
  })

  it('dysk skopiowany na nowy ma ten sam numer, ale nie te same wyniki', () => {
    const list = diskList([volume('C', 'A'), volume('D', 'A')], [scan('1', 'C', 'A', 5)])
    expect(list.map((d) => [d.volume?.letter, d.last?.id])).toEqual([
      ['C', '1'],
      ['D', undefined]
    ])
  })

  it('dysk z historii, którego teraz nie ma, zostaje na liście', () => {
    const list = diskList([volume('C', 'A')], [scan('1', 'F', 'Z', 5)])
    expect(list.map((d) => [d.volume === null, d.info.letter, d.info.label])).toEqual([
      [false, 'C', ''],
      [true, 'F', 'Stary']
    ])
  })

  it('folder sieciowy bez numeru rozpoznaje po ścieżce, bez względu na wielkość liter', () => {
    const net = volume('N', '', { kind: 'network', path: '\\\\Serwer\\Udzial\\', letter: null, method: 'walk' })
    const list = diskList([net], [scan('1', null, '', 5, { kind: 'network' })])
    expect(list).toHaveLength(1)
    expect(list[0]!.last?.id).toBe('1')
  })

  it('historia jednego dysku od najnowszego', () => {
    const all = [scan('1', 'C', 'A', 5), scan('2', 'C', 'A', 9), scan('3', 'D', 'B', 7)]
    expect(scansOf(all, diskKey(all[0]!.volume)).map((s) => s.id)).toEqual(['2', '1'])
  })
})

const row = (flags: number, extra: Partial<NodeRow> = {}): NodeRow => ({ id: 1, name: 'x', path: 'C:\\x', dir: (flags & F.DIR) !== 0, alloc: 0, size: 0, files: 1, mtime: 0, atime: 0, flags, kind: 'inne', otherNames: 0, note: null, keep: false, inBin: false, gone: false, ...extra })

describe('znaczniki zwykłymi słowami', () => {
  it('nazywa to, co widać na wierszu', () => {
    expect(flagWords(row(0))).toEqual([])
    expect(flagWords(row(F.COMPRESSED))).toEqual(['skompresowany'])
    expect(flagWords(row(F.WOF | F.REPARSE))).toEqual(['skompresowany przez Windows'])
    expect(flagWords(row(F.RECALL | F.CLOUD | F.REPARSE))).toEqual(['tylko w chmurze'])
    expect(flagWords(row(F.CLOUD))).toEqual(['w chmurze'])
    expect(flagWords(row(F.DIR | F.REPARSE | F.SURROGATE))).toEqual(['dowiązanie'])
    expect(flagWords(row(F.DIR | F.DENIED))).toEqual(['nieodczytany'])
    expect(flagWords(row(0, { keep: true }))).toEqual(['nie ruszać'])
  })

  it('mówi o innych nazwach tej samej treści z właściwą odmianą', () => {
    expect(flagWords(row(F.MULTI, { otherNames: 1 }))).toEqual(['ta sama treść pod 1 inną nazwą'])
    expect(flagWords(row(F.LINK, { otherNames: 3 }))).toEqual(['ta sama treść pod 3 innymi nazwami'])
  })

  it('dodatkowa nazwa tłumaczy, czemu nie zajmuje miejsca', () => {
    expect(warningFor(row(F.LINK, { otherNames: 1 }))).toMatch(/liczy się przy innej nazwie/)
    expect(warningFor(row(F.DIR | F.SURROGATE))).toMatch(/nie zagląda/)
    expect(warningFor(row(0))).toBeNull()
  })

  it('fazy skanu i powody pominięcia', () => {
    expect((['starting', 'waiting', 'mft', 'changes', 'names', 'walk', 'write', 'saving', 'cancelling'] as const).map(phaseWords)).toEqual([
      'Zaczynam skan',
      'Czeka na inny dysk',
      'Czytam spis plików',
      'Sprawdzam zmiany z ostatnich minut',
      'Układam foldery',
      'Przechodzę foldery',
      'Zapisuję wynik',
      'Zapisuję wynik',
      'Przerywam skan…'
    ])
    // The helper is updated apart from the window and may be the newer one.
    expect(phaseWords('nowa faza' as never)).toBe('Skanuję dysk')
    expect(skipWords({ path: 'C:\\a', reason: 'denied', detail: '' })).toBe('brak prawa odczytu')
    expect(skipWords({ path: '', reason: 'too-many', detail: '12' })).toBe('lista jest ucięta, dalej jest jeszcze 12')
    expect(skipWords({ path: 'N:\\zdjecia', reason: 'link', detail: 'to skrót serwera do innego miejsca' })).toBe('to skrót serwera do innego miejsca')
    expect(skipWords({ path: 'N:\\zdjecia', reason: 'link', detail: '' })).toBe('skrót serwera do innego miejsca')
  })
})

describe('„Małe pliki”: suma nad listą', () => {
  const MB = 1024 * 1024
  const crowd = (files: number, here: number, alloc: number): CrowdPlace => ({ row: row(F.DIR, { files, alloc }), here, lost: MB, newest: 0, random: false })
  it('liczy pliki, które leżą na dysku, a te tylko w chmurze podaje osobno', () => {
    expect(crowdsWords([crowd(30_000, 5000, 20 * MB), crowd(1000, 1000, 5 * MB)])).toBe(
      '2\u00a0foldery, w których leży co najmniej 1000 małych plików: razem 6\u00a0000\u00a0plików, 25,0\u00a0MB. Z tego 2,0\u00a0MB to puste końcówki, bo każdy plik zajmuje na dysku całe klastry. Tylko w chmurze: jeszcze 25\u00a0000\u00a0plików.'
    )
  })
  it('bez chmury o niej nie mówi', () => expect(crowdsWords([crowd(1000, 1000, MB)])).toMatch(/^1\u00a0folder, w którym .* razem 1\u00a0000\u00a0plików, 1,0\u00a0MB\. Z tego/))
})

describe('„W tym tygodniu”', () => {
  const DAY = 24 * 60 * 60_000
  const seen = 100 * DAY
  const older = (...ages: number[]): ScanSummary[] => ages.map((ms) => scan(`${ms}`, 'C', 'A', seen - ms))
  it('bierze skan starszy od oglądanego o dokładnie 7 dni, a o milisekundę młodszego nie', () => {
    expect(weekBefore(older(7 * DAY), seen)?.id).toBe(`${7 * DAY}`)
    expect(weekBefore(older(7 * DAY - 1), seen)).toBeNull()
  })
  it('z kilku dość starych bierze najnowszy, w jakiejkolwiek kolejności przyjdą', () => {
    expect(weekBefore(older(30 * DAY, DAY, 9 * DAY), seen)?.id).toBe(`${9 * DAY}`)
  })
  it('gdy żaden nie jest dość stary, nie bierze innego', () => {
    expect(weekBefore(older(DAY, 6 * DAY), seen)).toBeNull()
    expect(weekBefore([], seen)).toBeNull()
  })
})
